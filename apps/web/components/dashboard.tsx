"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  checkInOpener,
  relaxRoutines,
  type BetaUser,
  type ChatMessageRecord,
  type ChatSessionRecord,
  type GroundedAnswer,
  type InsightCard,
  type PatientMetric,
  type RelaxActivityRecord,
  type RelaxPreferenceRecord,
  type RelaxRoutine,
  type UserProfileRecord,
} from "@pcos/shared";

type DashboardProps = {
  initialUser: BetaUser | null;
  initialChatSession: ChatSessionRecord | null;
  initialMessages: ChatMessageRecord[];
  initialProfile: UserProfileRecord | null;
  initialRelaxActivity: RelaxActivityRecord[];
  initialRelaxPreferences: RelaxPreferenceRecord | null;
  sampleQuestion: string;
  sampleHistory: string;
  initialAnswer: GroundedAnswer;
  initialMetrics: PatientMetric[];
  initialCards: InsightCard[];
};

type InsightsApiResponse = {
  metrics: PatientMetric[];
  cards: InsightCard[];
  medicalHistory?: string;
  error?: string;
};

type HomeTab = "chat" | "insights" | "relax";
type AuthMode = "login" | "register";

type AuthResponse = {
  ok: boolean;
  user?: BetaUser;
  error?: string;
};

type ChatApiResponse = {
  ok: boolean;
  chatSession?: ChatSessionRecord;
  messages?: ChatMessageRecord[];
  profile?: UserProfileRecord;
  relaxOverview?: {
    recentActivity: RelaxActivityRecord[];
    preferences: RelaxPreferenceRecord;
  };
  error?: string;
};

type ChatChoicePrompt = {
  breathingMessage: string;
  researchMessage: string;
  originalMessage: string;
};

type RelaxApiResponse = {
  ok: boolean;
  overview?: {
    recentActivity: RelaxActivityRecord[];
    preferences: RelaxPreferenceRecord;
  };
  messages?: ChatMessageRecord[];
  error?: string;
};

type RelaxFeedbackDraft = {
  routineId: string;
  liked: boolean | null;
  feelingAfter: string;
  notes: string;
  triggerContext: string | null;
};

const starterQuestions = [
  "What nutrition habits are best supported by research for PCOS?",
  "What does the research say about insulin resistance and PCOS?",
  "Which lab markers matter most when tracking PCOS over time?",
  "What lifestyle changes are linked to more regular cycles in PCOS?",
];

function classNames(...values: Array<string | false | null | undefined>) {
  return values.filter(Boolean).join(" ");
}

function CitationList({ citations }: { citations: GroundedAnswer["citations"] | InsightCard["citations"] }) {
  if (!citations.length) {
    return <p className="text-sm text-zinc-500">No citations available.</p>;
  }

  return (
    <ul className="space-y-2 text-sm text-zinc-700">
      {citations.map((citation) => (
        <li key={citation.id} className="rounded-2xl border border-zinc-200 bg-white/70 p-3">
          {citation.paperTitle ? (
            <p className="mb-1 text-xs font-medium uppercase tracking-[0.15em] text-zinc-500">
              {citation.paperTitle}
            </p>
          ) : null}
          <p className="font-medium text-zinc-900">
            {citation.section} · page {citation.page}
          </p>
          <p>{citation.text}</p>
        </li>
      ))}
    </ul>
  );
}

function formatObjectKey(key: string) {
  return key
    .split(/[_-]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

function parseJsonString(value: string): unknown {
  const trimmed = value.trim();

  if (!trimmed) {
    return value;
  }

  if (!(trimmed.startsWith("{") || trimmed.startsWith("["))) {
    return value;
  }

  try {
    return JSON.parse(trimmed) as unknown;
  } catch {
    return value;
  }
}

function toDisplayText(value: unknown): string {
  if (value == null) {
    return "";
  }

  if (typeof value === "string") {
    const parsed = parseJsonString(value);
    return parsed === value ? value : toDisplayText(parsed);
  }

  if (typeof value === "number" || typeof value === "boolean") {
    return String(value);
  }

  if (Array.isArray(value)) {
    return value.map((entry) => toDisplayText(entry)).filter(Boolean).join("\n");
  }

  if (typeof value === "object") {
    return Object.entries(value)
      .map(([key, nestedValue]) => {
        const formattedValue = toDisplayText(nestedValue);
        return formattedValue ? `${formatObjectKey(key)}: ${formattedValue}` : formatObjectKey(key);
      })
      .filter(Boolean)
      .join("\n\n");
  }

  return "";
}

function getGroundedAnswer(message: ChatMessageRecord) {
  const grounded = message.metadata?.groundedAnswer;

  if (!grounded || typeof grounded !== "object") {
    return null;
  }

  const raw = grounded as Record<string, unknown>;

  return {
    answer: toDisplayText(raw.answer),
    confidence:
      raw.confidence === "high" || raw.confidence === "medium" || raw.confidence === "low"
        ? raw.confidence
        : "low",
    abstained: Boolean(raw.abstained),
    citations: Array.isArray(raw.citations) ? (raw.citations as GroundedAnswer["citations"]) : [],
    nextStep: raw.nextStep == null ? undefined : toDisplayText(raw.nextStep),
  };
}

function getRelaxSuggestion(message: ChatMessageRecord) {
  const suggestion = message.metadata?.relaxSuggestion;
  return suggestion && typeof suggestion === "object" ? (suggestion as RelaxRoutine) : null;
}

function getChoicePrompt(message: ChatMessageRecord) {
  const choicePrompt = message.metadata?.choicePrompt;
  return choicePrompt && typeof choicePrompt === "object"
    ? (choicePrompt as ChatChoicePrompt)
    : null;
}

function getRoutineLabel(routineId: string) {
  return relaxRoutines.find((routine) => routine.id === routineId)?.title ?? routineId;
}

function sumPhaseSeconds(routine: RelaxRoutine | null | undefined) {
  return routine?.guidedBreathing?.phases.reduce((total, phase) => total + phase.seconds, 0) ?? 0;
}

export function Dashboard({
  initialUser,
  initialChatSession,
  initialMessages,
  initialProfile,
  initialRelaxActivity,
  initialRelaxPreferences,
  sampleQuestion,
  sampleHistory,
  initialAnswer,
  initialMetrics,
  initialCards,
}: DashboardProps) {
  const router = useRouter();
  const [user, setUser] = useState(initialUser);
  const [authMode, setAuthMode] = useState<AuthMode>("login");
  const [displayName, setDisplayName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [authError, setAuthError] = useState<string | null>(null);
  const [isAuthenticating, setIsAuthenticating] = useState(false);

  const [activeTab, setActiveTab] = useState<HomeTab>("chat");
  const [chatSession, setChatSession] = useState(initialChatSession);
  const [messages, setMessages] = useState(initialMessages);
  const [question, setQuestion] = useState(sampleQuestion);
  const [isSendingMessage, setIsSendingMessage] = useState(false);

  const [profile, setProfile] = useState<UserProfileRecord | null>(initialProfile);
  const [medicalHistory, setMedicalHistory] = useState(initialProfile?.medicalHistory ?? sampleHistory);
  const [metrics, setMetrics] = useState(initialProfile?.derivedMetrics ?? initialMetrics);
  const [cards, setCards] = useState(initialProfile?.insightCards ?? initialCards);
  const [isGeneratingInsights, setIsGeneratingInsights] = useState(false);

  const [selectedRelaxRoutineId, setSelectedRelaxRoutineId] = useState(
    initialRelaxPreferences?.likedRoutineIds[0] ?? relaxRoutines[0]?.id ?? "",
  );
  const [relaxActivity, setRelaxActivity] = useState(initialRelaxActivity);
  const [relaxPreferences, setRelaxPreferences] = useState<RelaxPreferenceRecord | null>(
    initialRelaxPreferences,
  );
  const [feedbackDraft, setFeedbackDraft] = useState<RelaxFeedbackDraft | null>(null);
  const [isSavingRelaxFeedback, setIsSavingRelaxFeedback] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [guidedSessionRoutineId, setGuidedSessionRoutineId] = useState<string | null>(null);
  const [guidedPhaseIndex, setGuidedPhaseIndex] = useState(0);
  const [guidedCycle, setGuidedCycle] = useState(1);
  const [guidedSecondsLeft, setGuidedSecondsLeft] = useState(0);
  const [isGuidedSessionRunning, setIsGuidedSessionRunning] = useState(false);

  const selectedRelaxRoutine = useMemo(
    () =>
      relaxRoutines.find((routine) => routine.id === selectedRelaxRoutineId) ?? relaxRoutines[0],
    [selectedRelaxRoutineId],
  );
  const activeGuidedRoutine =
    relaxRoutines.find((routine) => routine.id === guidedSessionRoutineId) ?? null;
  const activeGuidedPhase =
    guidedSessionRoutineId === selectedRelaxRoutine?.id
      ? selectedRelaxRoutine?.guidedBreathing?.phases[guidedPhaseIndex] ?? null
      : null;
  const totalGuidedSeconds =
    selectedRelaxRoutine?.guidedBreathing
      ? selectedRelaxRoutine.guidedBreathing.cycleCount * sumPhaseSeconds(selectedRelaxRoutine)
      : 0;
  const elapsedGuidedSeconds =
    selectedRelaxRoutine?.guidedBreathing && guidedSessionRoutineId === selectedRelaxRoutine.id
      ? Math.min(
          totalGuidedSeconds,
          (guidedCycle - 1) * sumPhaseSeconds(selectedRelaxRoutine) +
            selectedRelaxRoutine.guidedBreathing.phases
              .slice(0, guidedPhaseIndex)
              .reduce((total, phase) => total + phase.seconds, 0) +
            ((activeGuidedPhase?.seconds ?? 0) - guidedSecondsLeft),
        )
      : 0;
  const guidedProgressPercent = totalGuidedSeconds
    ? Math.min(100, Math.round((elapsedGuidedSeconds / totalGuidedSeconds) * 100))
    : 0;

  useEffect(() => {
    if (!isGuidedSessionRunning || !activeGuidedRoutine?.guidedBreathing) {
      return;
    }

    const guidance = activeGuidedRoutine.guidedBreathing;
    const phase = guidance.phases[guidedPhaseIndex];

    if (!phase) {
      return;
    }

    const timeout = window.setTimeout(() => {
      if (guidedSecondsLeft > 1) {
        setGuidedSecondsLeft((current) => current - 1);
        return;
      }

      const isLastPhase = guidedPhaseIndex === guidance.phases.length - 1;

      if (!isLastPhase) {
        const nextPhaseIndex = guidedPhaseIndex + 1;
        setGuidedPhaseIndex(nextPhaseIndex);
        setGuidedSecondsLeft(guidance.phases[nextPhaseIndex].seconds);
        return;
      }

      if (guidedCycle < guidance.cycleCount) {
        setGuidedCycle((current) => current + 1);
        setGuidedPhaseIndex(0);
        setGuidedSecondsLeft(guidance.phases[0].seconds);
        return;
      }

      setIsGuidedSessionRunning(false);
      setStatusMessage(`You completed ${activeGuidedRoutine.title}. Notice how your body feels now.`);
    }, 1000);

    return () => window.clearTimeout(timeout);
  }, [
    activeGuidedPhase?.seconds,
    activeGuidedRoutine,
    guidedCycle,
    guidedPhaseIndex,
    guidedSecondsLeft,
    isGuidedSessionRunning,
  ]);

  const displayMessages = useMemo(
    () =>
      messages.length
        ? messages
        : [
            {
              id: "virtual-checkin",
              chatSessionId: "virtual",
              role: "assistant" as const,
              kind: "checkin" as const,
              content: checkInOpener,
              metadata: {},
              createdAt: new Date().toISOString(),
            },
          ],
    [messages],
  );

  const likedRoutineIds = relaxPreferences?.likedRoutineIds ?? [];
  const lastResearchAnswer = useMemo(
    () =>
      [...messages]
        .reverse()
        .map(getGroundedAnswer)
        .find(Boolean) ?? initialAnswer,
    [messages, initialAnswer],
  );

  async function submitAuth() {
    setIsAuthenticating(true);
    setAuthError(null);

    try {
      const endpoint = authMode === "register" ? "/api/auth/register" : "/api/auth/login";
      const response = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ displayName, email, password }),
      });
      const data = (await response.json()) as AuthResponse;

      if (!response.ok || !data.ok || !data.user) {
        throw new Error(data.error || "Could not sign you in.");
      }

      setUser(data.user);
      router.refresh();
    } catch (error) {
      const message = error instanceof Error ? error.message : "Could not sign you in.";
      setAuthError(message);
    } finally {
      setIsAuthenticating(false);
    }
  }

  async function sendChatMessage(message: string, options?: { clearInput?: boolean }) {
    if (!message.trim()) {
      return;
    }

    setIsSendingMessage(true);
    setStatusMessage(null);

    try {
      const response = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message, chatSessionId: chatSession?.id }),
      });
      const data = (await response.json()) as ChatApiResponse;

      if (!response.ok || !data.ok || !data.messages || !data.chatSession) {
        throw new Error(data.error || "Could not send your message.");
      }

      setChatSession(data.chatSession);
      setMessages(data.messages);
      setProfile(data.profile ?? null);
      setMedicalHistory(data.profile?.medicalHistory ?? medicalHistory);
      setMetrics(data.profile?.derivedMetrics ?? metrics);
      setCards(data.profile?.insightCards ?? cards);
      setRelaxActivity(data.relaxOverview?.recentActivity ?? relaxActivity);
      setRelaxPreferences(data.relaxOverview?.preferences ?? relaxPreferences);
      if (options?.clearInput ?? true) {
        setQuestion("");
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : "Could not send your message.";
      setStatusMessage(message);
    } finally {
      setIsSendingMessage(false);
    }
  }

  async function submitQuestion() {
    await sendChatMessage(question, { clearInput: true });
  }

  async function submitChoiceMessage(message: string) {
    await sendChatMessage(message, { clearInput: false });
  }

  async function submitInsights() {
    setIsGeneratingInsights(true);
    setStatusMessage(null);

    try {
      const response = await fetch("/api/insights", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ medicalHistory }),
      });
      const data = (await response.json()) as InsightsApiResponse & { ok?: boolean };

      if (!response.ok) {
        throw new Error(data.error || "Could not update your insights.");
      }

      setMetrics(data.metrics);
      setCards(data.cards);
      setProfile((current) =>
        current
          ? {
              ...current,
              medicalHistory: data.medicalHistory ?? medicalHistory,
              derivedMetrics: data.metrics,
              insightCards: data.cards,
            }
          : current,
      );
      setMedicalHistory(data.medicalHistory ?? medicalHistory);
      setStatusMessage("Your beta insight summary has been updated.");
    } catch (error) {
      const message = error instanceof Error ? error.message : "Could not update your insights.";
      setStatusMessage(message);
    } finally {
      setIsGeneratingInsights(false);
    }
  }

  async function logout() {
    await fetch("/api/auth/logout", { method: "POST" });
    setUser(null);
    router.refresh();
  }

  async function submitRelaxFeedback() {
    if (!feedbackDraft) {
      return;
    }

    setIsSavingRelaxFeedback(true);
    setStatusMessage(null);

    try {
      const response = await fetch("/api/relax", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          routineId: feedbackDraft.routineId,
          chatSessionId: chatSession?.id ?? null,
          liked: feedbackDraft.liked,
          feelingAfter: feedbackDraft.feelingAfter,
          notes: feedbackDraft.notes,
          triggerContext: feedbackDraft.triggerContext,
        }),
      });
      const data = (await response.json()) as RelaxApiResponse;

      if (!response.ok || !data.ok || !data.overview) {
        throw new Error(data.error || "Could not save your relax feedback.");
      }

      setRelaxActivity(data.overview.recentActivity);
      setRelaxPreferences(data.overview.preferences);
      if (data.messages) {
        setMessages(data.messages);
      }
      setFeedbackDraft(null);
      setStatusMessage("Saved. Your Relax tab now includes this feedback.");
    } catch (error) {
      const message = error instanceof Error ? error.message : "Could not save your relax feedback.";
      setStatusMessage(message);
    } finally {
      setIsSavingRelaxFeedback(false);
    }
  }

  function startGuidedSession(routine: RelaxRoutine) {
    const firstPhase = routine.guidedBreathing?.phases[0];

    if (!firstPhase) {
      return;
    }

    setGuidedSessionRoutineId(routine.id);
    setGuidedPhaseIndex(0);
    setGuidedCycle(1);
    setGuidedSecondsLeft(firstPhase.seconds);
    setIsGuidedSessionRunning(true);
    setStatusMessage(null);
  }

  function resetGuidedSession(routine: RelaxRoutine) {
    const firstPhase = routine.guidedBreathing?.phases[0];

    if (!firstPhase) {
      return;
    }

    setGuidedSessionRoutineId(routine.id);
    setGuidedPhaseIndex(0);
    setGuidedCycle(1);
    setGuidedSecondsLeft(firstPhase.seconds);
    setIsGuidedSessionRunning(false);
  }

  if (!user) {
    return (
      <div className="mx-auto flex w-full max-w-5xl flex-col gap-8 px-6 py-10 lg:px-10">
        <section className="rounded-3xl border border-rose-200 bg-gradient-to-br from-rose-100 via-white to-fuchsia-100 p-8 shadow-sm">
          <div className="max-w-3xl space-y-4">
            <p className="text-sm font-semibold uppercase tracking-[0.2em] text-rose-700">
              PCOS Evidence (Beta)
            </p>
            <h1 className="text-4xl font-semibold tracking-tight text-zinc-950">
              A beta PCOS companion that listens first and answers with research.
            </h1>
            <p className="text-lg text-zinc-700">
              Join as a beta tester to save your check-ins, ask research-backed questions, track
              your health context over time, and build a personalized Relax space.
            </p>
          </div>
        </section>

        <section className="grid gap-6 lg:grid-cols-[1fr_0.9fr]">
          <article className="rounded-3xl border border-zinc-200 bg-white p-6 shadow-sm">
            <p className="text-sm font-semibold uppercase tracking-[0.2em] text-zinc-500">
              Beta tester access
            </p>
            <h2 className="mt-2 text-2xl font-semibold text-zinc-950">
              {authMode === "register" ? "Create your beta account" : "Sign in to continue"}
            </h2>
            <p className="mt-2 text-sm text-zinc-600">
              We save your transcript, derived profile, and Relax preferences so the beta can feel
              more personal each time you come back.
            </p>

            <div className="mt-6 flex gap-3">
              {(["login", "register"] as AuthMode[]).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setAuthMode(mode)}
                  className={classNames(
                    "rounded-full px-4 py-2 text-sm font-medium transition",
                    authMode === mode
                      ? "bg-zinc-950 text-white"
                      : "bg-zinc-100 text-zinc-700 hover:bg-zinc-200",
                  )}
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
                  ? "Create beta account"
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
              What you unlock
            </p>
            <ul className="mt-4 space-y-3 text-sm text-zinc-700">
              <li>Persistent chat history with a compassionate check-in opener.</li>
              <li>Research-grounded answers tied to approved PCOS papers.</li>
              <li>Saved health context that can later power a smarter Insights tab.</li>
              <li>Headspace-style Relax routines plus memory of what helped you before.</li>
            </ul>
          </article>
        </section>
      </div>
    );
  }

  return (
    <div className="mx-auto flex w-full max-w-7xl flex-col gap-8 px-6 py-10 lg:px-10">
      <section className="rounded-3xl border border-rose-200 bg-gradient-to-br from-rose-100 via-white to-fuchsia-100 p-8 shadow-sm">
        <div className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
          <div className="max-w-3xl space-y-4">
            <p className="text-sm font-semibold uppercase tracking-[0.2em] text-rose-700">
              PCOS Evidence (Beta)
            </p>
            <h1 className="text-4xl font-semibold tracking-tight text-zinc-950">
              Research-backed answers, calmer support, and a smarter PCOS companion.
            </h1>
            <p className="text-lg text-zinc-700">
              Start with the chat. Ask a research question, check in emotionally, mention labs, or
              tell the beta what kind of support you need right now.
            </p>
          </div>
          <div className="grid gap-3 text-sm text-zinc-700 sm:grid-cols-3">
            <div className="rounded-2xl border border-white/70 bg-white/80 p-4">
              <p className="font-medium text-zinc-950">Research Q&amp;A first</p>
              <p className="mt-1">Answers stay grounded in approved PCOS papers and citations.</p>
            </div>
            <div className="rounded-2xl border border-white/70 bg-white/80 p-4">
              <p className="font-medium text-zinc-950">Insights companion</p>
              <p className="mt-1">Your health context can build over time instead of starting from scratch.</p>
            </div>
            <div className="rounded-2xl border border-white/70 bg-white/80 p-4">
              <p className="font-medium text-zinc-950">Relax support</p>
              <p className="mt-1">Remember which resets helped when you felt overwhelmed, wired, or low.</p>
            </div>
          </div>
        </div>
        <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-white/60 pt-4">
          <div className="text-sm text-zinc-700">
            Signed in as <span className="font-medium text-zinc-950">{user.displayName}</span>
            {profile?.currentStateOfMind ? (
              <>
                {" "}
                · current state: <span className="font-medium text-zinc-950">{profile.currentStateOfMind}</span>
              </>
            ) : null}
          </div>
          <button
            type="button"
            onClick={logout}
            className="rounded-full bg-white/80 px-4 py-2 text-sm font-medium text-zinc-900 transition hover:bg-white"
          >
            Sign out
          </button>
        </div>
      </section>

      <section className="flex flex-wrap gap-3">
        {([
          { id: "chat", label: "Chat" },
          { id: "insights", label: "Insights" },
          { id: "relax", label: "Relax" },
        ] as Array<{ id: HomeTab; label: string }>).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveTab(tab.id)}
            className={classNames(
              "rounded-full px-5 py-2 text-sm font-medium transition",
              activeTab === tab.id
                ? "bg-zinc-950 text-white"
                : "bg-white text-zinc-700 hover:bg-zinc-200",
            )}
          >
            {tab.label}
          </button>
        ))}
      </section>

      {activeTab === "chat" ? (
        <section className="grid gap-6 lg:grid-cols-[1.2fr_0.8fr]">
          <article className="rounded-3xl border border-zinc-200 bg-white p-6 shadow-sm">
            <div className="mb-4">
              <p className="text-sm font-semibold uppercase tracking-[0.2em] text-zinc-500">
                Research Chat
              </p>
              <h2 className="text-2xl font-semibold text-zinc-950">
                Check in first, then ask what you need
              </h2>
              <p className="mt-2 text-sm text-zinc-600">
                From the research side, this beta knows the approved PCOS paper set. From the human
                side, it should make room for how you are actually feeling first.
              </p>
            </div>

            <div className="mb-4 flex flex-wrap gap-2">
              {starterQuestions.map((starter) => (
                <button
                  key={starter}
                  type="button"
                  onClick={() => setQuestion(starter)}
                  className="rounded-full border border-zinc-200 bg-zinc-50 px-4 py-2 text-left text-sm text-zinc-700 transition hover:bg-zinc-100"
                >
                  {starter}
                </button>
              ))}
            </div>

            <div className="max-h-[34rem] space-y-4 overflow-auto rounded-3xl border border-zinc-200 bg-zinc-50 p-4">
              {displayMessages.map((message) => {
                const grounded = getGroundedAnswer(message);
                const suggestion = getRelaxSuggestion(message);
                const choicePrompt = getChoicePrompt(message);
                const isFeedbackOpen = feedbackDraft?.routineId === suggestion?.id;

                return (
                  <div
                    key={message.id}
                    className={classNames(
                      "max-w-[90%] rounded-3xl px-4 py-3 text-sm shadow-sm",
                      message.role === "user" ? "ml-auto bg-zinc-950 text-white" : "bg-white text-zinc-800",
                    )}
                  >
                    <p className="whitespace-pre-wrap leading-7">{toDisplayText(message.content)}</p>

                    {grounded?.nextStep ? (
                      <p className="mt-3 text-xs text-zinc-500">Next step: {grounded.nextStep}</p>
                    ) : null}

                    {grounded?.citations?.length ? (
                      <div className="mt-4">
                        <CitationList citations={grounded.citations} />
                      </div>
                    ) : null}

                    {choicePrompt ? (
                      <div className="mt-4 rounded-2xl border border-rose-200 bg-rose-50 p-4 text-zinc-800">
                        <p className="text-sm text-zinc-700">
                          I can stay with what you’re feeling and let you choose the next step.
                        </p>
                        <div className="mt-3 flex flex-wrap gap-2">
                          <button
                            type="button"
                            onClick={() => submitChoiceMessage(choicePrompt.breathingMessage)}
                            className="rounded-full bg-sky-600 px-4 py-2 text-xs font-medium text-white transition hover:bg-sky-500"
                          >
                            I want a breathing exercise
                          </button>
                          <button
                            type="button"
                            onClick={() => submitChoiceMessage(choicePrompt.researchMessage)}
                            className="rounded-full bg-zinc-950 px-4 py-2 text-xs font-medium text-white transition hover:bg-zinc-800"
                          >
                            I want a research-grounded answer
                          </button>
                        </div>
                      </div>
                    ) : null}

                    {suggestion ? (
                      <div className="mt-4 rounded-2xl border border-sky-200 bg-sky-50 p-4 text-zinc-800">
                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <div>
                            <p className="font-medium text-zinc-950">{suggestion.title}</p>
                            <p className="text-xs text-zinc-500">
                              {suggestion.category} · {suggestion.duration}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedRelaxRoutineId(suggestion.id);
                              setActiveTab("relax");
                            }}
                            className="rounded-full bg-white px-4 py-2 text-xs font-medium text-sky-900 transition hover:bg-sky-100"
                          >
                            Open in Relax
                          </button>
                        </div>
                        <p className="mt-2 text-sm text-zinc-700">{suggestion.summary}</p>
                        <div className="mt-3 flex flex-wrap gap-2">
                          <button
                            type="button"
                            onClick={() =>
                              setFeedbackDraft({
                                routineId: suggestion.id,
                                liked: true,
                                feelingAfter: "",
                                notes: "",
                                triggerContext: profile?.currentStateOfMind ?? null,
                              })
                            }
                            className="rounded-full bg-sky-600 px-4 py-2 text-xs font-medium text-white transition hover:bg-sky-500"
                          >
                            I tried this
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setFeedbackDraft({
                                routineId: suggestion.id,
                                liked: false,
                                feelingAfter: "",
                                notes: "",
                                triggerContext: profile?.currentStateOfMind ?? null,
                              })
                            }
                            className="rounded-full bg-white px-4 py-2 text-xs font-medium text-zinc-700 transition hover:bg-zinc-100"
                          >
                            Not for me
                          </button>
                        </div>

                        {isFeedbackOpen ? (
                          <div className="mt-4 space-y-3 rounded-2xl border border-white bg-white p-4">
                            <p className="text-sm font-medium text-zinc-950">
                              How did you feel after trying {suggestion.title}?
                            </p>
                            <div className="flex flex-wrap gap-2">
                              <button
                                type="button"
                                onClick={() =>
                                  setFeedbackDraft((current) =>
                                    current ? { ...current, liked: true } : current,
                                  )
                                }
                                className={classNames(
                                  "rounded-full px-4 py-2 text-xs font-medium transition",
                                  feedbackDraft?.liked === true
                                    ? "bg-emerald-600 text-white"
                                    : "bg-zinc-100 text-zinc-700 hover:bg-zinc-200",
                                )}
                              >
                                I liked it
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  setFeedbackDraft((current) =>
                                    current ? { ...current, liked: false } : current,
                                  )
                                }
                                className={classNames(
                                  "rounded-full px-4 py-2 text-xs font-medium transition",
                                  feedbackDraft?.liked === false
                                    ? "bg-zinc-900 text-white"
                                    : "bg-zinc-100 text-zinc-700 hover:bg-zinc-200",
                                )}
                              >
                                Not really
                              </button>
                            </div>
                            <input
                              value={feedbackDraft?.feelingAfter ?? ""}
                              onChange={(event) =>
                                setFeedbackDraft((current) =>
                                  current ? { ...current, feelingAfter: event.target.value } : current,
                                )
                              }
                              placeholder="Example: calmer, less panicky, more grounded..."
                              className="w-full rounded-2xl border border-zinc-300 bg-zinc-50 px-4 py-3 text-sm text-zinc-900 outline-none"
                            />
                            <textarea
                              value={feedbackDraft?.notes ?? ""}
                              onChange={(event) =>
                                setFeedbackDraft((current) =>
                                  current ? { ...current, notes: event.target.value } : current,
                                )
                              }
                              placeholder="Optional note"
                              className="min-h-24 w-full rounded-2xl border border-zinc-300 bg-zinc-50 px-4 py-3 text-sm text-zinc-900 outline-none"
                            />
                            <div className="flex flex-wrap gap-3">
                              <button
                                type="button"
                                onClick={submitRelaxFeedback}
                                disabled={isSavingRelaxFeedback}
                                className="rounded-full bg-zinc-950 px-4 py-2 text-xs font-medium text-white transition hover:bg-zinc-800 disabled:bg-zinc-400"
                              >
                                {isSavingRelaxFeedback ? "Saving..." : "Save feedback"}
                              </button>
                              <button
                                type="button"
                                onClick={() => setFeedbackDraft(null)}
                                className="rounded-full bg-zinc-100 px-4 py-2 text-xs font-medium text-zinc-700 transition hover:bg-zinc-200"
                              >
                                Cancel
                              </button>
                            </div>
                          </div>
                        ) : null}
                      </div>
                    ) : null}
                  </div>
                );
              })}
            </div>

            <textarea
              value={question}
              onChange={(event) => setQuestion(event.target.value)}
              placeholder="How are you feeling right now? You can check in, ask a research question, or share labs, cycle changes, and symptoms."
              className="mt-4 min-h-32 w-full rounded-2xl border border-zinc-300 bg-zinc-50 px-4 py-3 text-sm text-zinc-900 outline-none ring-0"
            />
            <div className="mt-4 flex flex-wrap gap-3">
              <button
                type="button"
                onClick={submitQuestion}
                disabled={isSendingMessage || !question.trim()}
                className="rounded-full bg-zinc-950 px-5 py-3 text-sm font-medium text-white transition hover:bg-zinc-800 disabled:cursor-not-allowed disabled:bg-zinc-400"
              >
                {isSendingMessage ? "Responding..." : "Send message"}
              </button>
              <button
                type="button"
                onClick={() => setActiveTab("insights")}
                className="rounded-full bg-rose-100 px-5 py-3 text-sm font-medium text-rose-900 transition hover:bg-rose-200"
              >
                Open Insights beta
              </button>
              <button
                type="button"
                onClick={() => setActiveTab("relax")}
                className="rounded-full bg-sky-100 px-5 py-3 text-sm font-medium text-sky-900 transition hover:bg-sky-200"
              >
                Open Relax beta
              </button>
            </div>
            {statusMessage ? (
              <p className="mt-4 rounded-2xl border border-zinc-200 bg-zinc-50 p-4 text-sm text-zinc-700">
                {statusMessage}
              </p>
            ) : null}
          </article>

          <aside className="space-y-6">
            <article className="rounded-3xl border border-zinc-200 bg-white p-6 shadow-sm">
              <p className="text-sm font-semibold uppercase tracking-[0.2em] text-zinc-500">
                How this beta works
              </p>
              <ul className="mt-4 space-y-3 text-sm text-zinc-700">
                <li>The first goal is to hear you out, not rush past how you feel.</li>
                <li>Research answers stay tied to approved paper excerpts whenever possible.</li>
                <li>Labs, symptoms, and cycles can accumulate into a saved beta profile.</li>
                <li>Relax suggestions can be remembered and surfaced again when they help.</li>
              </ul>
            </article>

            <article className="rounded-3xl border border-zinc-200 bg-white p-6 shadow-sm">
              <p className="text-sm font-semibold uppercase tracking-[0.2em] text-zinc-500">
                Safety note
              </p>
              <p className="mt-4 text-sm leading-7 text-zinc-700">
                This beta is educational and clinician-supportive. It is not a diagnosis tool,
                and it should not replace urgent or personalized medical care.
              </p>
            </article>

            <article className="rounded-3xl border border-zinc-200 bg-white p-6 shadow-sm">
              <p className="text-sm font-semibold uppercase tracking-[0.2em] text-zinc-500">
                Latest research answer
              </p>
              <p className="mt-4 text-sm leading-7 text-zinc-700">{lastResearchAnswer.answer}</p>
            </article>
          </aside>
        </section>
      ) : null}

      {activeTab === "insights" ? (
        <section className="grid gap-6 lg:grid-cols-[0.95fr_1.05fr]">
          <article className="rounded-3xl border border-zinc-200 bg-white p-6 shadow-sm">
            <div className="mb-4">
              <p className="text-sm font-semibold uppercase tracking-[0.2em] text-zinc-500">
                Insights Beta
              </p>
              <h2 className="text-2xl font-semibold text-zinc-950">
                Turn what you share into educational focus areas
              </h2>
              <p className="mt-2 text-sm text-zinc-600">
                Today you can paste labs, cycle patterns, symptoms, medications, or goals to
                refine your summary. Over time, your chat history can help populate this view.
              </p>
            </div>

            <textarea
              value={medicalHistory}
              onChange={(event) => setMedicalHistory(event.target.value)}
              placeholder="Example: Fasting insulin 18 uIU/mL, triglycerides 190 mg/dL, cycles every 40 to 50 days, trying to improve energy and cycle regularity..."
              className="min-h-56 w-full rounded-2xl border border-zinc-300 bg-zinc-50 px-4 py-3 text-sm text-zinc-900 outline-none ring-0"
            />
            <div className="mt-4 flex flex-wrap gap-3">
              <button
                type="button"
                onClick={submitInsights}
                disabled={isGeneratingInsights || !medicalHistory.trim()}
                className="rounded-full bg-rose-600 px-5 py-3 text-sm font-medium text-white transition hover:bg-rose-500 disabled:cursor-not-allowed disabled:bg-rose-300"
              >
                {isGeneratingInsights ? "Building summary..." : "Update insight summary"}
              </button>
              <button
                type="button"
                onClick={() => setActiveTab("chat")}
                className="rounded-full bg-zinc-100 px-5 py-3 text-sm font-medium text-zinc-800 transition hover:bg-zinc-200"
              >
                Back to chat
              </button>
            </div>

            <p className="mt-4 text-sm text-zinc-500">
              This is an educational beta surface. It should highlight patterns worth discussing
              with a clinician, not make diagnosis-level claims.
            </p>
          </article>

          <article className="rounded-3xl border border-zinc-200 bg-white p-6 shadow-sm">
            <div className="mb-4">
              <p className="text-sm font-semibold uppercase tracking-[0.2em] text-zinc-500">
                Insight Summary
              </p>
              <h2 className="text-2xl font-semibold text-zinc-950">
                What this beta can extract today
              </h2>
            </div>

            {metrics.length ? (
              <div className="rounded-2xl border border-zinc-200 bg-zinc-50 p-4">
                <p className="font-medium text-zinc-950">Detected metrics</p>
                <div className="mt-3 grid gap-3 sm:grid-cols-2">
                  {metrics.map((metric) => (
                    <div key={metric.name} className="rounded-2xl border border-zinc-200 bg-white p-3">
                      <p className="text-sm text-zinc-500">{metric.name}</p>
                      <p className="mt-1 font-medium text-zinc-950">{metric.value}</p>
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <div className="rounded-2xl border border-dashed border-zinc-300 bg-zinc-50 p-6 text-sm text-zinc-600">
                Share a short health summary to preview how the beta can extract metrics and surface
                focus areas.
              </div>
            )}

            <div className="mt-4 space-y-4">
              {cards.length ? (
                cards.map((card) => (
                  <div key={card.id} className="rounded-2xl border border-zinc-200 bg-zinc-50 p-4">
                    <div className="flex items-center justify-between gap-4">
                      <p className="font-medium text-zinc-950">{card.title}</p>
                      <span className="rounded-full bg-white px-3 py-1 text-xs font-medium text-zinc-600">
                        {card.confidence}
                      </span>
                    </div>
                    <p className="mt-3 text-sm text-zinc-700">{card.summary}</p>
                    <p className="mt-2 text-sm text-zinc-600">Why it matters: {card.whyItMatters}</p>
                    <p className="mt-2 text-sm text-zinc-600">
                      Suggested focus: {card.suggestedFocus}
                    </p>
                    <div className="mt-3">
                      <CitationList citations={card.citations} />
                    </div>
                  </div>
                ))
              ) : (
                <div className="rounded-2xl border border-dashed border-zinc-300 bg-zinc-50 p-6 text-sm text-zinc-600">
                  No insight cards yet. Update your summary to see where this beta thinks your next
                  health conversation might focus.
                </div>
              )}
            </div>
          </article>
        </section>
      ) : null}

      {activeTab === "relax" ? (
        <section className="grid gap-6 lg:grid-cols-[0.95fr_1.05fr]">
          <article className="rounded-3xl border border-zinc-200 bg-white p-6 shadow-sm">
            <div className="mb-4">
              <p className="text-sm font-semibold uppercase tracking-[0.2em] text-zinc-500">
                Relax Beta
              </p>
              <h2 className="text-2xl font-semibold text-zinc-950">
                Pick a calming reset for the state you are in right now
              </h2>
              <p className="mt-2 text-sm text-zinc-600">
                This beta starts with curated, Headspace-style routines. Over time it can remember
                what helped you during overwhelm, stress, self-criticism, or emotional fatigue.
              </p>
            </div>

            <div className="space-y-3">
              {relaxRoutines.map((routine) => (
                <button
                  key={routine.id}
                  type="button"
                  onClick={() => setSelectedRelaxRoutineId(routine.id)}
                  className={classNames(
                    "w-full rounded-2xl border p-4 text-left transition",
                    selectedRelaxRoutine?.id === routine.id
                      ? "border-sky-300 bg-sky-50"
                      : "border-zinc-200 bg-zinc-50 hover:bg-zinc-100",
                  )}
                >
                  <div className="flex items-center justify-between gap-4">
                    <p className="font-medium text-zinc-950">{routine.title}</p>
                    <span className="rounded-full bg-white px-3 py-1 text-xs font-medium text-zinc-600">
                      {routine.duration}
                    </span>
                  </div>
                  <p className="mt-2 text-sm text-zinc-700">{routine.bestFor}</p>
                  <p className="mt-1 text-xs uppercase tracking-[0.15em] text-zinc-500">
                    {routine.category}
                  </p>
                </button>
              ))}
            </div>
          </article>

          <div className="space-y-6">
            <article className="rounded-3xl border border-zinc-200 bg-white p-6 shadow-sm">
              <div className="mb-4">
                <p className="text-sm font-semibold uppercase tracking-[0.2em] text-zinc-500">
                  Current routine
                </p>
                <h2 className="text-2xl font-semibold text-zinc-950">
                  {selectedRelaxRoutine?.title ?? "Choose a routine"}
                </h2>
              </div>

              {selectedRelaxRoutine ? (
                <>
                  <div className="rounded-2xl border border-zinc-200 bg-zinc-50 p-4">
                    <p className="text-sm text-zinc-500">Best for</p>
                    <p className="mt-1 font-medium text-zinc-950">{selectedRelaxRoutine.bestFor}</p>
                    <p className="mt-3 text-sm text-zinc-700">{selectedRelaxRoutine.summary}</p>
                  </div>

                  {selectedRelaxRoutine.guidedBreathing ? (
                    <div className="mt-4 rounded-3xl border border-sky-200 bg-sky-50 p-5">
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div>
                          <p className="text-sm font-semibold uppercase tracking-[0.2em] text-sky-700">
                            Guided session
                          </p>
                          <p className="mt-1 text-sm text-zinc-700">
                            {selectedRelaxRoutine.guidedBreathing.intro}
                          </p>
                        </div>
                        <span className="rounded-full bg-white px-3 py-1 text-xs font-medium text-zinc-600">
                          cycle {guidedSessionRoutineId === selectedRelaxRoutine.id ? guidedCycle : 1} of{" "}
                          {selectedRelaxRoutine.guidedBreathing.cycleCount}
                        </span>
                      </div>

                      <div className="mt-5 flex flex-col items-center gap-4">
                        <div
                          className={classNames(
                            "flex h-40 w-40 items-center justify-center rounded-full bg-white text-center shadow-sm transition-all duration-700",
                            activeGuidedPhase?.label.toLowerCase().includes("inhale")
                              ? "scale-110 ring-8 ring-sky-100"
                              : "scale-95 ring-8 ring-sky-200",
                          )}
                        >
                          <div>
                            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-zinc-500">
                              {guidedSessionRoutineId === selectedRelaxRoutine.id
                                ? activeGuidedPhase?.label ?? "Ready"
                                : "Ready"}
                            </p>
                            <p className="mt-2 text-4xl font-semibold text-zinc-950">
                              {guidedSessionRoutineId === selectedRelaxRoutine.id
                                ? guidedSecondsLeft || activeGuidedPhase?.seconds || 0
                                : selectedRelaxRoutine.guidedBreathing.phases[0]?.seconds}
                            </p>
                          </div>
                        </div>

                        <div className="text-center">
                          <p className="text-base font-medium text-zinc-950">
                            {guidedSessionRoutineId === selectedRelaxRoutine.id
                              ? activeGuidedPhase?.instruction ??
                                "Press start when you are ready."
                              : "Press start and follow the inhale and exhale prompts."}
                          </p>
                          <p className="mt-1 text-sm text-zinc-600">
                            {guidedSessionRoutineId === selectedRelaxRoutine.id
                              ? `${guidedProgressPercent}% complete`
                              : `${selectedRelaxRoutine.duration} guided breathing`}
                          </p>
                        </div>
                      </div>

                      <div className="mt-4 h-2 overflow-hidden rounded-full bg-white">
                        <div
                          className="h-full rounded-full bg-sky-500 transition-all duration-700"
                          style={{
                            width: `${
                              guidedSessionRoutineId === selectedRelaxRoutine.id
                                ? Math.max(guidedProgressPercent, 4)
                                : 4
                            }%`,
                          }}
                        />
                      </div>

                      <div className="mt-4 flex flex-wrap gap-3">
                        {guidedSessionRoutineId === selectedRelaxRoutine.id ? (
                          <>
                            <button
                              type="button"
                              onClick={() => setIsGuidedSessionRunning((current) => !current)}
                              className="rounded-full bg-sky-600 px-5 py-3 text-sm font-medium text-white transition hover:bg-sky-500"
                            >
                              {isGuidedSessionRunning ? "Pause session" : "Resume session"}
                            </button>
                            <button
                              type="button"
                              onClick={() => resetGuidedSession(selectedRelaxRoutine)}
                              className="rounded-full bg-white px-5 py-3 text-sm font-medium text-zinc-800 transition hover:bg-sky-100"
                            >
                              Restart session
                            </button>
                          </>
                        ) : (
                          <button
                            type="button"
                            onClick={() => startGuidedSession(selectedRelaxRoutine)}
                            className="rounded-full bg-sky-600 px-5 py-3 text-sm font-medium text-white transition hover:bg-sky-500"
                          >
                            Start guided breathing
                          </button>
                        )}
                      </div>
                    </div>
                  ) : null}

                  <ol className="mt-4 space-y-3">
                    {selectedRelaxRoutine.steps.map((step, index) => (
                      <li
                        key={step}
                        className="rounded-2xl border border-zinc-200 bg-zinc-50 p-4 text-sm text-zinc-700"
                      >
                        <span className="mr-2 font-medium text-zinc-950">{index + 1}.</span>
                        {step}
                      </li>
                    ))}
                  </ol>

                  <div className="mt-4 flex flex-wrap gap-3">
                    <button
                      type="button"
                      onClick={() =>
                        setFeedbackDraft({
                          routineId: selectedRelaxRoutine.id,
                          liked: true,
                          feelingAfter: "",
                          notes: "",
                          triggerContext: profile?.currentStateOfMind ?? null,
                        })
                      }
                      className="rounded-full bg-sky-600 px-5 py-3 text-sm font-medium text-white transition hover:bg-sky-500"
                    >
                      I used this
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveTab("chat")}
                      className="rounded-full bg-zinc-950 px-5 py-3 text-sm font-medium text-white transition hover:bg-zinc-800"
                    >
                      Back to chat
                    </button>
                  </div>

                  {feedbackDraft?.routineId === selectedRelaxRoutine.id ? (
                    <div className="mt-4 space-y-3 rounded-2xl border border-zinc-200 bg-zinc-50 p-4">
                      <p className="text-sm font-medium text-zinc-950">
                        Tell the beta how this routine felt for you.
                      </p>
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            setFeedbackDraft((current) =>
                              current ? { ...current, liked: true } : current,
                            )
                          }
                          className={classNames(
                            "rounded-full px-4 py-2 text-xs font-medium transition",
                            feedbackDraft.liked === true
                              ? "bg-emerald-600 text-white"
                              : "bg-white text-zinc-700 hover:bg-zinc-100",
                          )}
                        >
                          I liked it
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setFeedbackDraft((current) =>
                              current ? { ...current, liked: false } : current,
                            )
                          }
                          className={classNames(
                            "rounded-full px-4 py-2 text-xs font-medium transition",
                            feedbackDraft.liked === false
                              ? "bg-zinc-900 text-white"
                              : "bg-white text-zinc-700 hover:bg-zinc-100",
                          )}
                        >
                          Not for me
                        </button>
                      </div>
                      <input
                        value={feedbackDraft.feelingAfter}
                        onChange={(event) =>
                          setFeedbackDraft((current) =>
                            current ? { ...current, feelingAfter: event.target.value } : current,
                          )
                        }
                        placeholder="How do you feel now?"
                        className="w-full rounded-2xl border border-zinc-300 bg-white px-4 py-3 text-sm text-zinc-900 outline-none"
                      />
                      <textarea
                        value={feedbackDraft.notes}
                        onChange={(event) =>
                          setFeedbackDraft((current) =>
                            current ? { ...current, notes: event.target.value } : current,
                          )
                        }
                        placeholder="Optional note"
                        className="min-h-24 w-full rounded-2xl border border-zinc-300 bg-white px-4 py-3 text-sm text-zinc-900 outline-none"
                      />
                      <div className="flex flex-wrap gap-3">
                        <button
                          type="button"
                          onClick={submitRelaxFeedback}
                          disabled={isSavingRelaxFeedback}
                          className="rounded-full bg-zinc-950 px-4 py-2 text-xs font-medium text-white transition hover:bg-zinc-800 disabled:bg-zinc-400"
                        >
                          {isSavingRelaxFeedback ? "Saving..." : "Save feedback"}
                        </button>
                        <button
                          type="button"
                          onClick={() => setFeedbackDraft(null)}
                          className="rounded-full bg-white px-4 py-2 text-xs font-medium text-zinc-700 transition hover:bg-zinc-100"
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  ) : null}
                </>
              ) : null}
            </article>

            <article className="rounded-3xl border border-zinc-200 bg-white p-6 shadow-sm">
              <p className="text-sm font-semibold uppercase tracking-[0.2em] text-zinc-500">
                Your recent resets
              </p>
              {relaxActivity.length ? (
                <div className="mt-4 space-y-3">
                  {relaxActivity.map((activity) => (
                    <div key={activity.id} className="rounded-2xl border border-zinc-200 bg-zinc-50 p-4">
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <p className="font-medium text-zinc-950">{activity.routineTitle}</p>
                        <span className="rounded-full bg-white px-3 py-1 text-xs font-medium text-zinc-600">
                          {activity.liked === true ? "liked" : activity.liked === false ? "not for me" : "saved"}
                        </span>
                      </div>
                      {activity.triggerContext ? (
                        <p className="mt-2 text-sm text-zinc-600">Used during: {activity.triggerContext}</p>
                      ) : null}
                      {activity.feelingAfter ? (
                        <p className="mt-1 text-sm text-zinc-700">Afterward: {activity.feelingAfter}</p>
                      ) : null}
                    </div>
                  ))}
                </div>
              ) : (
                <p className="mt-4 text-sm text-zinc-600">
                  As you try routines from chat or from this tab, this area will remember what
                  helped you in different moments.
                </p>
              )}
            </article>

            <article className="rounded-3xl border border-zinc-200 bg-white p-6 shadow-sm">
              <p className="text-sm font-semibold uppercase tracking-[0.2em] text-zinc-500">
                What you seem to like
              </p>
              {likedRoutineIds.length ? (
                <div className="mt-4 flex flex-wrap gap-2">
                  {likedRoutineIds.map((routineId) => (
                    <span
                      key={routineId}
                      className="rounded-full bg-emerald-100 px-3 py-2 text-sm font-medium text-emerald-800"
                    >
                      {getRoutineLabel(routineId)}
                    </span>
                  ))}
                </div>
              ) : (
                <p className="mt-4 text-sm text-zinc-600">
                  Once you tell the beta which routines helped, it will surface your favorites
                  here.
                </p>
              )}
            </article>
          </div>
        </section>
      ) : null}
    </div>
  );
}
