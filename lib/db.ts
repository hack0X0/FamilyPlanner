import "server-only";
import { Pool } from "pg";

/**
 * PostgreSQL access (server only). Each planner is one row holding the whole PlannerState as JSONB,
 * with a version number for optimistic concurrency: a save must name the version it was based on.
 * Without DATABASE_URL the app runs browser-only and the API answers 503.
 */

const SCHEMA = `
CREATE TABLE IF NOT EXISTS planners (
  id         text        PRIMARY KEY,
  data       jsonb       NOT NULL,
  version    integer     NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
-- With no policies, row-level security blocks every role except the table owner (this app).
-- On Supabase that keeps the table out of reach of the anon/authenticated REST API.
ALTER TABLE planners ENABLE ROW LEVEL SECURITY;
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN REVOKE ALL ON planners FROM anon; END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN REVOKE ALL ON planners FROM authenticated; END IF;
END $$;`;

/** Which planner row this server reads and writes. One household per deployment until accounts exist. */
export const PLANNER_ID = process.env.PLANNER_ID || "default";

export const dbConfigured = () => !!process.env.DATABASE_URL;

// Keep one pool across hot reloads in development.
const g = globalThis as unknown as { __plannerPool?: Pool; __plannerSchema?: Promise<void> };

function pool() {
  if (!g.__plannerPool) {
    g.__plannerPool = new Pool({
      connectionString: process.env.DATABASE_URL,
      max: Number(process.env.DATABASE_POOL_MAX || 5),
      ssl: process.env.DATABASE_SSL === "true" ? { rejectUnauthorized: false } : undefined,
    });
  }
  return g.__plannerPool;
}

/** The pool, after making sure the table exists (once per process). */
async function db() {
  const p = pool();
  g.__plannerSchema ??= p.query(SCHEMA).then(() => undefined).catch((e) => {
    g.__plannerSchema = undefined; // retry on the next request
    throw e;
  });
  await g.__plannerSchema;
  return p;
}

export type StoredPlanner = { data: unknown; version: number; updatedAt: string };

export async function loadPlanner(id = PLANNER_ID): Promise<StoredPlanner | null> {
  const { rows } = await (await db()).query(
    "SELECT data, version, updated_at FROM planners WHERE id = $1",
    [id]
  );
  if (!rows[0]) return null;
  return { data: rows[0].data, version: rows[0].version, updatedAt: rows[0].updated_at.toISOString() };
}

/**
 * Save `data` if the stored row is still at `baseVersion` (0 = the row must not exist yet).
 * Returns the new version, or `{ conflict }` with what is stored now when someone else saved first.
 */
export async function savePlanner(
  data: unknown,
  baseVersion: number,
  id = PLANNER_ID
): Promise<{ version: number; updatedAt: string } | { conflict: StoredPlanner | null }> {
  const p = await db();
  const json = JSON.stringify(data);
  const { rows } =
    baseVersion === 0
      ? await p.query(
          `INSERT INTO planners (id, data) VALUES ($1, $2::jsonb)
           ON CONFLICT (id) DO NOTHING RETURNING version, updated_at`,
          [id, json]
        )
      : await p.query(
          `UPDATE planners SET data = $2::jsonb, version = version + 1, updated_at = now()
           WHERE id = $1 AND version = $3 RETURNING version, updated_at`,
          [id, json, baseVersion]
        );
  if (rows[0]) return { version: rows[0].version, updatedAt: rows[0].updated_at.toISOString() };
  return { conflict: await loadPlanner(id) };
}
