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

create table if not exists beta_users (
  id uuid primary key default gen_random_uuid(),
  display_name text not null,
  email text not null unique,
  password_hash text not null,
  retention_mode text not null default 'full',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists beta_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references beta_users(id) on delete cascade,
  token_hash text not null unique,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);

create table if not exists chat_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references beta_users(id) on delete cascade,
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
  user_id uuid primary key references beta_users(id) on delete cascade,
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
  user_id uuid primary key references beta_users(id) on delete cascade,
  liked_routine_ids jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists relax_activity (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references beta_users(id) on delete cascade,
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
create index if not exists beta_sessions_user_id_idx on beta_sessions(user_id);
create index if not exists chat_sessions_user_id_idx on chat_sessions(user_id);
create index if not exists chat_messages_session_id_idx on chat_messages(chat_session_id);
create index if not exists relax_activity_user_id_idx on relax_activity(user_id);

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

-- ---------------------------------------------------------------------------
-- Agent memory + audit tables (added with Folia agent rearchitecture)
-- ---------------------------------------------------------------------------

-- Structured patient facts (Memory layer 2). Temporal validity so we can track
-- labs/meds/cycles that change over time. Writes happen via explicit agent
-- tools (updatePatientFact) so every memory mutation is auditable.
create table if not exists patient_profile_facts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references beta_users(id) on delete cascade,
  category text not null,           -- 'lab', 'cycle', 'medication', 'symptom', 'lifestyle', 'preference'
  key text not null,                -- e.g. 'fasting_insulin', 'cycle_length_days'
  value jsonb not null,             -- structured value (number, string, array, obj)
  unit text,
  source_message_id uuid references chat_messages(id) on delete set null,
  confidence text not null default 'medium',  -- 'low' | 'medium' | 'high'
  valid_from timestamptz not null default now(),
  valid_to timestamptz,             -- null means currently valid
  created_at timestamptz not null default now()
);

create index if not exists patient_profile_facts_user_current_idx
  on patient_profile_facts(user_id, category, key)
  where valid_to is null;

-- Exercise / routine outcome log (feeds personalization of future suggestions).
create table if not exists patient_exercise_log (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references beta_users(id) on delete cascade,
  chat_session_id uuid references chat_sessions(id) on delete set null,
  kind text not null,               -- 'breathwork' | 'meditation' | 'grounding' | 'cbt_reframe'
  exercise_id text not null,
  helpful boolean,
  note text,
  created_at timestamptz not null default now()
);

create index if not exists patient_exercise_log_user_idx on patient_exercise_log(user_id);

-- Agent working memory (Memory layer 3): a short, self-edited markdown doc per
-- patient. Kept small (~1-2KB) and injected into every turn's system context.
create table if not exists agent_working_memory (
  user_id uuid primary key references beta_users(id) on delete cascade,
  markdown text not null default '',
  updated_at timestamptz not null default now()
);

-- Audit every agent tool invocation. Critical for health-data compliance and
-- for debugging/evals. Each row captures input, output, error, and latency.
create table if not exists agent_tool_invocations (
  id uuid primary key default gen_random_uuid(),
  chat_session_id uuid references chat_sessions(id) on delete cascade,
  user_id uuid references beta_users(id) on delete cascade,
  tool text not null,
  input jsonb not null default '{}'::jsonb,
  output jsonb not null default '{}'::jsonb,
  error text,
  latency_ms int,
  created_at timestamptz not null default now()
);

create index if not exists agent_tool_invocations_session_idx
  on agent_tool_invocations(chat_session_id);
create index if not exists agent_tool_invocations_user_idx
  on agent_tool_invocations(user_id);
