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

function connect(req: Request, cookies: Cookie[]) {
  const result = { down: false, toSet: [] as CookieToSet[] };
  const client = createServerClient(process.env.SUPABASE_URL ?? "", process.env.SUPABASE_ANON_KEY ?? "", {
    cookieOptions: { name: AUTH_COOKIE, httpOnly: true, sameSite: "lax", secure: isHttps(req), path: "/" },
    cookies: { getAll: () => cookies, setAll: (list) => { result.toSet.push(...(list as CookieToSet[])); } },
    global: {
      // The client retries an unreachable server for up to 30 s. Fail at once instead, so the app can go offline.
      fetch: async (url, init) => {
        try {
          const res = await fetch(url, { ...init, cache: "no-store", signal: AbortSignal.timeout(5000) });
          if (res.status < 500) return res;
        } catch { /* unreachable or too slow */ }
        result.down = true;
        // 400, because the client would retry a 5xx. Callers look at `down` first, so this answer is never believed.
        return new Response("{}", { status: 400, headers: { "Content-Type": "application/json" } });
      },
    },
  });
  return { client, result };
}

/**
 * Checks the session with Supabase, renewing it when needed. The caller must send `toSet` to the browser.
 * `down`: Supabase can't be reached, so we can't tell; the session is left alone.
 */
export async function checkSession(req: Request, cookies: Cookie[]): Promise<{ status: "in" | "out" | "down"; toSet: CookieToSet[] }> {
  if (!loginEnabled()) return { status: "in", toSet: [] };
  const { client, result } = connect(req, cookies);
  const { data } = await client.auth.getUser();
  if (result.down) return { status: "down", toSet: [] };
  return { status: isAllowed(data.user) ? "in" : "out", toSet: result.toSet };
}

export async function signIn(req: Request, email: string, password: string) {
  const { client, result } = connect(req, []);
  const { data, error } = await client.auth.signInWithPassword({ email, password });
  if (result.down) return { status: "down" as const };
  if (error) return { status: error.code === "email_not_confirmed" ? ("unconfirmed" as const) : ("wrong" as const) };
  if (!isAllowed(data.user)) {
    await client.auth.signOut({ scope: "local" });
    return { status: "denied" as const };
  }
  return { status: "in" as const, toSet: result.toSet };
}

/** Ends this browser's session at Supabase. The caller clears the cookies either way. */
export async function signOut(req: Request, cookies: Cookie[]) {
  if (loginEnabled()) await connect(req, cookies).client.auth.signOut({ scope: "local" });
}
