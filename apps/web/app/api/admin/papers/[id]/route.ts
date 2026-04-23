import { updatePaperTitle } from "@/lib/papers";

type PatchBody = {
  title?: string | null;
};

export async function PATCH(
  request: Request,
  context: RouteContext<"/api/admin/papers/[id]">,
) {
  try {
    const { id } = await context.params;
    const body = (await request.json()) as PatchBody;

    if (body.title === undefined) {
      return Response.json(
        { ok: false, error: "Provide `title` (string or null) to update." },
        { status: 400 },
      );
    }

    const paper = await updatePaperTitle(id, body.title ?? null);

    return Response.json({ ok: true, paper });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown error.";
    return Response.json({ ok: false, error: message }, { status: 500 });
  }
}
