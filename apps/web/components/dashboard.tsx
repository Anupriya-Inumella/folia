"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import type { BetaUser, ChatMessageRecord, ChatSessionRecord } from "@folia/shared";

import { AgentChatPane } from "@/components/agent-chat";

type DashboardProps = {
  initialUser: BetaUser | null;
  initialChatSession: ChatSessionRecord | null;
  initialMessages: ChatMessageRecord[];
};

type AuthMode = "login" | "register";

type AuthResponse = {
  ok: boolean;
  user?: BetaUser;
  error?: string;
};

// Folia dashboard: auth screen for signed-out users, and a single
// AgentChatPane for signed-in users. All research/support/relax interactions
// flow through the agent — there are no other tabs or surfaces here.
export function Dashboard({
  initialUser,
  initialChatSession,
  initialMessages,
}: DashboardProps) {
  const [user, setUser] = useState<BetaUser | null>(initialUser);
  const [authMode, setAuthMode] = useState<AuthMode>("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [authError, setAuthError] = useState<string | null>(null);
  const [isAuthenticating, setIsAuthenticating] = useState(false);
  const router = useRouter();

  async function submitAuth() {
    setAuthError(null);
    setIsAuthenticating(true);
    try {
      const endpoint = authMode === "register" ? "/api/auth/register" : "/api/auth/login";
      const response = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: email.trim(),
          password,
          displayName: authMode === "register" ? displayName.trim() : undefined,
        }),
      });
      const json = (await response.json()) as AuthResponse;
      if (!json.ok || !json.user) {
        throw new Error(json.error ?? "Authentication failed.");
      }
      setUser(json.user);
      setEmail("");
      setPassword("");
      setDisplayName("");
      router.refresh();
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : "Authentication failed.");
    } finally {
      setIsAuthenticating(false);
    }
  }

  async function logout() {
    await fetch("/api/auth/logout", { method: "POST" });
    setUser(null);
    router.refresh();
  }

  if (!user) {
    return (
      <div className="mx-auto flex w-full max-w-5xl flex-col gap-8 px-6 py-10 lg:px-10">
        <section className="rounded-3xl border border-rose-200 bg-gradient-to-br from-rose-100 via-white to-fuchsia-100 p-8 shadow-sm">
          <div className="max-w-3xl space-y-4">
            <p className="text-sm font-semibold uppercase tracking-[0.2em] text-rose-700">
              Folia (Beta)
            </p>
            <h1 className="text-4xl font-semibold tracking-tight text-zinc-950">
              Research-rooted care for PCOS.
            </h1>
            <p className="text-lg text-zinc-700">
              Ask research-backed questions, check in when you&rsquo;re overwhelmed, and work
              with a companion that remembers what helped you before.
            </p>
          </div>
        </section>

        <section className="grid gap-6 lg:grid-cols-[1fr_0.9fr]">
          <article className="rounded-3xl border border-zinc-200 bg-white p-6 shadow-sm">
            <p className="text-sm font-semibold uppercase tracking-[0.2em] text-zinc-500">
              Beta access
            </p>
            <h2 className="mt-2 text-2xl font-semibold text-zinc-950">
              {authMode === "register" ? "Create your account" : "Sign in to continue"}
            </h2>
            <p className="mt-2 text-sm text-zinc-600">
              We save your chat history and what you remember together so every session
              builds on the last.
            </p>

            <div className="mt-6 flex gap-3">
              {(["login", "register"] as AuthMode[]).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setAuthMode(mode)}
                  className={
                    "rounded-full px-4 py-2 text-sm font-medium transition " +
                    (authMode === mode
                      ? "bg-zinc-950 text-white"
                      : "bg-zinc-100 text-zinc-700 hover:bg-zinc-200")
                  }
                >
                  {mode === "login" ? "Sign in" : "Create account"}
                </button>
              ))}
            </div>

            <div className="mt-6 space-y-4">
              {authMode === "register" ? (
                <input
                  value={displayName}
                  onChange={(event) => setDisplayName(event.target.value)}
                  placeholder="Your name"
                  className="w-full rounded-2xl border border-zinc-300 bg-zinc-50 px-4 py-3 text-sm text-zinc-900 outline-none"
                />
              ) : null}
              <input
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                placeholder="Email"
                type="email"
                className="w-full rounded-2xl border border-zinc-300 bg-zinc-50 px-4 py-3 text-sm text-zinc-900 outline-none"
              />
              <input
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                placeholder="Password"
                type="password"
                className="w-full rounded-2xl border border-zinc-300 bg-zinc-50 px-4 py-3 text-sm text-zinc-900 outline-none"
              />
            </div>

            <button
              type="button"
              onClick={submitAuth}
              disabled={
                isAuthenticating ||
                !email.trim() ||
                !password.trim() ||
                (authMode === "register" && !displayName.trim())
              }
              className="mt-6 rounded-full bg-zinc-950 px-5 py-3 text-sm font-medium text-white transition hover:bg-zinc-800 disabled:cursor-not-allowed disabled:bg-zinc-400"
            >
              {isAuthenticating
                ? "Working..."
                : authMode === "register"
                  ? "Create account"
                  : "Sign in"}
            </button>

            {authError ? (
              <p className="mt-4 rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
                {authError}
              </p>
            ) : null}
          </article>

          <article className="rounded-3xl border border-zinc-200 bg-white p-6 shadow-sm">
            <p className="text-sm font-semibold uppercase tracking-[0.2em] text-zinc-500">
              What Folia does
            </p>
            <ul className="mt-4 space-y-3 text-sm text-zinc-700">
              <li>Answers grounded in approved PCOS research — with citations or a clear abstention.</li>
              <li>Breathwork and meditation suggestions chosen for what you&rsquo;re describing.</li>
              <li>Tables and charts when structured data is easier to read than prose.</li>
              <li>Memory of your labs, cycles, and what&rsquo;s helped you before.</li>
            </ul>
          </article>
        </section>
      </div>
    );
  }

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-6 px-6 py-8 lg:px-10">
      <header className="flex flex-wrap items-center justify-between gap-4 rounded-3xl border border-rose-200 bg-gradient-to-br from-rose-100 via-white to-fuchsia-100 px-6 py-5 shadow-sm">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-rose-700">
            Folia (Beta)
          </p>
          <p className="text-sm text-zinc-700">
            Signed in as <span className="font-medium text-zinc-950">{user.displayName}</span>
          </p>
        </div>
        <button
          type="button"
          onClick={logout}
          className="rounded-full bg-white/80 px-4 py-2 text-sm font-medium text-zinc-900 transition hover:bg-white"
        >
          Sign out
        </button>
      </header>

      <AgentChatPane
        initialChatSession={initialChatSession}
        initialMessages={initialMessages}
      />
    </div>
  );
}
