import { NextResponse } from "next/server";
import { dbConfigured, loadPlanner, savePlanner } from "@/lib/db";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const MAX_BYTES = 5 * 1024 * 1024;
const noStore = { "Cache-Control": "no-store" };

const unavailable = () =>
  NextResponse.json({ error: "No database configured" }, { status: 503, headers: noStore });

function failed(e: unknown) {
  console.error("[api/planner]", e);
  return NextResponse.json({ error: "Database error" }, { status: 500, headers: noStore });
}

/** GET → 200 { data, version, updatedAt } · 404 when nothing is saved yet · 503 without a database. */
export async function GET() {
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
