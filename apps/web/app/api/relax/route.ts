import { requireCurrentBetaUser } from "@/lib/auth";
import { appendChatMessage, listChatMessages } from "@/lib/chat";
import { logRelaxActivity } from "@/lib/relax";

type RelaxBody = {
  routineId?: string;
  chatSessionId?: string | null;
  liked?: boolean | null;
  feelingAfter?: string | null;
  notes?: string | null;
  triggerContext?: string | null;
};

export async function POST(request: Request) {
  try {
    const user = await requireCurrentBetaUser();
    const body = (await request.json()) as RelaxBody;
    const routineId = body.routineId?.trim() ?? "";

    if (!routineId) {
      return Response.json({ ok: false, error: "A relax routine is required." }, { status: 400 });
    }

    const result = await logRelaxActivity({
      userId: user.id,
      chatSessionId: body.chatSessionId ?? null,
      routineId,
      liked: body.liked ?? null,
      feelingAfter: body.feelingAfter?.trim() ?? null,
      notes: body.notes?.trim() ?? null,
      triggerContext: body.triggerContext?.trim() ?? null,
    });

    if (body.chatSessionId) {
      await appendChatMessage({
        chatSessionId: body.chatSessionId,
        role: "user",
        kind: "relax-feedback",
        content: body.liked
          ? `I tried ${result.activity.routineTitle} and it helped.`
          : `I tried ${result.activity.routineTitle}, but it was not the right fit for me.`,
        metadata: {
          liked: body.liked ?? null,
          feelingAfter: body.feelingAfter?.trim() ?? null,
        },
      });

      await appendChatMessage({
        chatSessionId: body.chatSessionId,
        role: "assistant",
        kind: "relax-feedback",
        content:
          body.feelingAfter?.trim()
            ? `Thank you for telling me. I’ll remember that ${result.activity.routineTitle} left you feeling "${body.feelingAfter.trim()}".`
            : `Thank you for sharing that. I’ll remember how ${result.activity.routineTitle} worked for you.`,
      });
    }

    return Response.json({
      ok: true,
      ...result,
      messages: body.chatSessionId ? await listChatMessages(body.chatSessionId) : undefined,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown relax error.";
    const status = message.includes("sign in") ? 401 : 500;
    return Response.json({ ok: false, error: message }, { status });
  }
}
