import { getPaperById, listPapers, refreshStoredPaperMetadata } from "@/lib/papers";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const paperId = url.searchParams.get("id");

  if (paperId) {
    const paper = await getPaperById(paperId);

    if (!paper) {
      return Response.json({ ok: false, error: "Paper not found." }, { status: 404 });
    }

    return Response.json({ ok: true, paper });
  }

  const papers = await listPapers();
  return Response.json({ ok: true, papers });
}

export async function POST(request: Request) {
  const body = await request.json().catch(() => ({}));
  const paperId = typeof body?.paperId === "string" ? body.paperId : undefined;
  const papers = await refreshStoredPaperMetadata(paperId);
  return Response.json({ ok: true, papers });
}
