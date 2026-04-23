import { getPilotPdfParseJob, startPilotPdfParse } from "@/lib/llamaparse";

type ParseBody = {
  filename?: string;
  jobId?: string;
};

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as ParseBody;
    const filename = body.filename?.trim();
    const jobId = body.jobId?.trim();

    if (jobId) {
      const { job, parsed } = await getPilotPdfParseJob(jobId);

      return Response.json({
        ok: true,
        status: parsed ? "completed" : job.status.toLowerCase(),
        job,
        parsed,
      });
    }

    if (!filename) {
      return Response.json(
        { error: "A pilot PDF filename or job ID is required." },
        { status: 400 },
      );
    }

    const job = await startPilotPdfParse(filename);

    return Response.json({
      ok: true,
      status: job.status.toLowerCase(),
      job,
      parsed: null,
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Unknown parse error.";

    return Response.json(
      {
        ok: false,
        error: message,
      },
      { status: 500 },
    );
  }
}
