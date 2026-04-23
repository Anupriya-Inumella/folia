import type { AgentResponse, Block, SafetyBlock, TextBlock } from "@folia/shared";
import { requireCurrentBetaUser } from "@/lib/auth";
import { recordEdgeInvocation } from "@/lib/agent-audit";
import { streamAgentTurn } from "@/lib/agent-client";
import {
  appendChatMessage,
  ensureCheckInOpener,
  getOrCreateLatestChatSession,
} from "@/lib/chat";
import { buildSafetyBlock, detectRedFlags } from "@/lib/safety";

type ChatBody = {
  message?: string;
  chatSessionId?: string;
};

// ---------------------------------------------------------------------------
// Agentic chat. The Next.js route:
//   1. Authenticates the caller against the cookie session.
//   2. Persists the user's message.
//   3. Runs an edge-side red-flag detector; if it fires, streams a hard-coded
//      SafetyBlock and skips the LLM entirely.
//   4. Otherwise, proxies the turn to services/agent over SSE, forwarding each
//      block to the browser as it arrives, and persists the final turn with
//      blocks stored in chat_messages.metadata.
// Persistence happens on this edge so the agent service stays app-agnostic.
// ---------------------------------------------------------------------------

function buildTextSummary(blocks: Block[]): string {
  const textBlock = blocks.find((b): b is TextBlock => b.type === "text");
  return textBlock?.body ?? "";
}

function sseChunk(event: string, payload: unknown): Uint8Array {
  const encoder = new TextEncoder();
  return encoder.encode(`event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`);
}

function sseHeaders(): HeadersInit {
  return {
    "Content-Type": "text/event-stream",
    "Cache-Control": "no-cache, no-transform",
    Connection: "keep-alive",
    // Disable buffering on Vercel / reverse proxies.
    "X-Accel-Buffering": "no",
  };
}

function buildSafetyResponse(block: SafetyBlock): AgentResponse {
  return {
    blocks: [block],
    abstained: true,
    confidence: "high",
    next_step: "Reach out to a trained support person before continuing here.",
  };
}

async function streamSafetyShortCircuit(
  userId: string,
  chatSessionId: string,
  message: string,
  block: SafetyBlock,
  matched: string[],
): Promise<Response> {
  const final = buildSafetyResponse(block);

  try {
    await appendChatMessage({
      chatSessionId,
      role: "assistant",
      kind: "agent-response",
      content: block.body,
      metadata: {
        blocks: final.blocks,
        abstained: final.abstained,
        confidence: final.confidence,
        next_step: final.next_step,
        safety: { matched, severity: block.severity },
      },
    });
  } catch (err) {
    console.error("[/api/chat] safety persist failed:", err);
  }

  void recordEdgeInvocation({
    userId,
    chatSessionId,
    tool: "edge:safety_short_circuit",
    input: { message, matched, severity: block.severity },
    output: { blocks: final.blocks.map((b) => b.type) },
  });

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(sseChunk("session", { chatSessionId }));
      controller.enqueue(sseChunk("block", block));
      controller.enqueue(sseChunk("done", final));
      controller.close();
    },
  });

  return new Response(stream, { status: 200, headers: sseHeaders() });
}

export async function POST(request: Request) {
  let user;
  try {
    user = await requireCurrentBetaUser();
  } catch (error) {
    const detail = error instanceof Error ? error.message : "Unknown auth error.";
    const status = detail.includes("sign in") ? 401 : 500;
    return Response.json({ ok: false, error: detail }, { status });
  }

  const body = (await request.json().catch(() => ({}))) as ChatBody;
  const message = body.message?.trim() ?? "";
  if (!message) {
    return Response.json({ ok: false, error: "A message is required." }, { status: 400 });
  }

  const session = await getOrCreateLatestChatSession(user.id);
  await ensureCheckInOpener(session.id);
  await appendChatMessage({
    chatSessionId: session.id,
    role: "user",
    kind: "question",
    content: message,
  });

  // Red-flag gate: if the user's message reads as acute crisis / imminent harm
  // / acute medical, we never let the LLM respond first. Surface canned
  // professional resources, persist + audit, and return. The conversation can
  // continue afterwards.
  const detection = detectRedFlags(message);
  if (detection.triggered) {
    const block = buildSafetyBlock(detection);
    return streamSafetyShortCircuit(
      user.id,
      session.id,
      message,
      block,
      detection.matched,
    );
  }

  const userId = user.id;
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      // Send a small hello so the client can render the new assistant bubble
      // immediately and begin filling it as blocks arrive.
      controller.enqueue(sseChunk("session", { chatSessionId: session.id }));

      let finalResponse: AgentResponse | null = null;
      const collectedBlocks: Block[] = [];
      const startedAt = Date.now();

      try {
        for await (const event of streamAgentTurn({
          userId,
          chatSessionId: session.id,
          message,
        })) {
          if (event.event === "block") {
            collectedBlocks.push(event.data);
            controller.enqueue(sseChunk("block", event.data));
          } else {
            finalResponse = event.data;
            controller.enqueue(sseChunk("done", event.data));
          }
        }

        // Upstream closed without a terminal `done`. Synthesize one so the
        // client never sits on a half-open stream.
        if (!finalResponse) {
          console.warn(
            `[/api/chat] upstream ended without 'done'; blocks=${collectedBlocks.length}`,
          );
          const synthetic: AgentResponse = {
            blocks: collectedBlocks,
            abstained: false,
            confidence: "low",
            next_step: null,
          };
          finalResponse = synthetic;
          controller.enqueue(sseChunk("done", synthetic));
        }
      } catch (err) {
        console.error("[/api/chat] agent stream failed:", err);
        const detail = err instanceof Error ? err.message : "Agent service error";
        controller.enqueue(sseChunk("error", { message: detail }));
        void recordEdgeInvocation({
          userId,
          chatSessionId: session.id,
          tool: "edge:agent_proxy_error",
          input: { message },
          error: detail,
          latencyMs: Date.now() - startedAt,
        });
      } finally {
        // Persist the assistant turn regardless of whether `done` arrived —
        // partial responses are worth keeping for auditability / resume.
        const assistantBlocks = finalResponse?.blocks ?? collectedBlocks;
        if (assistantBlocks.length > 0) {
          try {
            await appendChatMessage({
              chatSessionId: session.id,
              role: "assistant",
              kind: "agent-response",
              content: buildTextSummary(assistantBlocks),
              metadata: {
                blocks: assistantBlocks,
                abstained: finalResponse?.abstained ?? false,
                confidence: finalResponse?.confidence ?? "low",
                next_step: finalResponse?.next_step ?? null,
              },
            });
          } catch (persistErr) {
            console.error("[/api/chat] persist failed:", persistErr);
            const msg = persistErr instanceof Error ? persistErr.message : "persist failed";
            controller.enqueue(sseChunk("error", { message: `persist: ${msg}` }));
          }
        } else {
          console.warn(
            `[/api/chat] no blocks to persist (elapsed=${Date.now() - startedAt}ms)`,
          );
        }
        controller.close();
      }
    },
  });

  return new Response(stream, { status: 200, headers: sseHeaders() });
}
