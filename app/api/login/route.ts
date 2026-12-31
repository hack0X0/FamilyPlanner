import { cookies } from "next/headers";
import { answer, readJson, reply } from "@/lib/api";
import { AUTH_COOKIE, loginEnabled, signIn, signOut } from "@/lib/auth";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const REFUSED = {
  wrong: [401, "Wrong email or password."],
  unconfirmed: [403, "Confirm your email address first, using the link you were sent."],
  denied: [403, "This account doesn't have access to this planner."],
  down: [502, "The sign-in service can't be reached. Please try again."],
  busy: [429, "Too many sign-in attempts. Please wait a few minutes and try again."],
  misconfigured: [500, "Sign-in isn't set up correctly on the server. Its log says why."],
} as const;

/** GET → { enabled }: whether this deployment has a login (so Settings knows to offer "Sign out"). */
export async function GET() {
  return reply({ enabled: loginEnabled() });
}

/** POST { email, password } → 200 and session cookies, or { error } to show. */
export function POST(req: Request) {
  return answer(async () => {
    if (!loginEnabled()) return reply({ error: "No login is configured." }, 404);
    const { email, password } = await readJson(req);
    if (typeof email !== "string" || typeof password !== "string") return reply({ error: "Enter an email and password." }, 400);

    const result = await signIn(req, email.trim(), password);
    if (result.status !== "in") {
      if (result.status === "wrong") await new Promise((r) => setTimeout(r, 1000)); // slow down guessing
      const [status, error] = REFUSED[result.status];
      return reply({ error }, status);
    }
    const res = reply({ ok: true });
    result.toSet.forEach(({ name, value, options }) => res.cookies.set(name, value, options));
    return res;
  });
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
