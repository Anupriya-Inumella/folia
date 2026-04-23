import {
  demoInsightsInput,
  demoPapers,
  type CitationChunk,
  type InsightCard,
  type PatientMetric,
} from "@folia/shared";

const METRIC_PATTERNS = [
  { name: "Fasting insulin", regex: /fasting insulin\s*([0-9.]+\s*[a-zA-Z/]+)/i },
  { name: "Triglycerides", regex: /triglycerides?\s*([0-9.]+\s*[a-zA-Z/]+)/i },
  { name: "HDL", regex: /hdl\s*([0-9.]+\s*[a-zA-Z/]+)/i },
  { name: "Cycle interval", regex: /cycles?\s*every\s*([0-9]+\s*(?:to|-)\s*[0-9]+\s*days)/i },
];

function pickCitations(topic: string): CitationChunk[] {
  return demoPapers
    .flatMap((paper) => paper.evidence)
    .filter((chunk) => chunk.topics.some((chunkTopic) => chunkTopic.includes(topic)))
    .slice(0, 2);
}

export function extractMetrics(rawHistory: string): PatientMetric[] {
  return METRIC_PATTERNS.map(({ name, regex }) => {
    const match = rawHistory.match(regex);
    return {
      name,
      value: match?.[1] ?? "Not found",
      status: match ? "watch" : "unknown",
    } satisfies PatientMetric;
  });
}

export function generateInsightCards(rawHistory: string): InsightCard[] {
  const metrics = extractMetrics(rawHistory);
  const cards: InsightCard[] = [];

  const insulin = metrics.find((metric) => metric.name === "Fasting insulin");
  if (insulin && insulin.value !== "Not found") {
    cards.push({
      id: "insulin-sensitivity",
      title: "Support insulin sensitivity",
      summary:
        "The uploaded history mentions fasting insulin, so the first insight should focus on insulin-sensitivity behaviors with evidence support.",
      whyItMatters:
        "Insulin resistance is a common PCOS driver and can influence energy, weight-related goals, and cycle patterns.",
      suggestedFocus:
        "Use clinician-reviewed guidance on exercise consistency and nutrition quality as a discussion starting point.",
      confidence: "medium",
      citations: pickCitations("insulin"),
    });
  }

  const lipids = metrics.filter((metric) =>
    ["Triglycerides", "HDL"].includes(metric.name),
  );
  if (lipids.some((metric) => metric.value !== "Not found")) {
    cards.push({
      id: "cardiometabolic-risk",
      title: "Review cardiometabolic markers",
      summary:
        "The uploaded history includes lipid markers, so the app should surface a cardiometabolic-risk review card instead of making diagnosis-level claims.",
      whyItMatters:
        "The pilot literature links triglycerides and HDL patterns with cardiometabolic risk in PCOS.",
      suggestedFocus:
        "Encourage follow-up on activity, nutrition quality, and clinician review of lipid trends over time.",
      confidence: "medium",
      citations: pickCitations("lipids").concat(pickCitations("triglycerides")).slice(0, 2),
    });
  }

  const cycle = metrics.find((metric) => metric.name === "Cycle interval");
  if (cycle && cycle.value !== "Not found") {
    cards.push({
      id: "cycle-regularity",
      title: "Track cycle regularity over time",
      summary:
        "Long cycle intervals were detected, so the app can connect menstrual tracking with evidence around sustained metabolic improvement.",
      whyItMatters:
        "Cycle changes can reflect underlying hormonal and metabolic shifts, but the literature is not uniform across all patients.",
      suggestedFocus:
        "Prompt users to log cycle trends and discuss persistent irregularity with a clinician rather than offering free-form treatment advice.",
      confidence: "medium",
      citations: pickCitations("menstrual cycles"),
    });
  }

  if (cards.length === 0) {
    cards.push({
      id: "needs-structured-data",
      title: "Need more structured data",
      summary:
        "The upload did not contain enough structured metrics for a reliable evidence match.",
      whyItMatters:
        "The insights layer should abstain when it cannot ground observations in both user data and literature.",
      suggestedFocus:
        "Ask for labs, cycle history, goals, medications, and symptom summaries in a structured template.",
      confidence: "low",
      citations: [],
    });
  }

  return cards;
}

export function getDemoInsights() {
  return {
    sampleInput: demoInsightsInput,
    metrics: extractMetrics(demoInsightsInput),
    cards: generateInsightCards(demoInsightsInput),
  };
}
