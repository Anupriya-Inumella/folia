/**
 * Write rows to `agent_tool_invocations` from the Next.js edge. Mirrors the
 * Python agent's `audited_call`, but covers things the agent service never
 * sees — e.g. safety short-circuits, proxy errors, or other edge-only actions.
 *
 * Keep schema-compatible with services/agent/app/db/audit.py so the table
 * stays a single source of truth for every agent/edge action.
 *
 * Rows are best-effort: never throw back to the caller; log and continue so
 * an audit hiccup can't take down the chat turn.
 */

import { getPool } from "./db";

export type EdgeAuditRow = {
  userId: string | null;
  chatSessionId: string | null;
  tool: string;               // e.g. "edge:safety_short_circuit"
  input: unknown;
  output?: unknown;
  error?: string | null;
  latencyMs?: number | null;
};

export async function recordEdgeInvocation(row: EdgeAuditRow): Promise<void> {
  try {
    const pool = getPool();
    await pool.query(
      `
        insert into agent_tool_invocations
          (chat_session_id, user_id, tool, input, output, error, latency_ms)
        values
          ($1, $2, $3, $4::jsonb, $5::jsonb, $6, $7)
      `,
      [
        row.chatSessionId,
        row.userId,
        row.tool,
        JSON.stringify(row.input ?? {}),
        JSON.stringify(row.output ?? {}),
        row.error ?? null,
        row.latencyMs ?? null,
      ],
    );
  } catch (err) {
    // Audit is best-effort — swallow but surface to server logs.
    const detail = err instanceof Error ? err.message : String(err);
    console.warn("[agent-audit] edge invocation insert failed:", detail);
  }
}
