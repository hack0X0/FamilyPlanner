import "server-only";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { checkSession } from "./auth";
import { dbConfigured } from "./db";

/** Shared by the API routes: replies, the session check, reading the body, and database errors. */

export const reply = (body: object, status = 200) => NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });

/** Thrown to answer with an error. */
export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

const MAX_BYTES = 5 * 1024 * 1024;

/** The request's JSON object, at most 5 MB. */
export async function readJson(req: Request): Promise<Record<string, unknown>> {
  // Browsers let any website send a POST with another content type without asking first (CORS).
  if (req.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json")
    throw new ApiError(415, "Send Content-Type: application/json");
  const chunks: Uint8Array[] = [];
  let size = 0;
  const reader = req.body?.getReader();
  for (let r = await reader?.read(); r && !r.done; r = await reader!.read()) {
    size += r.value.byteLength;
    if (size <= MAX_BYTES) chunks.push(r.value);
    else chunks.length = 0; // read on without keeping it: stopping here would cut the connection before our answer
  }
  if (size > MAX_BYTES) throw new ApiError(413, "Too large");
  let body: unknown;
  try {
    body = JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    throw new ApiError(400, "Invalid JSON");
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) throw new ApiError(400, "Expected a JSON object");
  return body as Record<string, unknown>;
}

/** Turns what `fn` throws into a JSON error. */
export async function answer(fn: () => Promise<NextResponse>): Promise<NextResponse> {
  try {
    return await fn();
  } catch (e) {
    if (e instanceof ApiError) return reply({ error: e.message }, e.status);
    // Postgres can't store some text that JSON allows: NUL characters and broken surrogate pairs.
    const code = (e as { code?: string } | null)?.code;
    if (code === "22P05" || code === "22P02") return reply({ error: "Some text contains characters that can't be stored" }, 400);
    console.error("[api]", e);
    return reply({ error: "Database error" }, 500);
  }
}

/** For every route that touches planner data: runs `fn` only for someone signed in, with a database. The middleware doesn't cover the API. */
export function withPlanner(req: Request, fn: () => Promise<NextResponse>) {
  return answer(async () => {
    const { status, toSet } = await checkSession(req, cookies().getAll());
    toSet.forEach(({ name, value, options }) => cookies().set(name, value, options));
    if (status === "out") throw new ApiError(401, "Not signed in");
    if (status === "down") throw new ApiError(502, "Your sign-in can't be checked right now");
    if (!dbConfigured()) throw new ApiError(503, "No database configured");
    return fn();
  });
}
