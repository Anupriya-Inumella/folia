import {
  relaxRoutines,
  type RelaxActivityRecord,
  type RelaxPreferenceRecord,
  type RelaxRoutine,
} from "@folia/shared";
import { ensureDatabaseSchema, getPool } from "./db";

type RelaxActivityRow = {
  id: string;
  user_id: string;
  chat_session_id: string | null;
  routine_id: string;
  routine_title: string;
  category: RelaxActivityRecord["category"];
  trigger_context: string | null;
  liked: boolean | null;
  feeling_after: string | null;
  notes: string | null;
  created_at: string;
};

type RelaxPreferenceRow = {
  user_id: string;
  liked_routine_ids: string[];
  updated_at: string;
};

export type RelaxOverview = {
  recentActivity: RelaxActivityRecord[];
  preferences: RelaxPreferenceRecord;
};

function mapRelaxActivity(row: RelaxActivityRow): RelaxActivityRecord {
  return {
    id: row.id,
    userId: row.user_id,
    chatSessionId: row.chat_session_id,
    routineId: row.routine_id,
    routineTitle: row.routine_title,
    category: row.category,
    triggerContext: row.trigger_context,
    liked: row.liked,
    feelingAfter: row.feeling_after,
    notes: row.notes,
    createdAt: row.created_at,
  };
}

function mapRelaxPreference(row: RelaxPreferenceRow): RelaxPreferenceRecord {
  return {
    userId: row.user_id,
    likedRoutineIds: row.liked_routine_ids ?? [],
    updatedAt: row.updated_at,
  };
}

export function getRelaxRoutineById(routineId: string) {
  return relaxRoutines.find((routine) => routine.id === routineId) ?? null;
}

export function suggestRelaxRoutine(message: string): RelaxRoutine | null {
  if (/\b(overwhelmed|panic|panicky|anxious|spiraling|heart racing)\b/i.test(message)) {
    return getRelaxRoutineById("vagus-reset");
  }

  if (/\b(stress|stressed|cortisol|wired|restless|can't switch off|cannot switch off)\b/i.test(message)) {
    return getRelaxRoutineById("cortisol-downshift");
  }

  if (/\b(shame|guilt|guilty|self hate|self-hate|hate myself|body image)\b/i.test(message)) {
    return getRelaxRoutineById("self-love-pause");
  }

  if (/\b(lonely|alone|discouraged|hard on myself|compassion)\b/i.test(message)) {
    return getRelaxRoutineById("compassion-reset");
  }

  if (/\b(breathe|breathing|breathwork)\b/i.test(message)) {
    return getRelaxRoutineById("breath-reset");
  }

  return null;
}

async function getRelaxPreferences(userId: string) {
  await ensureDatabaseSchema();
  const pool = getPool();
  const result = await pool.query<RelaxPreferenceRow>(
    `
      select user_id, liked_routine_ids, updated_at
      from relax_preferences
      where user_id = $1
      limit 1
    `,
    [userId],
  );

  if (!result.rows[0]) {
    await pool.query(
      `
        insert into relax_preferences (user_id)
        values ($1)
        on conflict (user_id) do nothing
      `,
      [userId],
    );

    return getRelaxPreferences(userId);
  }

  return mapRelaxPreference(result.rows[0]);
}

export async function getRelaxOverview(userId: string): Promise<RelaxOverview> {
  await ensureDatabaseSchema();
  const pool = getPool();
  const [preferences, activityResult] = await Promise.all([
    getRelaxPreferences(userId),
    pool.query<RelaxActivityRow>(
      `
        select
          id,
          user_id,
          chat_session_id,
          routine_id,
          routine_title,
          category,
          trigger_context,
          liked,
          feeling_after,
          notes,
          created_at
        from relax_activity
        where user_id = $1
        order by created_at desc
        limit 10
      `,
      [userId],
    ),
  ]);

  return {
    preferences,
    recentActivity: activityResult.rows.map(mapRelaxActivity),
  };
}

export async function logRelaxActivity(input: {
  userId: string;
  chatSessionId?: string | null;
  routineId: string;
  triggerContext?: string | null;
  liked?: boolean | null;
  feelingAfter?: string | null;
  notes?: string | null;
}) {
  await ensureDatabaseSchema();
  const pool = getPool();
  const routine = getRelaxRoutineById(input.routineId);

  if (!routine) {
    throw new Error(`Unknown relax routine: ${input.routineId}`);
  }

  const result = await pool.query<RelaxActivityRow>(
    `
      insert into relax_activity (
        user_id,
        chat_session_id,
        routine_id,
        routine_title,
        category,
        trigger_context,
        liked,
        feeling_after,
        notes
      )
      values ($1, $2, $3, $4, $5, $6, $7, $8, $9)
      returning
        id,
        user_id,
        chat_session_id,
        routine_id,
        routine_title,
        category,
        trigger_context,
        liked,
        feeling_after,
        notes,
        created_at
    `,
    [
      input.userId,
      input.chatSessionId ?? null,
      routine.id,
      routine.title,
      routine.category,
      input.triggerContext ?? null,
      input.liked ?? null,
      input.feelingAfter ?? null,
      input.notes ?? null,
    ],
  );

  if (input.liked === true) {
    await pool.query(
      `
        insert into relax_preferences (user_id, liked_routine_ids, updated_at)
        values ($1, $2::jsonb, now())
        on conflict (user_id)
        do update set
          liked_routine_ids = (
            select to_jsonb(array(
              select distinct value
              from jsonb_array_elements_text(relax_preferences.liked_routine_ids || excluded.liked_routine_ids) value
            ))
          ),
          updated_at = now()
      `,
      [input.userId, JSON.stringify([routine.id])],
    );
  }

  return {
    activity: mapRelaxActivity(result.rows[0]),
    overview: await getRelaxOverview(input.userId),
  };
}
