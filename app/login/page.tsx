"use client";

import { useState } from "react";
import { Field, btn, card, input } from "@/components/ui";

/** Where to go after signing in: `?next=`, but only within this app. */
function nextUrl() {
  try {
    const url = new URL(new URLSearchParams(window.location.search).get("next") ?? "/", window.location.origin);
    if (url.origin === window.location.origin) return url.href;
  } catch { /* not a URL */ }
  return "/";
}

export default function Login() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      if (res.ok) return window.location.replace(nextUrl());
      setError((await res.json().catch(() => null))?.error ?? "Something went wrong. Please try again.");
    } catch {
      setError("Can't reach the server. Please try again.");
    }
    setBusy(false);
  };

  return (
    <main className="min-h-screen flex items-center justify-center p-4">
      <div className="w-full max-w-sm">
        <h1 className="font-serif text-[32px] leading-tight text-ink text-center">Family Planner</h1>
        <p className="text-sm text-dim text-center mt-1 mb-6">Sign in to your household&apos;s planner</p>
        <form method="post" onSubmit={submit} className={`${card} space-y-4`}>
          <Field label="Email">
            <input className={input} name="email" type="email" autoComplete="username" autoFocus required value={email} onChange={(e) => setEmail(e.target.value)} />
          </Field>
          <Field label="Password">
            <input className={input} name="password" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
          </Field>
          {error && <p role="alert" className="text-sm text-danger">{error}</p>}
          <button type="submit" disabled={busy} className={`${btn} w-full disabled:opacity-60`}>{busy ? "Signing in…" : "Sign in"}</button>
        </form>
      </div>
    </main>
  );
}
