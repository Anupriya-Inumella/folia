/**
 * Browser-side SSE parser for the /api/chat streaming response.
 * Mirrors the tiny subset the Next.js proxy produces (event + data + blank
 * line). Keeps the shape symmetric with `agent-client.ts` on the server side.
 */

import type { AgentResponse, Block } from "@folia/shared";

export type ChatStreamEvent =
  | { event: "session"; data: { chatSessionId: string } }
  | { event: "block"; data: Block }
  | { event: "done"; data: AgentResponse }
  | { event: "error"; data: { message: string } };

export async function* readChatStream(
  body: ReadableStream<Uint8Array>,
): AsyncGenerator<ChatStreamEvent> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      // Normalize CRLF / CR to LF so we handle all three WHATWG record
      // separators (`\n\n`, `\r\n\r\n`, `\r\r`) with one split.
      buffer += decoder.decode(value, { stream: true }).replace(/\r\n?/g, "\n");

      let sep: number;
      while ((sep = buffer.indexOf("\n\n")) !== -1) {
        const raw = buffer.slice(0, sep);
        buffer = buffer.slice(sep + 2);
        const ev = parseRecord(raw);
        if (ev) yield ev;
      }
    }
    const tail = buffer.trim();
    if (tail) {
      const ev = parseRecord(tail);
      if (ev) yield ev;
    }
  } finally {
    reader.releaseLock();
  }
}

function parseRecord(raw: string): ChatStreamEvent | null {
  let name = "message";
  let data = "";
  for (const line of raw.split("\n")) {
    if (line.startsWith("event:")) name = line.slice(6).trim();
    else if (line.startsWith("data:"))
      data += (data ? "\n" : "") + line.slice(5).trimStart();
  }
  if (!data) return null;
  try {
    const payload = JSON.parse(data);
    switch (name) {
      case "session":
        return { event: "session", data: payload };
      case "block":
        return { event: "block", data: payload };
      case "done":
        return { event: "done", data: payload };
      case "error":
        return { event: "error", data: payload };
      default:
        return null;
    }
  } catch {
    return null;
  }
}
