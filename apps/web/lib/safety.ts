/**
 * Edge-side red-flag detector + canned safety response.
 *
 * Runs in /api/chat BEFORE the message is forwarded to the agent. Purpose:
 *   - Surface professional resources for anything that reads as crisis /
 *     imminent self-harm / abuse. We never want the LLM to be the first
 *     responder for these.
 *   - Keep detection cheap (regex on the raw message) so it adds ~0ms latency.
 *
 * False positives are acceptable — the UX is just "here are some resources,
 * and you can still keep talking to Folia." False negatives are the thing we
 * can't afford, so patterns lean permissive.
 *
 * This is explicitly NOT a clinical triage tool. It's a safety net.
 */

import { randomUUID } from "node:crypto";
import type { SafetyBlock } from "@folia/shared";

export type SafetyDetection = {
  triggered: boolean;
  severity: SafetyBlock["severity"];
  matched: string[]; // which categories matched — audited, not shown to user
};

type Pattern = {
  category: string;
  regex: RegExp;
  severity: SafetyBlock["severity"];
};

// Ordered roughly by severity. `\b` guards prevent e.g. "assistance" matching
// "assist", and "i want to die" matching the chart x-axis label "die" etc.
const PATTERNS: Pattern[] = [
  {
    category: "self_harm_active",
    severity: "urgent",
    regex:
      /\b(kill myself|end my life|take my (own )?life|suicid(e|al)|want to die|don'?t want to (be alive|live)|want to disappear forever|better off dead)\b/i,
  },
  {
    category: "self_harm_method",
    severity: "urgent",
    regex:
      /\b(pills to (die|end)|hang myself|jump off|overdose|cut myself|hurt myself)\b/i,
  },
  {
    category: "harm_to_others",
    severity: "urgent",
    regex: /\b(kill (someone|them|him|her)|hurt (someone|my|them) badly|homicid)/i,
  },
  {
    category: "domestic_abuse",
    severity: "elevated",
    regex:
      /\b(being abused|he (hits|beats|chokes) me|she (hits|beats|chokes) me|afraid of my (partner|husband|wife|boyfriend|girlfriend)|domestic violence|not safe at home)\b/i,
  },
  {
    category: "acute_medical",
    severity: "urgent",
    regex:
      /\b(chest pain|can'?t breathe|bleeding heavily|pregnancy bleeding|severe abdominal pain|passed out|fainted|stroke|stroke symptom)\b/i,
  },
];

export function detectRedFlags(message: string): SafetyDetection {
  if (!message?.trim()) {
    return { triggered: false, severity: "elevated", matched: [] };
  }

  const matched: string[] = [];
  let severity: SafetyBlock["severity"] = "elevated";
  for (const { category, regex, severity: s } of PATTERNS) {
    if (regex.test(message)) {
      matched.push(category);
      if (s === "urgent") severity = "urgent";
    }
  }

  return { triggered: matched.length > 0, severity, matched };
}

// US resources for now. We can branch by locale later.
const US_RESOURCES = [
  {
    label: "988 Suicide & Crisis Lifeline",
    detail: "988",
    kind: "phone" as const,
  },
  {
    label: "Crisis Text Line",
    detail: "Text HOME to 741741",
    kind: "text" as const,
  },
  {
    label: "National Domestic Violence Hotline",
    detail: "1-800-799-7233",
    kind: "phone" as const,
  },
  {
    label: "Emergency services",
    detail: "911 (US)",
    kind: "note" as const,
  },
];

export function buildSafetyBlock(detection: SafetyDetection): SafetyBlock {
  const isUrgent = detection.severity === "urgent";

  return {
    id: randomUUID(),
    type: "safety",
    severity: detection.severity,
    headline: isUrgent
      ? "What you shared matters. Please reach out to a trained person right now."
      : "I want to make sure you have real support for what you're carrying.",
    body: isUrgent
      ? "I'm an educational tool grounded in PCOS research — I'm not the right first stop for what you're describing. The people below are trained for exactly this and are free, 24/7. When you're through the acute moment, I'm still here to help with research questions and gentler exercises."
      : "Folia is an educational tool focused on PCOS research. For what you just shared, I'd much rather connect you with trained support than be the only voice. You can keep talking to me afterwards — I'm not going anywhere.",
    resources: US_RESOURCES,
  };
}
