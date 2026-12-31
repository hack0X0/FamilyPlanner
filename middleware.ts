import { NextResponse, type NextRequest } from "next/server";
import { checkSession } from "@/lib/auth";

/**
 * Sends anyone not signed in to /login, and renews sessions. Does nothing when no login is configured: see lib/auth.ts.
 * Pages hold no planner data, so this is a convenience: the API routes do their own check.
 */
export async function middleware(req: NextRequest) {
  const { pathname, search } = req.nextUrl;
  const { status, toSet } = await checkSession(req, req.cookies.getAll());

  // Pass a renewed session on to the page as well as to the browser.
  toSet.forEach(({ name, value }) => req.cookies.set(name, value));
  let res = NextResponse.next({ request: req });
  if (pathname === "/login") {
    if (status === "in") res = NextResponse.redirect(new URL("/", req.url));
  } else if (status === "out") {
    const login = new URL("/login", req.url);
    if (pathname + search !== "/") login.searchParams.set("next", pathname + search);
    res = NextResponse.redirect(login);
  } // "down": let the page load, so it can work offline from this browser's copy

  toSet.forEach(({ name, value, options }) => res.cookies.set(name, value, options));
  if (toSet.length) res.headers.set("Cache-Control", "private, no-store");
  return res;
}

export const config = {
  matcher: ["/((?!api/|_next/static|_next/image|favicon.ico).*)"],
};
