"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useState } from "react";
import { api } from "@/lib/axios";
import { Button } from "@/components/ui/button";
import { useAuthStore } from "@/store/authStore";

export default function AcceptInvitationPage() {
  const params = useParams<{ token: string }>();
  const router = useRouter();
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated);
  const updateAuth = useAuthStore((state) => state.login);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const token = params.token;
  const redirect = `/invite/${encodeURIComponent(token)}`;

  const accept = async () => {
    setBusy(true);
    setMessage("");
    try {
      await api.post(`/auth/invitations/${encodeURIComponent(token)}/accept`);

      // Accepting an invite changes the user's organization on the server.
      // Rotate the auth cookies so the next dashboard request uses the new org.
      await api.post("/auth/refresh", {});
      const profileResponse = await api.get("/auth/me");
      const updatedUser = profileResponse.data?.data;
      if (updatedUser?.organization) {
        updateAuth(updatedUser, updatedUser.organization);
      }

      router.replace("/dashboard");
    } catch (error: unknown) {
      const responseMessage = (error as { response?: { data?: { message?: string } } })?.response?.data?.message;
      setMessage(responseMessage || "Invitation could not be accepted. Sign in with the email address this invitation was sent to.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#10131d] p-6 text-white">
      <section className="w-full max-w-lg rounded-3xl border border-white/15 bg-white/[0.08] p-8 text-center shadow-2xl backdrop-blur-xl">
        <p className="mb-3 text-sm uppercase tracking-[0.2em] text-cyan-300">PulseOps invitation</p>
        <h1 className="mb-3 text-3xl font-semibold">Join your team</h1>
        <p className="mb-7 text-white/70">Accept this invitation to join the organization. Sign in using the email address that received the invitation.</p>
        {message && <p role="alert" className="mb-5 rounded-xl bg-red-500/15 p-3 text-sm text-red-200">{message}</p>}
        {isAuthenticated ? (
          <Button onClick={accept} disabled={busy} className="w-full rounded-full">{busy ? "Joining…" : "Accept invitation"}</Button>
        ) : (
          <div className="space-y-3">
            <Link className="block rounded-full bg-white px-5 py-3 font-medium text-black" href={`/login?redirect=${encodeURIComponent(redirect)}`}>Sign in to accept</Link>
            <Link className="block rounded-full border border-white/20 px-5 py-3 font-medium text-white" href={`/signup?redirect=${encodeURIComponent(redirect)}`}>Create an account</Link>
            <p className="text-xs text-white/50">You need an account using the invited email address.</p>
          </div>
        )}
      </section>
    </main>
  );
}
