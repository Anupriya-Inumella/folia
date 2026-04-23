export type ExtractedPaperMetadata = {
  title: string | null;
  authors: string | null;
  journal: string | null;
  year: number | null;
  doi: string | null;
  studyType: string | null;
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

function isNoiseLine(line: string) {
  return (
    !line ||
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

function looksLikeTitle(line: string) {
  return (
    line.length >= 12 &&
    line.length <= 180 &&
    /^(?:[A-Z]|for\b|of\b|and\b|in\b|on\b|the\b|with\b|to\b)/.test(line) &&
    !/[{}[\]]/.test(line) &&
    !/(sign in|submit|search for articles|author services|title \/ keyword|abstract:|keywords:|explore and share|you can access|volume \d|issue \d)/i.test(
      line,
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

export function extractPaperMetadata(content: string): ExtractedPaperMetadata {
  const firstPage = content.split(/\n\s*---\s*\n/g)[0] ?? content;
  const lines = firstPage
    .split("\n")
    .map((line) => normalizeLine(line))
    .filter(Boolean)
    .slice(0, 80);

  const doiMatch = firstPage.match(/10\.\d{4,9}\/[-._;()/:A-Z0-9]+/i);
  const studyTypeMatch = firstPage.match(
    /\b(systematic review|narrative review|review|meta-analysis|randomized trial|cohort study|case-control|cross-sectional)\b/i,
  );

  const cleanedLines = lines.map(cleanCandidate).filter((line) => !isNoiseLine(line));

  const authorLineIndex = cleanedLines.findIndex(looksLikeAuthorLine);

  const titleLines = cleanedLines
    .slice(0, authorLineIndex > 0 ? authorLineIndex : 8)
    .filter(looksLikeTitle)
    .filter((line) => !looksLikeAuthorLine(line))
    .slice(0, 2);

  const titleCandidate = titleLines.length ? titleLines.join(" ").trim() : null;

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

  return {
    title: titleCandidate ?? null,
    authors: authorCandidate ?? null,
    journal: journalCandidate ?? null,
    year: extractYear(lines.filter((line) => !isNoiseLine(cleanCandidate(line)))),
    doi: doiMatch ? doiMatch[0] : null,
    studyType: studyTypeMatch ? studyTypeMatch[0] : null,
  };
}
