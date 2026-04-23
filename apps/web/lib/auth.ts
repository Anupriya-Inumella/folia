import { createHash, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import type { BetaUser } from "@folia/shared";
import { ensureDatabaseSchema, getPool } from "./db";

const SESSION_COOKIE = "pcos_beta_session";
const SESSION_MAX_AGE_SECONDS = 60 * 60 * 24 * 30;

type BetaUserRow = {
  id: string;
  display_name: string;
  email: string;
  retention_mode: BetaUser["retentionMode"];
  created_at: string;
};

function mapBetaUser(row: BetaUserRow): BetaUser {
  return {
    id: row.id,
    displayName: row.display_name,
    email: row.email,
    retentionMode: row.retention_mode,
    createdAt: row.created_at,
  };
}

function hashSessionToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

function hashPassword(password: string, salt = randomBytes(16).toString("hex")) {
  const derived = scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${derived}`;
}

function verifyPassword(password: string, storedHash: string) {
  const [salt, hash] = storedHash.split(":");

  if (!salt || !hash) {
    return false;
  }

  const derived = scryptSync(password, salt, 64);
  const stored = Buffer.from(hash, "hex");

  return stored.length === derived.length && timingSafeEqual(stored, derived);
}

async function getSessionToken() {
  const cookieStore = await cookies();
  return cookieStore.get(SESSION_COOKIE)?.value ?? null;
}

export async function getCurrentBetaUser() {
  await ensureDatabaseSchema();
  const token = await getSessionToken();

  if (!token) {
    return null;
  }

  const pool = getPool();
  const result = await pool.query<BetaUserRow>(
    `
      select
        u.id,
        u.display_name,
        u.email,
        u.retention_mode,
        u.created_at
      from beta_sessions s
      join beta_users u on u.id = s.user_id
      where s.token_hash = $1
        and s.expires_at > now()
      limit 1
    `,
    [hashSessionToken(token)],
  );

  return result.rows[0] ? mapBetaUser(result.rows[0]) : null;
}

export async function requireCurrentBetaUser() {
  const user = await getCurrentBetaUser();

  if (!user) {
    throw new Error("You must sign in to continue.");
  }

  return user;
}

export async function registerBetaUser(input: {
  displayName: string;
  email: string;
  password: string;
}) {
  await ensureDatabaseSchema();
  const pool = getPool();
  const passwordHash = hashPassword(input.password);

  const result = await pool.query<BetaUserRow>(
    `
      insert into beta_users (display_name, email, password_hash)
      values ($1, lower($2), $3)
      returning id, display_name, email, retention_mode, created_at
    `,
    [input.displayName, input.email, passwordHash],
  );

  await pool.query(
    `
      insert into user_profiles (user_id, retention_mode)
      values ($1, 'full')
      on conflict (user_id) do nothing
    `,
    [result.rows[0].id],
  );

  await pool.query(
    `
      insert into relax_preferences (user_id)
      values ($1)
      on conflict (user_id) do nothing
    `,
    [result.rows[0].id],
  );

  return mapBetaUser(result.rows[0]);
}

export async function authenticateBetaUser(input: { email: string; password: string }) {
  await ensureDatabaseSchema();
  const pool = getPool();
  const result = await pool.query<
    BetaUserRow & {
      password_hash: string;
    }
  >(
    `
      select id, display_name, email, retention_mode, created_at, password_hash
      from beta_users
      where email = lower($1)
      limit 1
    `,
    [input.email],
  );

  const row = result.rows[0];

  if (!row || !verifyPassword(input.password, row.password_hash)) {
    return null;
  }

  return mapBetaUser(row);
}

export async function createBetaSession(userId: string) {
  await ensureDatabaseSchema();
  const pool = getPool();
  const sessionToken = randomBytes(32).toString("hex");

  await pool.query(
    `
      insert into beta_sessions (user_id, token_hash, expires_at)
      values ($1, $2, now() + interval '30 days')
    `,
    [userId, hashSessionToken(sessionToken)],
  );

  const cookieStore = await cookies();
  cookieStore.set(SESSION_COOKIE, sessionToken, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: SESSION_MAX_AGE_SECONDS,
  });
}

export async function clearBetaSession() {
  await ensureDatabaseSchema();
  const pool = getPool();
  const token = await getSessionToken();
  const cookieStore = await cookies();

  if (token) {
    await pool.query("delete from beta_sessions where token_hash = $1", [hashSessionToken(token)]);
  }

  cookieStore.delete(SESSION_COOKIE);
}
