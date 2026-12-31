import { ApiError, readJson, reply, withPlanner } from "@/lib/api";
import { changeSettings, getSettings } from "@/lib/db";
import { findProblem, mergePatch, type Json } from "@/lib/schema";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** GET → { settings, version }: the parts of the planner that aren't lists (income, water, quotes…). */
export function GET(req: Request) {
  return withPlanner(req, async () => {
    const res = await getSettings();
    if (!res) throw new ApiError(404, "Nothing is saved yet");
    return reply(res);
  });
}

/** PATCH { water: { "2027-01-02": 5 } } → { settings, version }. A JSON merge patch: null removes a field. */
export function PATCH(req: Request) {
  return withPlanner(req, async () => {
    const patch = await readJson(req);
    const res = await changeSettings((settings) => {
      const next = mergePatch(settings, patch) as Json;
      const problem = findProblem("settings", next, Object.keys(patch));
      if (problem) throw new ApiError(400, problem);
      return next;
    });
    if (!res) throw new ApiError(404, "Nothing is saved yet");
    return reply(res);
  });
}
