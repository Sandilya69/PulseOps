"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { isAxiosError } from "axios";
import { api } from "@/lib/axios";

const actions = {
  "forgot-password": ["Forgot password?", "Send reset link"],
  "reset-password": ["Choose a new password", "Reset password"],
  "verify-email": ["Confirm your email address", "Verify email"],
} as const;

export default function AccountRecovery({ mode }: { mode: keyof typeof actions }) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [title, action] = actions[mode];

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = new FormData(event.currentTarget);
    const token = new URLSearchParams(window.location.search).get("token");
    if (mode !== "forgot-password" && !token) {
      setError("This link is incomplete. Open the full link from your email.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const path = "/auth/" + mode;
      const response = mode === "verify-email"
        ? await api.get(path, { params: { token } })
        : await api.post(path, mode === "forgot-password"
          ? { email: form.get("email") }
          : { token, password: form.get("password") });
      setMessage(response.data.message);
      if (token) window.history.replaceState(null, "", window.location.pathname);
    } catch (err) {
      const data = isAxiosError(err) ? err.response?.data : undefined;
      setError(data?.errors?.password?.[0] || data?.message || "Unable to connect. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="min-h-screen grid place-items-center bg-slate-950 px-5 text-slate-100">
      <section className="w-full max-w-md space-y-6 rounded-2xl border border-slate-800 bg-slate-900 p-8">
        <p className="font-semibold text-blue-400">PulseOps</p>
        <h1 className="text-2xl font-bold">{title}</h1>
        {message ? <p role="status">{message}</p> : (
          <form method="post" className="space-y-5" onSubmit={submit}>
            {mode === "forgot-password" && (
              <label className="block">Email address
                <input name="email" required type="email" autoComplete="email"
                  className="mt-2 w-full rounded-lg border border-slate-600 bg-slate-950 p-3" />
              </label>
            )}
            {mode === "reset-password" && (
              <label className="block">New password
                <input name="password" required type="password" autoComplete="new-password"
                  minLength={8} maxLength={128} className="mt-2 w-full rounded-lg border border-slate-600 bg-slate-950 p-3" />
                <span className="text-sm text-slate-300">Use 8–128 characters with uppercase, lowercase and a number.</span>
              </label>
            )}
            {error && <p role="alert" className="text-red-300">{error}</p>}
            <button type="submit" disabled={busy} className="w-full rounded-lg bg-blue-600 p-3 font-semibold hover:bg-blue-500 disabled:opacity-60">
              {busy ? "Please wait…" : action}
            </button>
          </form>
        )}
        {error && mode === "reset-password" && <Link className="block text-blue-300" href="/forgot-password">Request another link</Link>}
        <Link className="block text-blue-300 hover:underline" href="/login">Back to login</Link>
      </section>
    </main>
  );
}
