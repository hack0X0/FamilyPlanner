import "server-only";
import { Pool, type PoolClient } from "pg";
import type { Json, ListKey } from "./schema";

/**
 * PostgreSQL access (server only), for any Postgres such as an existing Supabase.
 *
 * Tables, created on first use:
 * - `planners`: one row per household, with the version number used for optimistic concurrency
 *   (a save must name the version it was based on) and the small settings (income, water, quotes…).
 * - `planner_<section>`: one table per list in PlannerState (members, events, vehicles…), one row per item,
 *   with the item itself as JSONB and its position in the list.
 *
 * The browser saves the whole planner at once; a save replaces every section in one transaction. The section endpoints
 * change one item. Both bump the version, so browsers notice.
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
  symptoms: "planner_symptoms",
} as const satisfies Record<ListKey, string>;

const SECTION_ENTRIES = Object.entries(SECTIONS) as [keyof typeof SECTIONS, string][];

// With no policies, row-level security blocks every role except the table owner (this app).
// On Supabase that keeps the tables out of reach of the anon/authenticated REST API.
// Skips tables already done: ALTER TABLE locks them, which can deadlock with another copy of the app on this database.
const lockDown = (t: string) => `
DO $$ BEGIN
  IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid = '${t}'::regclass) THEN
    ALTER TABLE ${t} ENABLE ROW LEVEL SECURITY;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN REVOKE ALL ON ${t} FROM anon; END IF;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN REVOKE ALL ON ${t} FROM authenticated; END IF;
  END IF;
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
    // Give up on a database that doesn't answer, so the app can go offline instead of waiting forever.
    connectionTimeoutMillis: 5_000,
    query_timeout: 10_000,
  });
  // An idle connection was lost (say, the database restarted). The pool replaces it.
  if (!g.__plannerPool.listenerCount("error")) g.__plannerPool.on("error", (e) => console.error("[db]", e.message));
  return g.__plannerPool;
}

/** For reads: one snapshot, so a save running at the same time is seen whole or not at all. */
const SNAPSHOT = "BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY";

/** Run `fn` in a transaction, after making sure the tables exist (once per process). */
async function transaction<T>(fn: (c: PoolClient) => Promise<T>, begin = "BEGIN"): Promise<T> {
  const p = pool();
  g.__plannerSchema ??= p.query(SCHEMA).then(() => undefined).catch((e) => {
    g.__plannerSchema = undefined; // retry on the next request
    throw e;
  });
  await g.__plannerSchema;
  const c = await p.connect();
  let broken = false;
  try {
    await c.query(begin);
    const result = await fn(c);
    await c.query("COMMIT");
    return result;
  } catch (e) {
    // After a timeout the connection is still busy with the old query: close it, which also rolls back.
    broken = e instanceof Error && e.message === "Query read timeout";
    if (!broken) await c.query("ROLLBACK").catch(() => { broken = true; });
    throw e;
  } finally {
    c.release(broken);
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
  return transaction((c) => read(c, id), SNAPSHOT);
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

/* ---------- One section or item at a time ---------- */

/** Runs `fn` and moves the planner to its next version, one change at a time. Null when there is no planner, or when `fn` returns null. */
function change<T extends object>(fn: (c: PoolClient, id: string) => Promise<T | null>): Promise<(T & { version: number }) | null> {
  return transaction(async (c) => {
    const locked = await c.query("SELECT 1 FROM planners WHERE id = $1 FOR UPDATE", [PLANNER_ID]);
    const result = locked.rows[0] ? await fn(c, PLANNER_ID) : null;
    if (!result) return null;
    const { rows } = await c.query("UPDATE planners SET version = version + 1, updated_at = now() WHERE id = $1 RETURNING version", [PLANNER_ID]);
    return { ...result, version: rows[0].version as number };
  });
}

export function listItems(key: ListKey): Promise<{ items: Json[]; version: number } | null> {
  return transaction(async (c) => {
    const head = await c.query("SELECT version FROM planners WHERE id = $1", [PLANNER_ID]);
    if (!head.rows[0]) return null;
    const { rows } = await c.query(`SELECT data FROM ${SECTIONS[key]} WHERE planner_id = $1 ORDER BY position`, [PLANNER_ID]);
    return { items: rows.map((r) => r.data as Json), version: head.rows[0].version as number };
  }, SNAPSHOT);
}

export function getItem(key: ListKey, itemId: string): Promise<{ item: Json; version: number } | null> {
  return transaction(async (c) => {
    const { rows } = await c.query(
      `SELECT x.data, p.version FROM ${SECTIONS[key]} x JOIN planners p ON p.id = x.planner_id WHERE p.id = $1 AND x.id = $2 ORDER BY x.position LIMIT 1`,
      [PLANNER_ID, itemId]
    );
    return rows[0] ? { item: rows[0].data as Json, version: rows[0].version as number } : null;
  }, SNAPSHOT);
}

/** Adds `item` (with its id) to the end of the list. */
export async function addItem(key: ListKey, item: Json): Promise<{ version: number } | { exists: true } | null> {
  const t = SECTIONS[key];
  let exists = false;
  const res = await change(async (c, id) => {
    const { rowCount } = await c.query(
      `INSERT INTO ${t} (planner_id, position, id, data)
       SELECT $1, (SELECT coalesce(max(position), -1) + 1 FROM ${t} WHERE planner_id = $1), $2, $3::jsonb
       WHERE NOT EXISTS (SELECT 1 FROM ${t} WHERE planner_id = $1 AND id = $2)`,
      [id, item.id, JSON.stringify(item)]
    );
    exists = !rowCount;
    return exists ? null : {};
  });
  return exists ? { exists: true } : res;
}

/** Replaces an item with what `edit` makes of it. `edit` may throw to change nothing. */
export function changeItem(key: ListKey, itemId: string, edit: (item: Json) => Json) {
  const t = SECTIONS[key];
  return change(async (c, id) => {
    const { rows } = await c.query(`SELECT position, data FROM ${t} WHERE planner_id = $1 AND id = $2 ORDER BY position LIMIT 1`, [id, itemId]);
    if (!rows[0]) return null;
    const item = edit(rows[0].data as Json);
    await c.query(`UPDATE ${t} SET data = $3::jsonb WHERE planner_id = $1 AND position = $2`, [id, rows[0].position, JSON.stringify(item)]);
    return { item };
  });
}

export function deleteItem(key: ListKey, itemId: string) {
  return change(async (c, id) => {
    const { rowCount } = await c.query(`DELETE FROM ${SECTIONS[key]} WHERE planner_id = $1 AND id = $2`, [id, itemId]);
    return rowCount ? {} : null;
  });
}

export function getSettings(): Promise<{ settings: Json; version: number } | null> {
  return transaction(async (c) => {
    const { rows } = await c.query("SELECT settings, version FROM planners WHERE id = $1", [PLANNER_ID]);
    return rows[0] ? { settings: rows[0].settings as Json, version: rows[0].version as number } : null;
  }, SNAPSHOT);
}

export function changeSettings(edit: (settings: Json) => Json) {
  return change(async (c, id) => {
    const { rows } = await c.query("SELECT settings FROM planners WHERE id = $1", [id]);
    const settings = edit(rows[0].settings as Json);
    await c.query("UPDATE planners SET settings = $2::jsonb WHERE id = $1", [id, JSON.stringify(settings)]);
    return { settings };
  });
}
