"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type {
  AgentResponse,
  Block,
  ChatMessageRecord,
  ChatSessionRecord,
} from "@folia/shared";

import { BlockRenderer } from "@/components/blocks";
import { readChatStream } from "@/lib/sse-client";

type AgentChatPaneProps = {
  initialChatSession: ChatSessionRecord | null;
  initialMessages: ChatMessageRecord[];
};

type RenderedTurn =
  | {
      kind: "historical";
      id: string;
      role: "user" | "assistant";
      content: string;
      blocks: Block[];
      abstained: boolean;
      confidence: AgentResponse["confidence"];
    }
  | {
      kind: "pending-user";
      id: string;
      content: string;
    }
  | {
      kind: "pending-assistant";
      id: string;
      blocks: Block[];
      abstained: boolean;
      confidence: AgentResponse["confidence"];
      done: boolean;
    };

const STARTER_QUESTIONS = [
  "What does research say about insulin resistance in PCOS?",
  "I'm feeling overwhelmed right now, can you help?",
  "Compare metformin and spironolactone for PCOS",
  "My cycles were 34, 31, 29, 28, 30 — what does that look like?",
];

function messagesToTurns(messages: ChatMessageRecord[]): RenderedTurn[] {
  return messages.map((m): RenderedTurn => {
    const meta = m.metadata ?? {};
    const blocks = Array.isArray((meta as { blocks?: unknown }).blocks)
      ? ((meta as { blocks: Block[] }).blocks as Block[])
      : [];
    return {
      kind: "historical",
      id: m.id,
      role: m.role,
      content: m.content,
      blocks,
      abstained: Boolean((meta as { abstained?: boolean }).abstained),
      confidence:
        ((meta as { confidence?: AgentResponse["confidence"] }).confidence ?? "medium"),
    };
  });
}

export function AgentChatPane({
  initialChatSession,
  initialMessages,
}: AgentChatPaneProps) {
  const [turns, setTurns] = useState<RenderedTurn[]>(() =>
    messagesToTurns(initialMessages),
  );
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [chatSessionId, setChatSessionId] = useState<string | null>(
    initialChatSession?.id ?? null,
  );
  const scrollRef = useRef<HTMLDivElement>(null);

  const hasHistory = turns.length > 0;

  useEffect(() => {
    scrollRef.current?.scrollTo({
      top: scrollRef.current.scrollHeight,
      behavior: "smooth",
    });
  }, [turns]);

  async function send(message: string) {
    const trimmed = message.trim();
    if (!trimmed || sending) return;

    setError(null);
    setSending(true);

    const userTurnId = `u-${Date.now()}`;
    const assistantTurnId = `a-${Date.now()}`;
    setTurns((prev) => [
      ...prev,
      { kind: "pending-user", id: userTurnId, content: trimmed },
      {
        kind: "pending-assistant",
        id: assistantTurnId,
        blocks: [],
        abstained: false,
        confidence: "medium",
        done: false,
      },
    ]);
    setInput("");

    let sawAnyEvent = false;
    let sawDone = false;

    try {
      const resp = await fetch("/api/chat", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "text/event-stream",
        },
        body: JSON.stringify({
          message: trimmed,
          chatSessionId,
        }),
      });

      if (!resp.ok || !resp.body) {
        const detail = await resp.text().catch(() => "");
        throw new Error(
          `Chat failed: ${resp.status}${detail ? ` — ${detail.slice(0, 200)}` : ""}`,
        );
      }

      const contentType = resp.headers.get("content-type") ?? "";
      if (!contentType.includes("text/event-stream")) {
        // Flag is off on the server side — fallback to the legacy JSON shape.
        const json = (await resp.json()) as {
          ok: boolean;
          error?: string;
          messages?: ChatMessageRecord[];
          chatSession?: ChatSessionRecord;
        };
        if (!json.ok) throw new Error(json.error ?? "Chat failed");
        if (json.chatSession) setChatSessionId(json.chatSession.id);
        if (json.messages) setTurns(messagesToTurns(json.messages));
        return;
      }

      for await (const event of readChatStream(resp.body)) {
        sawAnyEvent = true;
        if (event.event === "session") {
          setChatSessionId(event.data.chatSessionId);
        } else if (event.event === "block") {
          setTurns((prev) =>
            prev.map((t) =>
              t.id === assistantTurnId && t.kind === "pending-assistant"
                ? { ...t, blocks: [...t.blocks, event.data] }
                : t,
            ),
          );
        } else if (event.event === "done") {
          sawDone = true;
          setTurns((prev) =>
            prev.map((t) =>
              t.id === assistantTurnId && t.kind === "pending-assistant"
                ? {
                    ...t,
                    blocks: event.data.blocks,
                    abstained: event.data.abstained,
                    confidence: event.data.confidence,
                    done: true,
                  }
                : t,
            ),
          );
        } else if (event.event === "error") {
          throw new Error(event.data.message);
        }
      }

      // Stream ended without a `done` event. Don't leave the bubble stuck in
      // its "thinking…" state — surface what we have and mark it complete.
      if (!sawDone) {
        setTurns((prev) =>
          prev.map((t) =>
            t.id === assistantTurnId && t.kind === "pending-assistant"
              ? { ...t, done: true }
              : t,
          ),
        );
        if (!sawAnyEvent) {
          setError(
            "The agent stream closed before sending any content. Check the agent service logs.",
          );
        }
      }
    } catch (err) {
      const detail = err instanceof Error ? err.message : "Unknown error";
      setError(detail);
      // Drop the pending-assistant bubble for *this* turn so the UI stops
      // saying "thinking…". Previously this used `a-${Date.now()}` which
      // evaluated in the catch and never matched the captured id.
      setTurns((prev) => prev.filter((t) => t.id !== assistantTurnId));
    } finally {
      setSending(false);
    }
  }

  const empty = useMemo(() => !hasHistory && !sending, [hasHistory, sending]);

  return (
    <section className="rounded-3xl border border-zinc-200 bg-white p-6 shadow-sm">
      <header className="mb-4">
        <p className="text-sm font-semibold uppercase tracking-[0.2em] text-zinc-500">
          Folia Chat
        </p>
        <h2 className="text-2xl font-semibold text-zinc-950">
          Research-rooted care, right here
        </h2>
        <p className="mt-2 text-sm text-zinc-600">
          Ask about PCOS research, share how you&rsquo;re feeling, or say what
          you want to track. Folia decides the right format for each answer.
        </p>
      </header>

      {empty ? (
        <div className="mb-4 flex flex-wrap gap-2">
          {STARTER_QUESTIONS.map((q) => (
            <button
              key={q}
              type="button"
              onClick={() => setInput(q)}
              className="rounded-full border border-zinc-200 bg-zinc-50 px-4 py-2 text-left text-sm text-zinc-700 transition hover:bg-zinc-100"
            >
              {q}
            </button>
          ))}
        </div>
      ) : null}

      <div
        ref={scrollRef}
        className="max-h-[38rem] space-y-4 overflow-auto rounded-3xl border border-zinc-200 bg-zinc-50 p-4"
      >
        {turns.map((turn) => {
          if (turn.kind === "pending-user") {
            return (
              <UserBubble key={turn.id} content={turn.content} pending />
            );
          }
          if (turn.kind === "pending-assistant") {
            return (
              <AssistantBubble
                key={turn.id}
                blocks={turn.blocks}
                abstained={turn.abstained}
                confidence={turn.confidence}
                streaming={!turn.done}
              />
            );
          }
          return turn.role === "user" ? (
            <UserBubble key={turn.id} content={turn.content} />
          ) : (
            <AssistantBubble
              key={turn.id}
              blocks={turn.blocks}
              content={turn.content}
              abstained={turn.abstained}
              confidence={turn.confidence}
            />
          );
        })}
        {!hasHistory && !sending ? (
          <div className="rounded-2xl border border-dashed border-zinc-200 bg-white p-6 text-center text-sm text-zinc-500">
            No messages yet. Try a starter above or type below.
          </div>
        ) : null}
      </div>

      <textarea
        value={input}
        onChange={(e) => setInput(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
            e.preventDefault();
            void send(input);
          }
        }}
        placeholder="How are you feeling, or what would you like to understand today?"
        className="mt-4 min-h-28 w-full rounded-2xl border border-zinc-300 bg-zinc-50 px-4 py-3 text-sm text-zinc-900 outline-none ring-0 focus:border-zinc-500"
      />
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={() => void send(input)}
          disabled={sending || !input.trim()}
          className="rounded-full bg-zinc-950 px-5 py-3 text-sm font-medium text-white transition hover:bg-zinc-800 disabled:cursor-not-allowed disabled:bg-zinc-400"
        >
          {sending ? "Folia is thinking…" : "Send"}
        </button>
        <span className="text-xs text-zinc-500">⌘/Ctrl + Enter to send</span>
        {error ? (
          <span className="rounded-full bg-rose-50 px-3 py-1 text-xs text-rose-700">
            {error}
          </span>
        ) : null}
      </div>
    </section>
  );
}

function UserBubble({ content, pending }: { content: string; pending?: boolean }) {
  return (
    <div
      className={`ml-auto max-w-[90%] rounded-3xl bg-zinc-950 px-4 py-3 text-sm text-white shadow-sm ${
        pending ? "opacity-90" : ""
      }`}
    >
      <p className="whitespace-pre-wrap leading-7">{content}</p>
    </div>
  );
}

function AssistantBubble({
  blocks,
  content,
  abstained,
  confidence,
  streaming,
}: {
  blocks: Block[];
  content?: string;
  abstained: boolean;
  confidence: AgentResponse["confidence"];
  streaming?: boolean;
}) {
  // Legacy messages (from before Chunk 5) have no blocks[] in metadata.
  // Fall back to rendering `content` as a plain paragraph.
  if (!blocks.length && content) {
    return (
      <div className="max-w-[90%] rounded-3xl bg-white px-4 py-3 text-sm text-zinc-800 shadow-sm">
        <p className="whitespace-pre-wrap leading-7">{content}</p>
      </div>
    );
  }

  return (
    <div className="max-w-[92%] space-y-1 rounded-3xl bg-white px-4 py-3 shadow-sm">
      {blocks.map((block) => (
        <BlockRenderer key={block.id} block={block} />
      ))}

      {streaming && !blocks.length ? (
        <div className="flex items-center gap-2 py-2 text-xs text-zinc-500">
          <span className="inline-block h-1.5 w-1.5 animate-pulse rounded-full bg-zinc-400" />
          <span>thinking…</span>
        </div>
      ) : null}

      {!streaming && (abstained || confidence === "low") ? (
        <p className="mt-3 rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-900">
          {abstained
            ? "Folia held back from a direct answer because the approved corpus didn't have enough to ground it. This isn't a diagnosis — bring this to your clinician."
            : "Low confidence — treat this as a starting point rather than advice."}
        </p>
      ) : null}
    </div>
  );
}
