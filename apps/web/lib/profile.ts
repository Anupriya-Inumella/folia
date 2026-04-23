import { extractMetrics, generateInsightCards } from "@folia/insights";
import type { InsightCard, PatientMetric, UserProfileRecord } from "@folia/shared";
import { ensureDatabaseSchema, getPool } from "./db";

type UserProfileRow = {
  user_id: string;
  retention_mode: UserProfileRecord["retentionMode"];
  medical_history: string;
  last_check_in: string | null;
  current_state_of_mind: string | null;
  derived_metrics: PatientMetric[];
  insight_cards: InsightCard[];
  updated_at: string;
};

function mapUserProfile(row: UserProfileRow): UserProfileRecord {
  return {
    userId: row.user_id,
    retentionMode: row.retention_mode,
    medicalHistory: row.medical_history,
    lastCheckIn: row.last_check_in,
    currentStateOfMind: row.current_state_of_mind,
    derivedMetrics: row.derived_metrics ?? [],
    insightCards: row.insight_cards ?? [],
    updatedAt: row.updated_at,
  };
}

function detectStateOfMind(input: string) {
  const trimmed = input.trim();

  if (!trimmed) {
    return null;
  }

  if (/\b(overwhelmed|panic|anxious|spiraling|stressed|stress|burned out|wired)\b/i.test(trimmed)) {
    return "overwhelmed";
  }

  if (/\b(sad|lonely|discouraged|ashamed|guilty|low)\b/i.test(trimmed)) {
    return "low";
  }

  if (/\b(tired|exhausted|drained|fatigued)\b/i.test(trimmed)) {
    return "drained";
  }

  if (/\b(calm|steady|okay|fine|good)\b/i.test(trimmed)) {
    return "steady";
  }

  return null;
}

export async function getUserProfile(userId: string) {
  await ensureDatabaseSchema();
  const pool = getPool();
  const result = await pool.query<UserProfileRow>(
    `
      select
        user_id,
        retention_mode,
        medical_history,
        last_check_in,
        current_state_of_mind,
        derived_metrics,
        insight_cards,
        updated_at
      from user_profiles
      where user_id = $1
      limit 1
    `,
    [userId],
  );

  if (!result.rows[0]) {
    await pool.query(
      `
        insert into user_profiles (user_id, retention_mode)
        values ($1, 'full')
        on conflict (user_id) do nothing
      `,
      [userId],
    );

    return getUserProfile(userId);
  }

  return mapUserProfile(result.rows[0]);
}

export async function updateProfileFromMedicalHistory(userId: string, medicalHistory: string) {
  await ensureDatabaseSchema();
  const pool = getPool();
  const derivedMetrics = extractMetrics(medicalHistory);
  const insightCards = generateInsightCards(medicalHistory);

  const result = await pool.query<UserProfileRow>(
    `
      update user_profiles
      set
        medical_history = $2,
        derived_metrics = $3::jsonb,
        insight_cards = $4::jsonb,
        current_state_of_mind = coalesce($5, current_state_of_mind),
        updated_at = now()
      where user_id = $1
      returning
        user_id,
        retention_mode,
        medical_history,
        last_check_in,
        current_state_of_mind,
        derived_metrics,
        insight_cards,
        updated_at
    `,
    [
      userId,
      medicalHistory,
      JSON.stringify(derivedMetrics),
      JSON.stringify(insightCards),
      detectStateOfMind(medicalHistory),
    ],
  );

  return mapUserProfile(result.rows[0]);
}

export async function appendProfileContext(userId: string, entry: string) {
  const profile = await getUserProfile(userId);
  const nextHistory = [profile.medicalHistory, entry.trim()].filter(Boolean).join("\n");
  const nextState = detectStateOfMind(entry) ?? profile.currentStateOfMind;
  const nextCheckIn =
    profile.lastCheckIn ?? (!/\?/.test(entry) ? entry.trim().slice(0, 280) : null);
  const derivedMetrics = extractMetrics(nextHistory);
  const insightCards = generateInsightCards(nextHistory);

  const pool = getPool();
  const result = await pool.query<UserProfileRow>(
    `
      update user_profiles
      set
        medical_history = $2,
        last_check_in = $3,
        current_state_of_mind = $4,
        derived_metrics = $5::jsonb,
        insight_cards = $6::jsonb,
        updated_at = now()
      where user_id = $1
      returning
        user_id,
        retention_mode,
        medical_history,
        last_check_in,
        current_state_of_mind,
        derived_metrics,
        insight_cards,
        updated_at
    `,
    [
      userId,
      nextHistory,
      nextCheckIn,
      nextState,
      JSON.stringify(derivedMetrics),
      JSON.stringify(insightCards),
    ],
  );

  return mapUserProfile(result.rows[0]);
}
