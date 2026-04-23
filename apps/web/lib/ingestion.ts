import type { PaperRecord } from "@folia/shared";
import { buildPaperChunks } from "./chunking";
import { createEmbeddings } from "./openai";
import { extractPaperMetadata } from "./paper-metadata";
import { upsertPaper, recordIngestionRun, replacePaperChunks } from "./papers";
import { getPilotPdfFile } from "./pilot-pdfs";
import { startPilotPdfParse, waitForPilotPdfParse } from "./llamaparse";

type IngestionResult = {
  paper: PaperRecord;
  chunkCount: number;
};

export async function ingestPilotPdf(filename: string): Promise<IngestionResult> {
  const file = await getPilotPdfFile(filename);

  if (!file) {
    throw new Error(`Pilot PDF not found: ${filename}`);
  }

  let paper = await upsertPaper({
    sourceFilename: file.name,
    storagePath: file.relativePath,
    parseStatus: "processing",
    reviewStatus: "pending",
  });

  await recordIngestionRun(paper.id, "parse", "started", "Submitting PDF to LlamaParse.");

  const parseJob = await startPilotPdfParse(file.name);

  paper = await upsertPaper({
    sourceFilename: file.name,
    storagePath: file.relativePath,
    parseStatus: "processing",
    reviewStatus: paper.reviewStatus,
    parserJobId: parseJob.jobId,
  });

  const parsed = await waitForPilotPdfParse(parseJob.jobId, 20, 3000);

  if (!parsed) {
    await upsertPaper({
      sourceFilename: file.name,
      storagePath: file.relativePath,
      parseStatus: "failed",
      parserJobId: parseJob.jobId,
    });
    await recordIngestionRun(paper.id, "parse", "failed", "Parse job timed out.");
    throw new Error("The parse job did not finish in time.");
  }

  const metadata = extractPaperMetadata(parsed.content, { sourceFilename: file.name });

  paper = await upsertPaper({
    sourceFilename: file.name,
    storagePath: file.relativePath,
    parseStatus: "parsed",
    reviewStatus: "pending",
    parserJobId: parseJob.jobId,
    title: metadata.title,
    authors: metadata.authors,
    journal: metadata.journal,
    year: metadata.year,
    doi: metadata.doi,
    studyType: metadata.studyType,
    rawText: parsed.content,
    previewText: parsed.preview,
  });

  await recordIngestionRun(paper.id, "parse", "completed", "Stored parsed paper content.");

  const chunks = buildPaperChunks({
    paperId: paper.id,
    title: paper.title,
    doi: paper.doi,
    studyType: paper.studyType,
    content: parsed.content,
  });

  await recordIngestionRun(
    paper.id,
    "chunk",
    "started",
    `Preparing ${chunks.length} chunks for embeddings.`,
  );

  const embeddings = await createEmbeddings(chunks.map((chunk) => chunk.content));
  const chunkRows = chunks.map((chunk, index) => ({
    ...chunk,
    embedding: embeddings[index] ?? null,
  }));

  await replacePaperChunks(paper.id, chunkRows);
  await recordIngestionRun(
    paper.id,
    "chunk",
    "completed",
    `Stored ${chunkRows.length} embedded chunks.`,
  );

  const refreshedPaper = await upsertPaper({
    sourceFilename: file.name,
    storagePath: file.relativePath,
    parseStatus: "parsed",
    reviewStatus: "pending",
  });

  return {
    paper: refreshedPaper,
    chunkCount: chunkRows.length,
  };
}
