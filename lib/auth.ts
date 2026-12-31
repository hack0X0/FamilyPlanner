import { createServerClient } from "@supabase/ssr";

/**
 * Sign-in through Supabase Auth, on when SUPABASE_URL and SUPABASE_ANON_KEY are set. Without them the app is open.
 *
 * Supabase holds the accounts, passwords and sessions; this app only talks to it from the server, and keeps the session
 * in httpOnly cookies. The Supabase may be shared with other apps and allow public sign-ups, so having an account is
 * not enough: only the confirmed addresses in ALLOWED_EMAILS get in (nobody, when it's empty).
 *
 * Runs in the middleware (edge) and in the API routes (Node).
 */

/** Our own name, because cookies are shared between ports: another Supabase app on this host would otherwise clash. */
export const AUTH_COOKIE = "family-planner-auth";

type Cookie = { name: string; value: string };
export type CookieToSet = Cookie & { options: Record<string, unknown> };

export const loginEnabled = () => !!(process.env.SUPABASE_URL || process.env.SUPABASE_ANON_KEY);

function isAllowed(user: { email?: string; email_confirmed_at?: string } | null) {
  if (!user?.email || !user.email_confirmed_at) return false;
  const allowed = (process.env.ALLOWED_EMAILS ?? "").split(",").map((e) => e.trim().toLowerCase()).filter(Boolean);
  return allowed.includes(user.email.toLowerCase());
}

/** Session cookies are `secure` only over HTTPS: browsers would drop them on a plain-HTTP home network address. */
function isHttps(req: Request) {
  const proto = req.headers.get("x-forwarded-proto")?.split(",")[0].trim();
  return proto ? proto === "https" : new URL(req.url).protocol === "https:";
}

/** Why Supabase gave no usable answer: unreachable, too many requests, or this app's own settings are wrong. */
type Problem = "down" | "busy" | "misconfigured";

function misconfigured(why: string) {
  console.error(`[auth] ${why}: check SUPABASE_URL and SUPABASE_ANON_KEY`);
  return "misconfigured" as const;
}

/** Null when the settings can't work. */
function connect(req: Request, cookies: Cookie[]) {
  const url = process.env.SUPABASE_URL, key = process.env.SUPABASE_ANON_KEY;
  if (!url || !key || !/^https?:\/\/[^/]/.test(url)) {
    misconfigured("The Supabase URL or key is missing or invalid");
    return null;
  }
  const result = { problem: null as Problem | null, toSet: [] as CookieToSet[] };
  const client = createServerClient(url, key, {
    cookieOptions: { name: AUTH_COOKIE, httpOnly: true, sameSite: "lax", secure: isHttps(req), path: "/" },
    cookies: { getAll: () => cookies, setAll: (list) => { result.toSet.push(...(list as CookieToSet[])); } },
    global: {
      // The client retries an unreachable server for up to 30 s. Fail at once instead, so the app can go offline.
      fetch: async (url, init) => {
        try {
          const res = await fetch(url, { ...init, cache: "no-store", signal: AbortSignal.timeout(5000) });
          // Supabase Auth's own errors have a code; a 401 without one is the gateway refusing our key.
          const refused = res.status === 401 && !("code" in (await res.clone().json().catch(() => ({}))));
          if (refused) result.problem = misconfigured("Supabase refused the key");
          else if (res.status === 429) result.problem = "busy";
          else if (res.status >= 500) result.problem = "down";
          else return res;
        } catch {
          result.problem = "down"; // unreachable or too slow
        }
        // 400, because the client would retry a 5xx. Callers look at `problem` first, so this answer is never believed.
        return new Response("{}", { status: 400, headers: { "Content-Type": "application/json" } });
      },
    },
  });
  return { client, result };
}

/**
 * Checks the session with Supabase, renewing it when needed. The caller must send `toSet` to the browser.
 * `down`: Supabase gave no usable answer, so we can't tell; the session is left alone.
 */
export async function checkSession(req: Request, cookies: Cookie[]): Promise<{ status: "in" | "out" | "down"; toSet: CookieToSet[] }> {
  if (!loginEnabled()) return { status: "in", toSet: [] };
  const c = connect(req, cookies);
  if (!c) return { status: "down", toSet: [] };
  const { client, result } = c;
  const { data } = await client.auth.getUser();
  if (result.problem) return { status: "down", toSet: [] };
  return { status: isAllowed(data.user) ? "in" : "out", toSet: result.toSet };
}

export async function signIn(req: Request, email: string, password: string) {
  const c = connect(req, []);
  if (!c) return { status: "misconfigured" as const };
  const { client, result } = c;
  const { data, error } = await client.auth.signInWithPassword({ email, password });
  if (result.problem) return { status: result.problem };
  // Older Supabase Auth versions send no code for this, only the message.
  if (error) return { status: error.code === "email_not_confirmed" || /not confirmed/i.test(error.message) ? ("unconfirmed" as const) : ("wrong" as const) };
  if (!isAllowed(data.user)) {
    await client.auth.signOut({ scope: "local" });
    return { status: "denied" as const };
  }
  return { status: "in" as const, toSet: result.toSet };
}

/** Ends this browser's session at Supabase. The caller clears the cookies either way. */
export async function signOut(req: Request, cookies: Cookie[]) {
  if (loginEnabled()) await connect(req, cookies)?.client.auth.signOut({ scope: "local" });
}
