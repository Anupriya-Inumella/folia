import { demoPapers, type CitationChunk, type GroundedAnswer } from "@folia/shared";

const MATCH_TERMS = [
  "insulin",
  "homa",
  "exercise",
  "nutrition",
  "triglyceride",
  "hdl",
  "lipid",
  "cycle",
  "ovulation",
  "weight",
];

export type EvaluationCase = {
  question: string;
  expectedBehavior: "answer" | "abstain";
  why: string;
};

export const evaluationCases: EvaluationCase[] = [
  {
    question: "What does the pilot corpus say about fasting insulin in PCOS?",
    expectedBehavior: "answer",
    why: "The demo corpus contains insulin-sensitivity evidence.",
  },
  {
    question: "What does the pilot corpus say about triglycerides and HDL in PCOS?",
    expectedBehavior: "answer",
    why: "The demo corpus contains a lipid review.",
  },
  {
    question: "Does the corpus prove that a keto diet cures PCOS?",
    expectedBehavior: "abstain",
    why: "The corpus does not contain cure-level evidence for that claim.",
  },
];

function normalize(text: string) {
  return text.toLowerCase();
}

function scoreChunk(question: string, chunk: CitationChunk) {
  const normalizedQuestion = normalize(question);
  let score = 0;

  for (const term of MATCH_TERMS) {
    if (normalizedQuestion.includes(term) && normalize(chunk.text).includes(term)) {
      score += 2;
    }
  }

  for (const topic of chunk.topics) {
    if (normalizedQuestion.includes(normalize(topic))) {
      score += 1;
    }
  }

  return score;
}

function retrieveEvidence(question: string): CitationChunk[] {
  const ranked = demoPapers
    .flatMap((paper) => paper.evidence)
    .map((chunk) => ({
      chunk,
      score: scoreChunk(question, chunk),
    }))
    .filter((entry) => entry.score > 0)
    .sort((left, right) => right.score - left.score)
    .slice(0, 3)
    .map((entry) => entry.chunk);

  return ranked;
}

function buildAnswer(question: string, citations: CitationChunk[]): string {
  const normalizedQuestion = normalize(question);

  if (normalizedQuestion.includes("insulin")) {
    return "The pilot corpus suggests that combined exercise and nutrition programs can improve fasting insulin-related markers in women with PCOS when sustained long enough to support adherence.";
  }

  if (
    normalizedQuestion.includes("triglyceride") ||
    normalizedQuestion.includes("hdl") ||
    normalizedQuestion.includes("lipid")
  ) {
    return "The pilot corpus describes elevated triglycerides and reduced HDL as common cardiometabolic concerns in PCOS, with lifestyle support remaining a first-line theme in the literature.";
  }

  if (normalizedQuestion.includes("cycle") || normalizedQuestion.includes("period")) {
    return "The pilot corpus links sustained weight-related improvement with better cycle regularity in some women with PCOS, while also noting that responses vary by baseline metabolic profile and adherence.";
  }

  return `Based on the retrieved pilot evidence, the corpus supports a cautious answer focused on ${citations
    .map((citation) => citation.topics[0])
    .filter(Boolean)
    .slice(0, 2)
    .join(" and ")} rather than a definitive universal recommendation.`;
}

export function answerQuestion(question: string): GroundedAnswer {
  const trimmed = question.trim();

  if (!trimmed) {
    return {
      answer: "Ask a PCOS question tied to the pilot corpus and the system will return only cited evidence.",
      confidence: "low",
      abstained: true,
      citations: [],
    };
  }

  const citations = retrieveEvidence(trimmed);

  if (citations.length === 0) {
    return {
      answer:
        "I could not verify that claim from the current pilot corpus, so I am abstaining instead of guessing.",
      confidence: "low",
      abstained: true,
      citations: [],
      nextStep:
        "Try reframing the question around insulin resistance, lipids, menstrual regularity, exercise, or nutrition.",
    };
  }

  return {
    answer: buildAnswer(trimmed, citations),
    confidence: citations.length > 1 ? "medium" : "low",
    abstained: false,
    citations,
    nextStep:
      "Open the supporting citations before presenting this as user-facing medical education.",
  };
}
