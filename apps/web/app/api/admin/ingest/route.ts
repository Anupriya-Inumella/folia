import { ingestPilotPdf } from "@/lib/ingestion";

type IngestBody = {
  filename?: string;
};

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as IngestBody;
    const filename = body.filename?.trim();

    if (!filename) {
      return Response.json(
        { ok: false, error: "A pilot PDF filename is required." },
        { status: 400 },
      );
    }

    const result = await ingestPilotPdf(filename);

    return Response.json({
      ok: true,
      result,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown ingestion error.";
    return Response.json({ ok: false, error: message }, { status: 500 });
  }
}
