import { ApiError, readJson, reply, withPlanner } from "@/lib/api";
import { changeItem, deleteItem, getItem } from "@/lib/db";
import { findProblem, isListKey, mergePatch, type Json } from "@/lib/schema";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type Ctx = { params: { section: string; id: string } };

const found = <T,>(res: T | null): T => {
  if (!res) throw new ApiError(404, "No such item");
  return res;
};

/** GET /api/tasks/<id> → { item, version } */
export function GET(req: Request, { params: { section, id } }: Ctx) {
  return withPlanner(req, async () => {
    if (!isListKey(section)) throw new ApiError(404, "No such section");
    return reply(found(await getItem(section, id)));
  });
}

/** PATCH /api/tasks/<id> { done: true } → { item, version }. A JSON merge patch: null removes a field. */
export function PATCH(req: Request, { params: { section, id } }: Ctx) {
  return withPlanner(req, async () => {
    if (!isListKey(section)) throw new ApiError(404, "No such section");
    const { id: newId, ...patch } = await readJson(req);
    if (newId !== undefined && newId !== id) throw new ApiError(400, '"id" can\'t be changed');
    return reply(found(await changeItem(section, id, (item) => {
      const next = mergePatch(item, patch) as Json;
      const problem = findProblem(section, next, Object.keys(patch));
      if (problem) throw new ApiError(400, problem);
      return next;
    })));
  });
}

/** DELETE /api/tasks/<id> → { version } */
export function DELETE(req: Request, { params: { section, id } }: Ctx) {
  return withPlanner(req, async () => {
    if (!isListKey(section)) throw new ApiError(404, "No such section");
    return reply(found(await deleteItem(section, id)));
  });
}
