import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { AUTH_COOKIE, loginEnabled, signIn, signOut } from "@/lib/auth";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const reply = (body: object, status = 200) => NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });

const REFUSED = {
  wrong: [401, "Wrong email or password."],
  unconfirmed: [403, "Confirm your email address first, using the link you were sent."],
  denied: [403, "This account doesn't have access to this planner."],
  down: [502, "The sign-in service can't be reached. Please try again."],
} as const;

/** GET → { enabled }: whether this deployment has a login (so Settings knows to offer "Sign out"). */
export async function GET() {
  return reply({ enabled: loginEnabled() });
}

/** POST { email, password } → 200 and session cookies, or { error } to show. */
export async function POST(req: Request) {
  if (!loginEnabled()) return reply({ error: "No login is configured." }, 404);
  const body = (await req.json().catch(() => null)) as { email?: unknown; password?: unknown } | null;
  if (typeof body?.email !== "string" || typeof body.password !== "string") return reply({ error: "Enter an email and password." }, 400);

  const result = await signIn(req, body.email.trim(), body.password);
  if (result.status !== "in") {
    if (result.status === "wrong") await new Promise((r) => setTimeout(r, 1000)); // slow down guessing
    const [status, error] = REFUSED[result.status];
    return reply({ error }, status);
  }
  const res = reply({ ok: true });
  result.toSet.forEach(({ name, value, options }) => res.cookies.set(name, value, options));
  return res;
}

/** DELETE signs this browser out. */
export async function DELETE(req: Request) {
  const all = cookies().getAll();
  await signOut(req, all);
  const res = reply({ ok: true });
  // A long session is split over several cookies: <name>.0, <name>.1…
  all.filter((c) => c.name.startsWith(AUTH_COOKIE)).forEach((c) => res.cookies.set(c.name, "", { path: "/", maxAge: 0 }));
  return res;
}
