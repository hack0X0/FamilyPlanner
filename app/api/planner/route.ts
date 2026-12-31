import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { checkSession } from "@/lib/auth";
import { dbConfigured, loadPlanner, savePlanner } from "@/lib/db";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const MAX_BYTES = 5 * 1024 * 1024;
const noStore = { "Cache-Control": "no-store" };

const unavailable = () =>
  NextResponse.json({ error: "No database configured" }, { status: 503, headers: noStore });

/** The answer to send instead of the data when this request isn't signed in, else null. The middleware doesn't cover the API. */
async function refuse(req: Request) {
  const { status, toSet } = await checkSession(req, cookies().getAll());
  toSet.forEach(({ name, value, options }) => cookies().set(name, value, options));
  if (status === "in") return null;
  return status === "out"
    ? NextResponse.json({ error: "Not signed in" }, { status: 401, headers: noStore })
    : NextResponse.json({ error: "Sign-in service unreachable" }, { status: 502, headers: noStore });
}

function failed(e: unknown) {
  console.error("[api/planner]", e);
  return NextResponse.json({ error: "Database error" }, { status: 500, headers: noStore });
}

/** GET → 200 { data, version, updatedAt } · 404 when nothing is saved yet · 503 without a database. */
export async function GET(req: Request) {
  const refused = await refuse(req);
  if (refused) return refused;
  if (!dbConfigured()) return unavailable();
  try {
    const row = await loadPlanner();
    if (!row) return NextResponse.json({ error: "Not found" }, { status: 404, headers: noStore });
    return NextResponse.json(row, { headers: noStore });
  } catch (e) {
    return failed(e);
  }
}

/**
 * PUT { data, version } where `version` is the one the client last loaded (0 to create).
 * 200 { version, updatedAt } · 409 { data, version, updatedAt } when someone else saved first.
 */
export async function PUT(req: Request) {
  const refused = await refuse(req);
  if (refused) return refused;
  if (!dbConfigured()) return unavailable();
  const text = await req.text();
  if (text.length > MAX_BYTES) return NextResponse.json({ error: "Too large" }, { status: 413, headers: noStore });

  let body: { data?: unknown; version?: unknown };
  try {
    body = JSON.parse(text);
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400, headers: noStore });
  }
  const { data, version } = body;
  const looksLikePlanner =
    !!data && typeof data === "object" && !Array.isArray(data) && Array.isArray((data as { members?: unknown }).members);
  if (!looksLikePlanner || typeof version !== "number" || !Number.isInteger(version) || version < 0)
    return NextResponse.json({ error: "Expected { data: PlannerState, version: number }" }, { status: 400, headers: noStore });

  try {
    const res = await savePlanner(data, version);
    if ("conflict" in res) return NextResponse.json(res.conflict ?? { error: "Conflict" }, { status: 409, headers: noStore });
    return NextResponse.json(res, { headers: noStore });
  } catch (e) {
    return failed(e);
  }
}
