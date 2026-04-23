import type { CitationChunk, GroundedAnswer } from "@folia/shared";
import { createEmbeddings, generateGroundedAnswer } from "./openai";
import { retrieveApprovedChunks } from "./papers";

type RetrievedChunk = Awaited<ReturnType<typeof retrieveApprovedChunks>>[number];

function toCitation(chunk: RetrievedChunk): CitationChunk {
  return {
    id: chunk.id,
    paperId: chunk.paperId,
    paperTitle: chunk.title ?? undefined,
    doi: chunk.doi ?? undefined,
    section: chunk.section ?? "Body",
    page: chunk.pageNumber ?? 1,
    text: chunk.content,
    topics: [],
  };
}

function buildContext(chunks: RetrievedChunk[]) {
  return chunks
    .map(
      (chunk, index) =>
        `[Source ${index + 1}]\nTitle: ${chunk.title ?? "Unknown title"}\nDOI: ${chunk.doi ?? "Unknown DOI"}\nSection: ${chunk.section ?? "Body"}\nPage: ${chunk.pageNumber ?? "Unknown"}\nExcerpt: ${chunk.content}`,
    )
    .join("\n\n");
}

export async function answerQuestionFromCorpus(question: string): Promise<GroundedAnswer> {
  const trimmed = question.trim();

  if (!trimmed) {
    return {
      answer: "Ask a question about PCOS research and the system will search the approved paper corpus.",
      confidence: "low",
      abstained: true,
      citations: [],
    };
  }

  const [questionEmbedding] = await createEmbeddings([trimmed]);
  const retrieved = await retrieveApprovedChunks(questionEmbedding, 6);

  if (!retrieved.length || retrieved[0].distance > 0.8) {
    return {
      answer:
        "I could not verify this from the approved research corpus, so I am abstaining instead of guessing.",
      confidence: "low",
      abstained: true,
      citations: [],
      nextStep:
        "Approve and ingest more papers, or ask a question closer to the currently indexed paper set.",
    };
  }

  const citations = retrieved.slice(0, 3).map(toCitation);

  const generated = await generateGroundedAnswer(buildContext(retrieved), trimmed);

  return {
    answer: generated.answer,
    confidence: generated.confidence,
    abstained: generated.abstained,
    citations,
    nextStep: generated.nextStep,
  };
}
