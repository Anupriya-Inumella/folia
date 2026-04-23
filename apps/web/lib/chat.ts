import { checkInOpener, type ChatMessageKind, type ChatMessageRecord, type ChatSessionRecord } from "@folia/shared";
import { ensureDatabaseSchema, getPool } from "./db";

type ChatSessionRow = {
  id: string;
  user_id: string;
  title: string | null;
  created_at: string;
  updated_at: string;
};

type ChatMessageRow = {
  id: string;
  chat_session_id: string;
  role: ChatMessageRecord["role"];
  kind: ChatMessageKind;
  content: string;
  metadata: Record<string, unknown>;
  created_at: string;
};

function mapChatSession(row: ChatSessionRow): ChatSessionRecord {
  return {
    id: row.id,
    userId: row.user_id,
    title: row.title,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapChatMessage(row: ChatMessageRow): ChatMessageRecord {
  return {
    id: row.id,
    chatSessionId: row.chat_session_id,
    role: row.role,
    kind: row.kind,
    content: row.content,
    metadata: row.metadata ?? {},
    createdAt: row.created_at,
  };
}

export async function getLatestChatSession(userId: string) {
  await ensureDatabaseSchema();
  const pool = getPool();
  const result = await pool.query<ChatSessionRow>(
    `
      select id, user_id, title, created_at, updated_at
      from chat_sessions
      where user_id = $1
      order by updated_at desc
      limit 1
    `,
    [userId],
  );

  return result.rows[0] ? mapChatSession(result.rows[0]) : null;
}

export async function createChatSession(userId: string, title?: string | null) {
  await ensureDatabaseSchema();
  const pool = getPool();
  const result = await pool.query<ChatSessionRow>(
    `
      insert into chat_sessions (user_id, title)
      values ($1, $2)
      returning id, user_id, title, created_at, updated_at
    `,
    [userId, title ?? null],
  );

  return mapChatSession(result.rows[0]);
}

export async function getOrCreateLatestChatSession(userId: string) {
  const existing = await getLatestChatSession(userId);
  return existing ?? createChatSession(userId, "Check-in");
}

export async function listChatMessages(chatSessionId: string) {
  await ensureDatabaseSchema();
  const pool = getPool();
  const result = await pool.query<ChatMessageRow>(
    `
      select id, chat_session_id, role, kind, content, metadata, created_at
      from chat_messages
      where chat_session_id = $1
      order by created_at asc
    `,
    [chatSessionId],
  );

  return result.rows.map(mapChatMessage);
}

export async function appendChatMessage(input: {
  chatSessionId: string;
  role: ChatMessageRecord["role"];
  kind: ChatMessageKind;
  content: string;
  metadata?: Record<string, unknown>;
}) {
  await ensureDatabaseSchema();
  const pool = getPool();
  const result = await pool.query<ChatMessageRow>(
    `
      insert into chat_messages (chat_session_id, role, kind, content, metadata)
      values ($1, $2, $3, $4, $5::jsonb)
      returning id, chat_session_id, role, kind, content, metadata, created_at
    `,
    [
      input.chatSessionId,
      input.role,
      input.kind,
      input.content,
      JSON.stringify(input.metadata ?? {}),
    ],
  );

  await pool.query(
    `
      update chat_sessions
      set updated_at = now()
      where id = $1
    `,
    [input.chatSessionId],
  );

  return mapChatMessage(result.rows[0]);
}

export async function ensureCheckInOpener(chatSessionId: string) {
  const existing = await listChatMessages(chatSessionId);

  if (!existing.length) {
    await appendChatMessage({
      chatSessionId,
      role: "assistant",
      kind: "checkin",
      content: checkInOpener,
    });
  }
}
