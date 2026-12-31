import { ApiError, readJson, reply, withPlanner } from "@/lib/api";
import { addItem, listItems } from "@/lib/db";
import { isListKey, newItem } from "@/lib/schema";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type Ctx = { params: { section: string } };

/** GET /api/tasks → { items, version }. The sections are the lists in PlannerState. */
export function GET(req: Request, { params: { section } }: Ctx) {
  return withPlanner(req, async () => {
    if (!isListKey(section)) throw new ApiError(404, "No such section");
    const res = await listItems(section);
    if (!res) throw new ApiError(404, "Nothing is saved yet");
    return reply(res);
  });
}

/** POST /api/tasks { title, date, … } → 201 { item, version } */
export function POST(req: Request, { params: { section } }: Ctx) {
  return withPlanner(req, async () => {
    if (!isListKey(section)) throw new ApiError(404, "No such section");
    const body = await readJson(req);
    const id = body.id ?? crypto.randomUUID();
    if (typeof id !== "string" || !id.trim()) throw new ApiError(400, '"id" must be text that isn\'t empty');
    const made = newItem(section, body);
    if ("problem" in made) throw new ApiError(400, made.problem);

    const item = { id, ...made.item };
    const res = await addItem(section, item);
    if (!res) throw new ApiError(404, "Nothing is saved yet");
    if ("exists" in res) throw new ApiError(409, "There is already an item with this id");
    return reply({ item, version: res.version }, 201);
  });
}
