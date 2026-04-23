"""HTTP + SSE tests for the FastAPI app."""

from __future__ import annotations

import json

from fastapi.testclient import TestClient


def _parse_sse(raw: str) -> list[tuple[str, dict]]:
    """Tiny SSE parser for tests. Returns [(event, data_json), ...]."""
    events: list[tuple[str, dict]] = []
    current_event = "message"
    data_lines: list[str] = []
    for line in raw.splitlines():
        if line.startswith("event:"):
            current_event = line.removeprefix("event:").strip()
        elif line.startswith("data:"):
            data_lines.append(line.removeprefix("data:").strip())
        elif line == "":
            if data_lines:
                payload = json.loads("\n".join(data_lines))
                events.append((current_event, payload))
                current_event = "message"
                data_lines = []
    if data_lines:
        payload = json.loads("\n".join(data_lines))
        events.append((current_event, payload))
    return events


def test_healthz_open(client: TestClient) -> None:
    response = client.get("/healthz")
    assert response.status_code == 200
    body = response.json()
    assert body["status"] == "ok"
    assert "version" in body


def test_chat_requires_bearer(client: TestClient) -> None:
    response = client.post(
        "/chat",
        json={"user_id": "u1", "message": "hi"},
    )
    assert response.status_code == 401


def test_chat_rejects_wrong_bearer(client: TestClient) -> None:
    response = client.post(
        "/chat",
        json={"user_id": "u1", "message": "hi"},
        headers={"Authorization": "Bearer wrong"},
    )
    assert response.status_code == 401


def test_chat_validates_body(client: TestClient, auth_headers: dict[str, str]) -> None:
    response = client.post("/chat", json={"user_id": "", "message": ""}, headers=auth_headers)
    assert response.status_code == 422


def test_chat_streams_blocks_then_done(
    client: TestClient, auth_headers: dict[str, str]
) -> None:
    with client.stream(
        "POST",
        "/chat",
        json={"user_id": "u1", "message": "Hello Folia"},
        headers=auth_headers,
    ) as response:
        assert response.status_code == 200
        assert response.headers["content-type"].startswith("text/event-stream")
        raw = "".join(response.iter_text())

    events = _parse_sse(raw)
    assert len(events) >= 2, raw

    event_types = [name for name, _ in events]
    assert event_types[-1] == "done"
    assert event_types[:-1].count("block") >= 1

    block_payloads = [payload for name, payload in events if name == "block"]
    types = {payload["type"] for payload in block_payloads}
    assert "text" in types
    assert "citations" in types

    text_payload = next(p for p in block_payloads if p["type"] == "text")
    assert "Hello Folia" in text_payload["body"]

    done_payload = events[-1][1]
    assert "blocks" in done_payload
    assert done_payload["confidence"] in {"low", "medium", "high"}
    assert isinstance(done_payload["abstained"], bool)
    assert len(done_payload["blocks"]) == len(block_payloads)
