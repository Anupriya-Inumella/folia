export * from "./blocks";

// ---------------------------------------------------------------------------
// Paper ingestion (admin) — these types back the admin upload/approve flow.
// ---------------------------------------------------------------------------

export type ParseStatus = "pending" | "processing" | "parsed" | "failed";

export type ReviewStatus = "pending" | "approved" | "rejected";

export type PaperRecord = {
  id: string;
  sourceFilename: string;
  storagePath: string;
  artifactPath: string | null;
  title: string | null;
  authors: string | null;
  journal: string | null;
  year: number | null;
  doi: string | null;
  studyType: string | null;
  parseStatus: ParseStatus;
  reviewStatus: ReviewStatus;
  parserName: string | null;
  parserJobId: string | null;
  rawText: string | null;
  previewText: string | null;
  chunkCount?: number;
  createdAt: string;
  updatedAt: string;
};

export type PaperChunkRecord = {
  id: string;
  paperId: string;
  chunkIndex: number;
  section: string | null;
  pageNumber: number | null;
  content: string;
  tokenCount: number | null;
  metadata: Record<string, unknown>;
  createdAt?: string;
};

// ---------------------------------------------------------------------------
// Beta user + chat primitives (shared between the Next.js app and the agent
// service, which both read/write the same Postgres tables).
// ---------------------------------------------------------------------------

export type RetentionMode = "full" | "summary" | "recent";

export type BetaUser = {
  id: string;
  displayName: string;
  email: string;
  retentionMode: RetentionMode;
  createdAt: string;
};

export type ChatMessageRole = "user" | "assistant";

export type ChatMessageKind =
  | "checkin"
  | "question"
  | "research-answer"
  | "support"
  | "relax-suggestion"
  | "relax-feedback"
  // Emitted by the agent. The full blocks[] + abstained + confidence live in
  // `metadata`; `content` is a plain-text summary for anywhere that only
  // reads `content`.
  | "agent-response";

export type ChatMessageRecord = {
  id: string;
  chatSessionId: string;
  role: ChatMessageRole;
  kind: ChatMessageKind;
  content: string;
  metadata: Record<string, unknown>;
  createdAt: string;
};

export type ChatSessionRecord = {
  id: string;
  userId: string;
  title: string | null;
  createdAt: string;
  updatedAt: string;
};

export const checkInOpener =
  "How are you feeling right now? Do you want to check in? I have knowledge from expert-approved PCOS research, but hearing you out is most important.";
