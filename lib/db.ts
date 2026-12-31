import "server-only";
import { Pool, type PoolClient } from "pg";

/**
 * PostgreSQL access (server only), for any Postgres such as an existing Supabase.
 *
 * Tables, created on first use:
 * - `planners`: one row per household, with the version number used for optimistic concurrency
 *   (a save must name the version it was based on) and the small settings (income, water, quotes…).
 * - `planner_<section>`: one table per list in PlannerState (members, events, vehicles…), one row per item,
 *   with the item itself as JSONB and its position in the list.
 *
 * The browser still saves the whole planner at once; a save replaces every section in one transaction.
 * Without DATABASE_URL the app runs browser-only and the API answers 503.
 */

/** PlannerState's list fields and their tables. Anything not listed here is stored in `planners.settings`. */
const SECTIONS = {
  members: "planner_members",
  policies: "planner_policies",
  infos: "planner_infos",
  medications: "planner_medications",
  doseLogs: "planner_dose_logs",
  tasks: "planner_tasks",
  habits: "planner_habits",
  events: "planner_events",
  groceries: "planner_groceries",
  routines: "planner_routines",
  workouts: "planner_workouts",
  notes: "planner_notes",
  bills: "planner_bills",
  expenses: "planner_expenses",
  vehicles: "planner_vehicles",
  serviceRecords: "planner_service_records",
  weights: "planner_weights",
} as const;

const SECTION_ENTRIES = Object.entries(SECTIONS) as [keyof typeof SECTIONS, string][];

// With no policies, row-level security blocks every role except the table owner (this app).
// On Supabase that keeps the tables out of reach of the anon/authenticated REST API.
const lockDown = (t: string) => `
ALTER TABLE ${t} ENABLE ROW LEVEL SECURITY;
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN REVOKE ALL ON ${t} FROM anon; END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN REVOKE ALL ON ${t} FROM authenticated; END IF;
END $$;`;

const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS planners (
    id         text        PRIMARY KEY,
    version    integer     NOT NULL DEFAULT 1,
    settings   jsonb       NOT NULL DEFAULT '{}',
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
  );`,
  lockDown("planners"),
  ...SECTION_ENTRIES.map(([, t]) => `
  CREATE TABLE IF NOT EXISTS ${t} (
    planner_id text    NOT NULL REFERENCES planners(id) ON DELETE CASCADE,
    position   integer NOT NULL,
    id         text,
    data       jsonb   NOT NULL,
    PRIMARY KEY (planner_id, position)
  );
  ${lockDown(t)}`),
].join("\n");

/** Which planner this server reads and writes. One household per deployment until accounts exist. */
export const PLANNER_ID = process.env.PLANNER_ID || "default";

export const dbConfigured = () => !!process.env.DATABASE_URL;

// Keep one pool across hot reloads in development.
const g = globalThis as unknown as { __plannerPool?: Pool; __plannerSchema?: Promise<void> };

function pool() {
  g.__plannerPool ??= new Pool({
    connectionString: process.env.DATABASE_URL,
    max: Number(process.env.DATABASE_POOL_MAX || 5),
    ssl: process.env.DATABASE_SSL === "true" ? { rejectUnauthorized: false } : undefined,
  });
  return g.__plannerPool;
}

/** Run `fn` in a transaction, after making sure the tables exist (once per process). */
async function transaction<T>(fn: (c: PoolClient) => Promise<T>, begin = "BEGIN"): Promise<T> {
  const p = pool();
  g.__plannerSchema ??= p.query(SCHEMA).then(() => undefined).catch((e) => {
    g.__plannerSchema = undefined; // retry on the next request
    throw e;
  });
  await g.__plannerSchema;
  const c = await p.connect();
  try {
    await c.query(begin);
    const result = await fn(c);
    await c.query("COMMIT");
    return result;
  } catch (e) {
    await c.query("ROLLBACK").catch(() => undefined);
    throw e;
  } finally {
    c.release();
  }
}

export type StoredPlanner = { data: unknown; version: number; updatedAt: string };

async function read(c: PoolClient, id: string): Promise<StoredPlanner | null> {
  const head = await c.query("SELECT version, settings, updated_at FROM planners WHERE id = $1", [id]);
  if (!head.rows[0]) return null;
  const items = await c.query(
    SECTION_ENTRIES.map(([key, t]) => `SELECT '${key}' AS section, position, data FROM ${t} WHERE planner_id = $1`).join(" UNION ALL ") +
      " ORDER BY section, position",
    [id]
  );
  const data: Record<string, unknown> = { ...head.rows[0].settings };
  for (const [key] of SECTION_ENTRIES) data[key] = [];
  for (const row of items.rows) (data[row.section] as unknown[]).push(row.data);
  return { data, version: head.rows[0].version, updatedAt: head.rows[0].updated_at.toISOString() };
}

export function loadPlanner(id = PLANNER_ID): Promise<StoredPlanner | null> {
  // One snapshot, so a save running at the same time is seen whole or not at all.
  return transaction((c) => read(c, id), "BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
}

/**
 * Save `data` if the stored planner is still at `baseVersion` (0 = it must not exist yet).
 * Returns the new version, or `{ conflict }` with what is stored now when someone else saved first.
 */
export async function savePlanner(
  data: unknown,
  baseVersion: number,
  id = PLANNER_ID
): Promise<{ version: number; updatedAt: string } | { conflict: StoredPlanner | null }> {
  const all = data as Record<string, unknown>;
  const settings = Object.fromEntries(Object.entries(all).filter(([k]) => !(k in SECTIONS)));

  const saved = await transaction(async (c) => {
    const { rows } =
      baseVersion === 0
        ? await c.query(
            `INSERT INTO planners (id, settings) VALUES ($1, $2::jsonb)
             ON CONFLICT (id) DO NOTHING RETURNING version, updated_at`,
            [id, JSON.stringify(settings)]
          )
        : await c.query(
            `UPDATE planners SET settings = $2::jsonb, version = version + 1, updated_at = now()
             WHERE id = $1 AND version = $3 RETURNING version, updated_at`,
            [id, JSON.stringify(settings), baseVersion]
          );
    if (!rows[0]) return null; // someone else saved first: change nothing
    for (const [key, t] of SECTION_ENTRIES) {
      const list = Array.isArray(all[key]) ? all[key] : [];
      await c.query(`DELETE FROM ${t} WHERE planner_id = $1`, [id]);
      await c.query(
        `INSERT INTO ${t} (planner_id, position, id, data)
         SELECT $1, x.ord - 1, x.item->>'id', x.item FROM jsonb_array_elements($2::jsonb) WITH ORDINALITY AS x(item, ord)`,
        [id, JSON.stringify(list)]
      );
    }
    return { version: rows[0].version as number, updatedAt: (rows[0].updated_at as Date).toISOString() };
  });

  return saved ?? { conflict: await loadPlanner(id) };
}
