/**
 * Thin client for the Folia agent service (services/agent).
 *
 * Responsibilities:
 *   - Read config from env (URL + bearer secret).
 *   - Open an SSE connection to POST /chat.
 *   - Parse the text/event-stream wire format into a typed async iterator of
 *     `ChatStreamEvent`s (`block` events + a final `done` event).
 *
 * This module is server-only — it reads AGENT_SHARED_SECRET which must never
 * reach the browser. The Next.js /api/chat route is the one allowed caller.
 */

import type { AgentResponse, Block, ChatStreamEvent } from "@folia/shared";

type AgentConfig = {
  baseUrl: string;
  secret: string;
};

export function readAgentConfig(): AgentConfig {
  return {
    baseUrl: (process.env.AGENT_SERVICE_URL ?? "http://127.0.0.1:8001").replace(/\/+$/, ""),
    secret: process.env.AGENT_SHARED_SECRET ?? "",
  };
}

export type AgentChatRequest = {
  userId: string;
  chatSessionId: string;
  message: string;
};

/**
 * Stream a chat turn from the agent service. Yields typed events as they
 * arrive; the terminal `done` event carries the full AgentResponse.
 *
 * Throws if the service responds with a non-200 status or the bearer secret
 * is missing. The caller is responsible for propagating errors to the client.
 */
export async function* streamAgentTurn(
  request: AgentChatRequest,
  options?: { signal?: AbortSignal },
): AsyncGenerator<ChatStreamEvent> {
  const config = readAgentConfig();
  if (!config.secret) {
    throw new Error(
      "AGENT_SHARED_SECRET is not set. The Next.js server cannot authenticate with the agent service.",
    );
  }

  const response = await fetch(`${config.baseUrl}/chat`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${config.secret}`,
      Accept: "text/event-stream",
    },
    body: JSON.stringify({
      user_id: request.userId,
      chat_session_id: request.chatSessionId,
      message: request.message,
    }),
    signal: options?.signal,
    // Next.js wraps global fetch with caching/RSC semantics. `cache: "no-store"`
    // keeps the upstream event stream un-cached so chunks flow through.
    cache: "no-store",
  });

  if (!response.ok || !response.body) {
    const detail = await response.text().catch(() => "");
    throw new Error(
      `Agent service returned ${response.status}${detail ? `: ${detail.slice(0, 200)}` : ""}`,
    );
  }

  yield* parseEventStream(response.body);
}

/**
 * Parse a text/event-stream body (minimal subset: `event:` + `data:` + blank-
 * line record separator). Per the WHATWG spec, record separators can be
 * `\n\n`, `\r\n\r\n`, or `\r\r` — sse-starlette emits `\r\n\r\n`, so we
 * normalize CRLF/CR to LF before splitting.
 */
async function* parseEventStream(
  body: ReadableStream<Uint8Array>,
): AsyncGenerator<ChatStreamEvent> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true }).replace(/\r\n?/g, "\n");

      let eol: number;
      while ((eol = buffer.indexOf("\n\n")) !== -1) {
        const raw = buffer.slice(0, eol);
        buffer = buffer.slice(eol + 2);
        const event = parseSseRecord(raw);
        if (event) yield event;
      }
    }

    const tail = buffer.trim();
    if (tail) {
      const event = parseSseRecord(tail);
      if (event) yield event;
    }
  } finally {
    reader.releaseLock();
  }
}

function parseSseRecord(raw: string): ChatStreamEvent | null {
  let eventName = "message";
  let data = "";
  for (const line of raw.split("\n")) {
    if (line.startsWith("event:")) {
      eventName = line.slice(6).trim();
    } else if (line.startsWith("data:")) {
      data += (data ? "\n" : "") + line.slice(5).trimStart();
    }
  }

  if (!data) return null;

  try {
    const payload = JSON.parse(data);
    if (eventName === "block") {
      return { event: "block", data: payload as Block };
    }
    if (eventName === "done") {
      return { event: "done", data: payload as AgentResponse };
    }
  } catch {
    return null;
  }
  return null;
}
