"use client";

import { useEffect, Suspense, useRef } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { api } from "@/lib/axios";
import { useAuthStore } from "@/store/authStore";
import { toast } from "sonner";
import { motion } from "framer-motion";
import { Loader2 } from "lucide-react";
import { consumeGithubOAuthState } from "@/lib/githubOAuthState";
import { safeRedirectPath } from "@/lib/safeRedirect";

function GithubCallbackHandler() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const login = useAuthStore((state) => state.login);
  const processed = useRef(false);

  useEffect(() => {
    if (processed.current) return;
    processed.current = true;
    const state = searchParams.get("state");
    if (!consumeGithubOAuthState(state)) {
      toast.error("GitHub sign-in could not be verified. Please try again.");
      router.replace("/login");
      return;
    }
    const code = searchParams.get("code");
    if (!code) {
      toast.error("GitHub authorization failed.");
      router.push("/login");
      return;
    }

    const processGithubLogin = async () => {
      try {
        const redirectUri = sessionStorage.getItem("pulseops_github_redirect_uri") || `${window.location.origin}/auth/github/callback`;
        sessionStorage.removeItem("pulseops_github_redirect_uri");
        const response = await api.post("/auth/github", { code, redirectUri });
        if (response.data.success) {
          toast.success("GitHub authentication complete");
          login(
            response.data.data.user,
            response.data.data.organization
          );
          const requested = sessionStorage.getItem("pulseops_oauth_redirect");
          sessionStorage.removeItem("pulseops_oauth_redirect");
          router.replace(safeRedirectPath(requested));
        }
      } catch (error: unknown) {
        const apiMessage = (error as { response?: { data?: { message?: string } } })?.response?.data?.message;
        const message = apiMessage || (error instanceof Error ? error.message : "Failed to authenticate with GitHub");
        toast.error(message);
        router.push("/login");
      }
    };

    processGithubLogin();
  }, [searchParams, router, login]);

  return (
    <div className="min-h-screen flex items-center justify-center bg-zinc-950 text-white flex-col space-y-4">
      <motion.div animate={{ rotate: 360 }} transition={{ duration: 1, repeat: Infinity, ease: "linear" }}>
        <Loader2 className="w-12 h-12 text-blue-500" />
      </motion.div>
      <p className="text-zinc-400 animate-pulse">Establishing uplink with GitHub servers...</p>
    </div>
  );
}

export default function GithubCallbackPage() {
  return (
    <Suspense fallback={<div className="min-h-screen flex items-center justify-center bg-zinc-950 text-white">Loading...</div>}>
      <GithubCallbackHandler />
    </Suspense>
  );
}
