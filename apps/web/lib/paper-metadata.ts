export type ExtractedPaperMetadata = {
  title: string | null;
  authors: string | null;
  journal: string | null;
  year: number | null;
  doi: string | null;
  studyType: string | null;
};

export type ExtractPaperMetadataOptions = {
  /** Used as a last-resort title when the PDF front matter is noisy. */
  sourceFilename?: string;
};

function compactWhitespace(value: string) {
  return value.replace(/\s+/g, " ").trim();
}

function stripHtml(value: string) {
  return value.replace(/<[^>]+>/g, " ");
}

function normalizeLine(value: string) {
  return compactWhitespace(
    stripHtml(value)
      .replace(/^\d{1,2}\/\d{1,2}\/\d{4},?\s+\d{1,2}:\d{2}\s*/g, "")
      .replace(/\(\/[^)]*\)/g, " ")
      .replace(/\bhttps?:\/\/\S+/gi, " ")
      .replace(/\s{2,}/g, " "),
  );
}

/** Manuscript / publisher boilerplate that should never become the paper title. */
function isGarbageTitle(line: string) {
  const s = line.trim();
  if (!s || s.length < 8) return true;
  if (/^page\s+\d+\s+of\s+\d+$/i.test(s)) return true;
  if (/^(abstract|introduction|methods|results|discussion|references)\s*:?\s*$/i.test(s))
    return true;
  if (
    /\bNIH-PA\b|\bAuthor Manuscript\b|\bPMC\b|\bPubMed Central\b|\bPMCID\b|\bNIHMS\b/i.test(
      s,
    )
  )
    return true;
  if (/\bpreprint\b|\baccepted manuscript\b|\buncorrected proof\b|\bin press\b/i.test(s))
    return true;
  if (/PUBLISHED\s*\d{0,2}\s*(January|February|March|April|May|June|July|August|September|October|November|December)/i.test(s))
    return true;
  if (/^\d{4}\s+The Author\(s\)/.test(s)) return true;
  if (/^Running title\s*:/i.test(s)) return true;
  if (/^(Article|Original Article|Brief Report|Review)\s*$/i.test(s) && s.length < 40) return true;
  if (/^©\s/.test(s) && s.length < 50) return true;
  return false;
}

function isNoiseLine(line: string) {
  return (
    !line ||
    isGarbageTitle(line) ||
    /^\d+$/.test(line) ||
    /^https?:\/\//i.test(line) ||
    /^(sign in|sign up|submit|search|advanced search|search for articles|title \/ keyword|author \/ affiliation \/ email|all article types|initiatives|about|submit to this journal|review for this journal|propose a special issue)\b/i.test(
      line,
    ) ||
    /^you can access the new /i.test(line) ||
    /^explore and share your feedback/i.test(line) ||
    /^toggle_desktop_layout_cookie$/i.test(line) ||
    /doi|volume|article reuse|received|accepted|funding|corresponding author/i.test(line) ||
    /(journals|topics|information|author services).*(journals|topics|information|author services)/i.test(
      line,
    )
  );
}

function cleanCandidate(value: string) {
  return compactWhitespace(
    value
      .replace(/^\d{1,2}\/\d{1,2}\/\d{4},?\s+\d{1,2}:\d{2}\s*/i, "")
      .replace(/^search for articles:?/i, "")
      .replace(/^sign in \/ sign up/i, "")
      .replace(/\bDOI:\s*10\.\d{4,9}\/[-._;()/:A-Z0-9]+/gi, "")
      .replace(/Clinical Medicine Insights:.*$/i, "")
      .replace(/© The Author\(s\).*$/i, "")
      .replace(/\bJournals\b.*$/i, "")
      .trim(),
  );
}

function scrubTitleBoilerplate(line: string) {
  return compactWhitespace(
    line
      .replace(
        /^\s*(NIH-PA\s+Author\s+Manuscript|Author\s+Manuscript|PMC\s+Pending\s+Publication)\s*[—\-–:]?\s*/gi,
        "",
      )
      .replace(/\s*\|\s*PubMed Central\s*$/i, "")
      .trim(),
  );
}

function looksLikeTitle(line: string) {
  const scrubbed = scrubTitleBoilerplate(line);
  if (isGarbageTitle(scrubbed)) return false;
  return (
    scrubbed.length >= 12 &&
    scrubbed.length <= 220 &&
    /^(?:[A-Z]|for\b|of\b|and\b|in\b|on\b|the\b|with\b|to\b|a\b)/.test(scrubbed) &&
    !/[{}[\]]/.test(scrubbed) &&
    !/(sign in|submit|search for articles|author services|title \/ keyword|abstract:|keywords:|explore and share|you can access|volume \d|issue \d)/i.test(
      scrubbed,
    )
  );
}

function looksLikeAuthorLine(line: string) {
  const nameWithFootnote =
    /[A-Z][a-z.'-]+(?:\s+[A-Z][a-z.'-]+){1,3}\d+(?:,\d+)*/.test(line);
  const commaSeparatedNames =
    /[A-Z][a-z.'-]+(?:\s+[A-Z][a-z.'-]+){1,3}\s*,\s*[A-Z][a-z.'-]+/.test(line);

  return nameWithFootnote || commaSeparatedNames;
}

function extractYear(lines: string[]) {
  const currentYear = new Date().getFullYear() + 1;
  const years = lines.flatMap((line) =>
    [...line.matchAll(/\b(19|20)\d{2}\b/g)]
      .map((match) => Number.parseInt(match[0], 10))
      .filter((year) => year >= 1990 && year <= currentYear),
  );

  return years.length ? Math.min(...years) : null;
}

function humanizeSourceFilename(filename: string) {
  const base = filename.replace(/\.pdf$/i, "").replace(/[_-]+/g, " ").trim();
  return base.length >= 8 ? base : null;
}

/** Prefer the best title-like line from a longer window when the first page is noisy. */
function pickTitleFromExtendedScan(
  cleanedLines: string[],
  authorLineIndex: number,
): string | null {
  const end = Math.min(cleanedLines.length, authorLineIndex > 0 ? authorLineIndex + 2 : 25);
  const candidates = cleanedLines
    .slice(0, end)
    .map(scrubTitleBoilerplate)
    .filter((line) => looksLikeTitle(line) && !looksLikeAuthorLine(line));

  if (!candidates.length) return null;

  const scored = candidates.map((c) => ({
    line: c,
    score:
      (c.length >= 30 && c.length <= 160 ? 10 : 0) +
      (/[a-z]{4,}/.test(c) ? 5 : 0) -
      (/\bPMC\b|\bNIH\b/i.test(c) ? 50 : 0),
  }));

  scored.sort((a, b) => b.score - a.score);
  const best = scored[0];
  return best && best.score > 0 ? best.line : scored[0]?.line ?? null;
}

export function extractPaperMetadata(
  content: string,
  options?: ExtractPaperMetadataOptions,
): ExtractedPaperMetadata {
  const firstPage = content.split(/\n\s*---\s*\n/g)[0] ?? content;
  const lines = firstPage
    .split("\n")
    .map((line) => normalizeLine(line))
    .filter(Boolean)
    .slice(0, 120);

  const doiMatch = firstPage.match(/10\.\d{4,9}\/[-._;()/:A-Z0-9]+/i);
  const studyTypeMatch = firstPage.match(
    /\b(systematic review|narrative review|review|meta-analysis|randomized trial|cohort study|case-control|cross-sectional)\b/i,
  );

  const cleanedLines = lines.map(cleanCandidate).filter((line) => !isNoiseLine(line));

  const authorLineIndex = cleanedLines.findIndex(looksLikeAuthorLine);

  let titleCandidate =
    pickTitleFromExtendedScan(cleanedLines, authorLineIndex) ??
    (() => {
      const titleLines = cleanedLines
        .slice(0, authorLineIndex > 0 ? authorLineIndex : 8)
        .map(scrubTitleBoilerplate)
        .filter(looksLikeTitle)
        .filter((line) => !looksLikeAuthorLine(line))
        .slice(0, 2);
      return titleLines.length ? titleLines.join(" ").trim() : null;
    })();

  if (titleCandidate) {
    titleCandidate = scrubTitleBoilerplate(titleCandidate);
  }
  if (!titleCandidate || isGarbageTitle(titleCandidate)) {
    titleCandidate = null;
  }

  const authorCandidate =
    authorLineIndex >= 0 ? cleanedLines[authorLineIndex] : null;

  const journalCandidate =
    lines
      .map((line) => line.match(/(Clinical Medicine Insights:[^\n]+)$/i)?.[1] ?? null)
      .find(Boolean) ??
    cleanedLines.find((line) => /^(Nutrients|Nature|Lancet|BMJ|JAMA)\b/i.test(line)) ??
    cleanedLines.find(
      (line) =>
        /journal|medicine|health|research|reproductive|endocrin|gynecol/i.test(line) &&
        line !== titleCandidate &&
        line.length <= 80 &&
        line.split(/\s+/).length <= 10,
    ) ??
    null;

  const fallbackTitle = options?.sourceFilename
    ? humanizeSourceFilename(options.sourceFilename)
    : null;

  return {
    title: titleCandidate ?? fallbackTitle,
    authors: authorCandidate ?? null,
    journal: journalCandidate ?? null,
    year: extractYear(lines.filter((line) => !isNoiseLine(cleanCandidate(line)))),
    doi: doiMatch ? doiMatch[0] : null,
    studyType: studyTypeMatch ? studyTypeMatch[0] : null,
  };
}
