import { demoPapers, managedStack, pilotStages, type CorpusPaper } from "@folia/shared";

export type ProviderEnv = {
  name: string;
  envKey: string;
  requiredFor: string;
};

export const providerEnv: ProviderEnv[] = [
  {
    name: "LlamaParse",
    envKey: "LLAMA_PARSE_API_KEY",
    requiredFor: "managed PDF parsing",
  },
  {
    name: "LlamaIndex",
    envKey: "LLAMA_INDEX_API_KEY",
    requiredFor: "hosted citation-aware retrieval",
  },
  {
    name: "OpenAI-compatible model",
    envKey: "OPENAI_API_KEY",
    requiredFor: "LLM answer synthesis and extraction",
  },
  {
    name: "Database",
    envKey: "DATABASE_URL",
    requiredFor: "persistent app and corpus storage",
  },
];

export function getStackDecision() {
  return {
    recommended: managedStack.find((entry) => entry.status === "recommended"),
    fallbacks: managedStack.filter((entry) => entry.status === "fallback"),
    providerEnv,
  };
}

export function getPilotWorkflow() {
  return {
    totalStartingPapers: 20,
    parser: "LlamaParse",
    reviewPolicy: "Every paper must be approved by a human reviewer before retrieval is enabled.",
    stages: pilotStages,
  };
}

export function listPilotPapers(): CorpusPaper[] {
  return demoPapers;
}
