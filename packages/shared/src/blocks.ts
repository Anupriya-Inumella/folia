/**
 * Typed agent response blocks.
 *
 * Mirror of `services/agent/app/agent/blocks.py` (Pydantic = source of truth).
 * When you add a block here, add it in the Python module too, and add a
 * renderer in `apps/web/components/blocks/` (Chunk 5).
 */

export type BlockTone = "neutral" | "warm" | "cautious" | "celebratory";

export type TextBlock = {
  id: string;
  type: "text";
  body: string;
  tone: BlockTone;
};

export type BlockCitation = {
  paper_id: string;
  paper_title: string | null;
  doi: string | null;
  section: string | null;
  page: number | null;
  excerpt: string;
};

export type CitationsBlock = {
  id: string;
  type: "citations";
  citations: BlockCitation[];
};

export type TableColumn = {
  key: string;
  label: string;
  align: "left" | "center" | "right";
};

export type TableRow = Record<string, string | number | null>;

export type TableBlock = {
  id: string;
  type: "table";
  title: string | null;
  columns: TableColumn[];
  rows: TableRow[];
  footnote: string | null;
};

export type ChartSeriesPoint = { x: string; y: number };

export type ChartSeries = {
  name: string;
  data: ChartSeriesPoint[];
};

export type ChartBlock = {
  id: string;
  type: "chart";
  kind: "line" | "bar" | "scatter";
  title: string | null;
  x_label: string | null;
  y_label: string | null;
  series: ChartSeries[];
};

export type BreathPhase = {
  label: string;
  seconds: number;
  instruction: string;
};

export type BreathworkBlock = {
  id: string;
  type: "breathwork";
  routine_id: string;
  title: string;
  duration: string;
  best_for: string;
  intro: string;
  cycle_count: number;
  phases: BreathPhase[];
};

export type MeditationBlock = {
  id: string;
  type: "meditation";
  title: string;
  duration: string;
  theme: string;
  script: string[];
};

export type SafetyResource = {
  label: string;
  detail: string;
  kind: "phone" | "text" | "url" | "note";
};

export type SafetyBlock = {
  id: string;
  type: "safety";
  severity: "urgent" | "elevated";
  headline: string;
  body: string;
  resources: SafetyResource[];
};

export type Block =
  | TextBlock
  | CitationsBlock
  | TableBlock
  | ChartBlock
  | BreathworkBlock
  | MeditationBlock
  | SafetyBlock;

export type BlockType = Block["type"];

export type AgentConfidence = "low" | "medium" | "high";

export type AgentResponse = {
  blocks: Block[];
  abstained: boolean;
  confidence: AgentConfidence;
  next_step: string | null;
};

export type ChatStreamEvent =
  | { event: "block"; data: Block }
  | { event: "done"; data: AgentResponse };
