import { getPilotWorkflow, getStackDecision, listPilotPapers } from "@folia/corpus";
import { listPilotPdfFiles } from "@/lib/pilot-pdfs";

export async function GET() {
  const files = await listPilotPdfFiles();

  return Response.json({
    stack: getStackDecision(),
    pilot: getPilotWorkflow(),
    papers: listPilotPapers(),
    files,
  });
}
