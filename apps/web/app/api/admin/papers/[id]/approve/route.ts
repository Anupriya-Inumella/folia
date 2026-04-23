import type { ReviewStatus } from "@folia/shared";
import { updatePaperReviewStatus } from "@/lib/papers";

type ApproveBody = {
  reviewStatus?: ReviewStatus;
};

export async function POST(
  request: Request,
  context: RouteContext<"/api/admin/papers/[id]/approve">,
) {
  try {
    const { id } = await context.params;
    const body = (await request.json()) as ApproveBody;
    const reviewStatus = body.reviewStatus ?? "approved";

    const paper = await updatePaperReviewStatus(id, reviewStatus);

    return Response.json({
      ok: true,
      paper,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown approval error.";
    return Response.json({ ok: false, error: message }, { status: 500 });
  }
}
