import type { PaperChunkRecord } from "@folia/shared";

type ChunkInput = {
  paperId: string;
  title: string | null;
  doi: string | null;
  studyType: string | null;
  content: string;
};

type PageSlice = {
  pageNumber: number;
  content: string;
};

const TARGET_CHARS = 1800;
const OVERLAP_CHARS = 250;

function estimateTokenCount(text: string) {
  return Math.ceil(text.length / 4);
}

function splitIntoPages(rawText: string): PageSlice[] {
  const sections = rawText.split(/\n\s*---\s*\n/g).map((part) => part.trim()).filter(Boolean);

  if (!sections.length) {
    return [{ pageNumber: 1, content: rawText.trim() }];
  }

  return sections.map((section, index) => {
    const pageNumberMatch = section.match(/^(\d+)\s+/);
    const detectedPageNumber = pageNumberMatch
      ? Number.parseInt(pageNumberMatch[1], 10)
      : null;
    const pageNumber =
      detectedPageNumber && detectedPageNumber > 0 && detectedPageNumber < 1000
        ? detectedPageNumber
        : index + 1;

    return {
      pageNumber,
      content: section,
    };
  });
}

function detectSection(text: string) {
  const lines = text
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .slice(0, 8);

  const heading = lines.find((line) => /^[A-Z][A-Za-z\s/-]{3,60}$/.test(line));
  return heading ?? "Body";
}

function chunkPageContent(page: PageSlice) {
  const normalizedParagraphs = page.content
    .split(/\n{2,}/)
    .map((paragraph) => paragraph.replace(/\s+/g, " ").trim())
    .filter((paragraph) => paragraph.length > 40);

  if (!normalizedParagraphs.length) {
    return [];
  }

  const chunks: Array<{ pageNumber: number; section: string; content: string }> = [];
  let buffer = "";

  for (const paragraph of normalizedParagraphs) {
    const candidate = buffer ? `${buffer}\n\n${paragraph}` : paragraph;

    if (candidate.length <= TARGET_CHARS) {
      buffer = candidate;
      continue;
    }

    if (buffer) {
      chunks.push({
        pageNumber: page.pageNumber,
        section: detectSection(buffer),
        content: buffer,
      });
      const overlap = buffer.slice(Math.max(0, buffer.length - OVERLAP_CHARS)).trim();
      buffer = overlap ? `${overlap}\n\n${paragraph}` : paragraph;
    } else {
      chunks.push({
        pageNumber: page.pageNumber,
        section: detectSection(paragraph),
        content: paragraph,
      });
      buffer = "";
    }
  }

  if (buffer) {
    chunks.push({
      pageNumber: page.pageNumber,
      section: detectSection(buffer),
      content: buffer,
    });
  }

  return chunks;
}

export function buildPaperChunks(input: ChunkInput): PaperChunkRecord[] {
  const pages = splitIntoPages(input.content);
  const pageChunks = pages.flatMap(chunkPageContent);

  return pageChunks.map((chunk, index) => ({
    id: `${input.paperId}-chunk-${index + 1}`,
    paperId: input.paperId,
    chunkIndex: index,
    section: chunk.section,
    pageNumber: chunk.pageNumber,
    content: chunk.content,
    tokenCount: estimateTokenCount(chunk.content),
    metadata: {
      title: input.title,
      doi: input.doi,
      studyType: input.studyType,
      pageNumber: chunk.pageNumber,
      section: chunk.section,
    },
  }));
}
