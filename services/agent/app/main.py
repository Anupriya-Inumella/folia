"""FastAPI entrypoint for the Folia agent service."""

from __future__ import annotations

import json
from collections.abc import AsyncIterator, Callable
from typing import Annotated, Any

from fastapi import Depends, FastAPI, Header, HTTPException, status
from pydantic import BaseModel, Field
from sse_starlette.sse import EventSourceResponse

from app import __version__
from app.agent.blocks import AgentResponse, Block
from app.agent.runner import run_agent_turn
from app.config import Settings, get_settings

SettingsDep = Annotated[Settings, Depends(get_settings)]
AuthHeader = Annotated[str | None, Header(alias="Authorization")]

# Signature any agent runner (real or fake) must match.
AgentRunner = Callable[..., AsyncIterator[Block | AgentResponse]]

app = FastAPI(
    title="Folia Agent",
    version=__version__,
    description="Health-psychologist agent for Folia (research-rooted care for PCOS).",
)


class ChatRequest(BaseModel):
    user_id: str = Field(min_length=1)
    chat_session_id: str | None = None
    message: str = Field(min_length=1)


class HealthResponse(BaseModel):
    status: str
    version: str


def _require_bearer(
    authorization: AuthHeader = None,
    settings: SettingsDep = None,  # type: ignore[assignment]
) -> None:
    assert settings is not None  # FastAPI injects via Depends
    expected = f"Bearer {settings.agent_shared_secret}"
    if not authorization or authorization != expected:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Missing or invalid bearer token.",
            headers={"WWW-Authenticate": "Bearer"},
        )


def get_agent_runner() -> AgentRunner:
    """Dependency used by the /chat handler. Tests override this."""
    return run_agent_turn


AgentRunnerDep = Annotated[AgentRunner, Depends(get_agent_runner)]


@app.get("/healthz", response_model=HealthResponse)
async def healthz() -> HealthResponse:
    return HealthResponse(status="ok", version=__version__)


async def _stream_chat(payload: ChatRequest, runner: AgentRunner) -> AsyncIterator[dict]:
    """Translate agent turn events into SSE messages."""
    blocks: list[Block] = []
    final: AgentResponse | None = None

    kwargs: dict[str, Any] = {
        "user_id": payload.user_id,
        "message": payload.message,
    }
    if payload.chat_session_id is not None:
        kwargs["chat_session_id"] = payload.chat_session_id

    async for event in runner(**kwargs):
        if isinstance(event, AgentResponse):
            final = event
            yield {"event": "done", "data": event.model_dump_json()}
        else:
            blocks.append(event)
            yield {
                "event": "block",
                "data": json.dumps(event.model_dump(mode="json")),
            }

    if final is None:
        # Safety net so the client always sees a `done`.
        fallback = AgentResponse(blocks=blocks, abstained=True, confidence="low")
        yield {"event": "done", "data": fallback.model_dump_json()}


@app.post("/chat", dependencies=[Depends(_require_bearer)])
async def chat(payload: ChatRequest, runner: AgentRunnerDep) -> EventSourceResponse:
    return EventSourceResponse(_stream_chat(payload, runner))
