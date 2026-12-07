-- The family planner: one row per household, the whole PlannerState as JSONB (see lib/db.ts).
-- `version` is bumped on every save; a save must name the version it was based on (optimistic concurrency).
CREATE TABLE IF NOT EXISTS public.planners (
  id         text        PRIMARY KEY,
  data       jsonb       NOT NULL,
  version    integer     NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Only the app reaches this table, connecting directly as its owner. With RLS on and no policies,
-- the anon and authenticated roles get nothing through the Supabase REST API.
ALTER TABLE public.planners ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.planners FROM anon, authenticated;
