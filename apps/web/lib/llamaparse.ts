import { promises as fs } from "node:fs";
import { getPilotPdfFile } from "./pilot-pdfs";

type LlamaParseJobPayload = {
  id: string;
  status: "PENDING" | "RUNNING" | "COMPLETED" | "FAILED" | "CANCELLED";
  error_message?: string | null;
  name?: string;
  tier?: string;
};

type LlamaParseStatusResponse = {
  job: LlamaParseJobPayload;
  text?: string | null;
  text_full?: string | null;
  markdown?: string | null;
  markdown_full?: string | null;
  pages?: LlamaParsePage[];
  items?: unknown[] | null;
  job_metadata?: {
    job_pages?: number;
    job_is_cache_hit?: boolean;
  };
};

type LlamaParsePage = {
  page?: number;
  md?: string;
  text?: string;
};

export type PilotParseJob = {
  jobId: string;
  filename: string;
  status: LlamaParseJobPayload["status"];
  tier: string | null;
};

export type ParsedPilotPdf = PilotParseJob & {
  content: string;
  contentFormat: "markdown" | "text";
  preview: string;
  pageCount: number | null;
  cacheHit: boolean | null;
};

function getApiKey() {
  const apiKey = process.env.LLAMA_PARSE_API_KEY;
  if (!apiKey) {
    throw new Error("Missing LLAMA_PARSE_API_KEY in apps/web/.env.local.");
  }

  return apiKey;
}

function extractContent(payload: LlamaParseStatusResponse): {
  content: string;
  contentFormat: "markdown" | "text";
} | null {
  if (payload.markdown?.trim()) {
    return { content: payload.markdown, contentFormat: "markdown" };
  }

  if (payload.markdown_full?.trim()) {
    return { content: payload.markdown_full, contentFormat: "markdown" };
  }

  if (payload.text_full?.trim()) {
    return { content: payload.text_full, contentFormat: "text" };
  }

  if (payload.text?.trim()) {
    return { content: payload.text, contentFormat: "text" };
  }

  if (payload.pages?.length) {
    const content = payload.pages
      .map((page) => page.md?.trim() || page.text?.trim() || "")
      .filter(Boolean)
      .join("\n\n");

    if (content) {
      return { content, contentFormat: "markdown" };
    }
  }

  return null;
}

export async function startPilotPdfParse(
  filename: string,
): Promise<PilotParseJob> {
  const apiKey = getApiKey();
  const file = await getPilotPdfFile(filename);
  if (!file) {
    throw new Error(`Pilot PDF not found: ${filename}`);
  }

  const fileBuffer = await fs.readFile(file.absolutePath);
  const formData = new FormData();
  const blob = new Blob([fileBuffer], { type: "application/pdf" });

  formData.append("file", blob, file.name);
  formData.append(
    "configuration",
    JSON.stringify({
      tier: "fast",
      version: "latest",
      output_options: {
        markdown: {
          annotate_links: true,
          inline_images: false,
          tables: {
            compact_markdown_tables: true,
            output_tables_as_markdown: true,
          },
        },
      },
    }),
  );

  const response = await fetch("https://api.cloud.llamaindex.ai/api/v2/parse/upload", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
    },
    body: formData,
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`LlamaParse request failed: ${response.status} ${errorText}`);
  }

  const payload = (await response.json()) as LlamaParseJobPayload;

  return {
    jobId: payload.id,
    filename: file.name,
    status: payload.status,
    tier: payload.tier ?? null,
  };
}

export async function getPilotPdfParseJob(jobId: string): Promise<{
  job: PilotParseJob;
  parsed: ParsedPilotPdf | null;
}> {
  const apiKey = getApiKey();

  const response = await fetch(
    `https://api.cloud.llamaindex.ai/api/v2/parse/${jobId}?expand=job_metadata,text,text_full`,
    {
      headers: {
        Authorization: `Bearer ${apiKey}`,
      },
    },
  );

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`Could not fetch parse job ${jobId}: ${response.status} ${errorText}`);
  }

  const payload = (await response.json()) as LlamaParseStatusResponse;
  const job: PilotParseJob = {
    jobId: payload.job.id,
    filename: payload.job.name ?? "unknown.pdf",
    status: payload.job.status,
    tier: payload.job.tier ?? null,
  };

  if (payload.job.status !== "COMPLETED") {
    if (payload.job.status === "FAILED") {
      throw new Error(payload.job.error_message || "LlamaParse failed to parse the PDF.");
    }

    return {
      job,
      parsed: null,
    };
  }

  const extracted = extractContent(payload);
  if (!extracted) {
    throw new Error("LlamaParse completed but returned no previewable content.");
  }

  return {
    job,
    parsed: {
      ...job,
      content: extracted.content,
      contentFormat: extracted.contentFormat,
      preview: extracted.content.slice(0, 4000),
      pageCount: payload.job_metadata?.job_pages ?? payload.pages?.length ?? null,
      cacheHit: payload.job_metadata?.job_is_cache_hit ?? null,
    },
  };
}

export async function waitForPilotPdfParse(
  jobId: string,
  maxAttempts = 15,
  delayMs = 3000,
): Promise<ParsedPilotPdf | null> {
  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    const { parsed } = await getPilotPdfParseJob(jobId);

    if (parsed) {
      return parsed;
    }

    await new Promise((resolve) => setTimeout(resolve, delayMs));
  }

  return null;
}
