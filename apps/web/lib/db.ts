import { Pool } from "pg";

declare global {
  var __pcosPool: Pool | undefined;
  var __pcosSchemaReady: boolean | undefined;
}

function getDatabaseUrl() {
  const databaseUrl = process.env.DATABASE_URL;

  if (!databaseUrl) {
    throw new Error("Missing DATABASE_URL in apps/web/.env.local.");
  }

  return databaseUrl;
}

export function getPool() {
  if (!global.__pcosPool) {
    global.__pcosPool = new Pool({
      connectionString: getDatabaseUrl(),
      ssl: {
        rejectUnauthorized: false,
      },
    });
  }

  return global.__pcosPool;
}

export async function ensureDatabaseSchema() {
  if (global.__pcosSchemaReady) {
    return;
  }

  const pool = getPool();

  // One-time rename for DBs created before beta_users/beta_sessions -> users/sessions.
  await pool.query(`
    do $mig$
    begin
      if exists (
        select 1 from information_schema.tables
        where table_schema = 'public' and table_name = 'beta_sessions'
      ) and not exists (
        select 1 from information_schema.tables
        where table_schema = 'public' and table_name = 'sessions'
      ) then
        alter table public.beta_sessions rename to sessions;
      end if;

      if exists (
        select 1 from pg_indexes
        where schemaname = 'public' and indexname = 'beta_sessions_user_id_idx'
      ) then
        alter index public.beta_sessions_user_id_idx rename to sessions_user_id_idx;
      end if;

      if exists (
        select 1 from information_schema.tables
        where table_schema = 'public' and table_name = 'beta_users'
      ) and not exists (
        select 1 from information_schema.tables
        where table_schema = 'public' and table_name = 'users'
      ) then
        alter table public.beta_users rename to users;
      end if;
    end
    $mig$;
  `);

  await pool.query(`
    create extension if not exists vector;

    create table if not exists papers (
      id uuid primary key default gen_random_uuid(),
      source_filename text not null unique,
      storage_path text not null,
      artifact_path text,
      title text,
      authors text,
      journal text,
      year int,
      doi text,
      study_type text,
      parse_status text not null default 'pending',
      review_status text not null default 'pending',
      parser_name text default 'llamaparse',
      parser_job_id text,
      raw_text text,
      preview_text text,
      created_at timestamptz not null default now(),
      updated_at timestamptz not null default now()
    );

    create table if not exists paper_chunks (
      id uuid primary key default gen_random_uuid(),
      paper_id uuid not null references papers(id) on delete cascade,
      chunk_index int not null,
      section text,
      page_number int,
      content text not null,
      token_count int,
      metadata jsonb not null default '{}'::jsonb,
      embedding vector(1536),
      created_at timestamptz not null default now()
    );

    create table if not exists ingestion_runs (
      id uuid primary key default gen_random_uuid(),
      paper_id uuid references papers(id) on delete cascade,
      stage text not null,
      status text not null,
      message text,
      created_at timestamptz not null default now()
    );

    create table if not exists users (
      id uuid primary key default gen_random_uuid(),
      display_name text not null,
      email text not null unique,
      password_hash text not null,
      retention_mode text not null default 'full',
      created_at timestamptz not null default now(),
      updated_at timestamptz not null default now()
    );

    create table if not exists sessions (
      id uuid primary key default gen_random_uuid(),
      user_id uuid not null references users(id) on delete cascade,
      token_hash text not null unique,
      expires_at timestamptz not null,
      created_at timestamptz not null default now()
    );

    create table if not exists chat_sessions (
      id uuid primary key default gen_random_uuid(),
      user_id uuid not null references users(id) on delete cascade,
      title text,
      created_at timestamptz not null default now(),
      updated_at timestamptz not null default now()
    );

    create table if not exists chat_messages (
      id uuid primary key default gen_random_uuid(),
      chat_session_id uuid not null references chat_sessions(id) on delete cascade,
      role text not null,
      kind text not null,
      content text not null,
      metadata jsonb not null default '{}'::jsonb,
      created_at timestamptz not null default now()
    );

    create table if not exists user_profiles (
      user_id uuid primary key references users(id) on delete cascade,
      retention_mode text not null default 'full',
      medical_history text not null default '',
      last_check_in text,
      current_state_of_mind text,
      derived_metrics jsonb not null default '[]'::jsonb,
      insight_cards jsonb not null default '[]'::jsonb,
      created_at timestamptz not null default now(),
      updated_at timestamptz not null default now()
    );

    create table if not exists relax_preferences (
      user_id uuid primary key references users(id) on delete cascade,
      liked_routine_ids jsonb not null default '[]'::jsonb,
      created_at timestamptz not null default now(),
      updated_at timestamptz not null default now()
    );

    create table if not exists relax_activity (
      id uuid primary key default gen_random_uuid(),
      user_id uuid not null references users(id) on delete cascade,
      chat_session_id uuid references chat_sessions(id) on delete set null,
      routine_id text not null,
      routine_title text not null,
      category text not null,
      trigger_context text,
      liked boolean,
      feeling_after text,
      notes text,
      created_at timestamptz not null default now()
    );

    create index if not exists papers_parse_status_idx on papers(parse_status);
    create index if not exists papers_review_status_idx on papers(review_status);
    create index if not exists paper_chunks_paper_id_idx on paper_chunks(paper_id);
    create index if not exists sessions_user_id_idx on sessions(user_id);
    create index if not exists chat_sessions_user_id_idx on chat_sessions(user_id);
    create index if not exists chat_messages_session_id_idx on chat_messages(chat_session_id);
    create index if not exists relax_activity_user_id_idx on relax_activity(user_id);
  `);

  await pool.query(`
    do $$
    begin
      if not exists (
        select 1
        from pg_indexes
        where schemaname = 'public'
          and indexname = 'paper_chunks_embedding_idx'
      ) then
        create index paper_chunks_embedding_idx
        on paper_chunks
        using hnsw (embedding vector_cosine_ops);
      end if;
    end
    $$;
  `);

  global.__pcosSchemaReady = true;
}

export function toVectorLiteral(vector: number[]) {
  return `[${vector.join(",")}]`;
}
