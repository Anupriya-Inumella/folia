import { listPilotPdfFiles } from "@/lib/pilot-pdfs";

export async function GET() {
  const files = await listPilotPdfFiles();

  return Response.json({
    count: files.length,
    files,
    providerStatus: {
      llamaParseConfigured: Boolean(process.env.LLAMA_PARSE_API_KEY),
      llamaIndexConfigured: Boolean(process.env.LLAMA_INDEX_API_KEY),
      openAiConfigured: Boolean(process.env.OPENAI_API_KEY),
      databaseConfigured: Boolean(process.env.DATABASE_URL),
    },
  });
}
