import { ApiError, readJson, reply, withPlanner } from "@/lib/api";
import { loadPlanner, savePlanner } from "@/lib/db";
import { plannerProblem } from "@/lib/schema";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const MAX_VERSION = 2 ** 31 - 1; // Postgres integer

/** GET → 200 { data, version, updatedAt } · 404 when nothing is saved yet · 503 without a database. */
export function GET(req: Request) {
  return withPlanner(req, async () => {
    const row = await loadPlanner();
    if (!row) throw new ApiError(404, "Not found");
    return reply(row);
  });
}

/**
 * PUT { data, version } where `version` is the one the client last loaded (0 to create) and `data` the complete planner.
 * 200 { version, updatedAt } · 409 { data, version, updatedAt } when someone else saved first.
 */
export function PUT(req: Request) {
  return withPlanner(req, async () => {
    const { data, version } = await readJson(req);
    if (typeof version !== "number" || !Number.isInteger(version) || version < 0 || version > MAX_VERSION)
      throw new ApiError(400, '"version" must be the version you loaded, or 0 to create the planner');
    const problem = plannerProblem(data);
    if (problem) throw new ApiError(400, problem);

    const res = await savePlanner(data, version);
    if ("conflict" in res) return reply(res.conflict ?? { error: "Conflict" }, 409);
    return reply(res);
  });
}
