import { relaxRoutines, type GroundedAnswer, type RelaxRoutine } from "@folia/shared";
import { requireCurrentBetaUser } from "@/lib/auth";
import {
  appendChatMessage,
  ensureCheckInOpener,
  getOrCreateLatestChatSession,
  listChatMessages,
} from "@/lib/chat";
import { appendProfileContext } from "@/lib/profile";
import { getRelaxOverview, suggestRelaxRoutine } from "@/lib/relax";
import { answerQuestionFromCorpus } from "@/lib/retrieval";

type ChatBody = {
  message?: string;
  chatSessionId?: string;
};

function wantsResearchAnswer(message: string) {
  return (
    /\b(research|evidence|study|studies|paper|papers|citation|citations|grounded)\b/i.test(
      message,
    ) ||
    (/\?/.test(message) &&
      /\b(pcos|lab|labs|insulin|nutrition|cycle|cycles|supplement|sleep|exercise|symptom|symptoms|fertility|weight|metformin|triglycerides|hdl|ldl)\b/i.test(
        message,
      ))
  );
}

function isEmotionalCheckIn(message: string) {
  return /\b(feeling|feel|overwhelmed|stressed|stress|anxious|anxiety|panic|panicky|spiraling|sad|lonely|discouraged|ashamed|guilty|low|burned out|wired|tired|drained)\b/i.test(
    message,
  );
}

function wantsRelaxSupport(message: string) {
  return /\b(breathing exercise|breathing|breathwork|relax|calm|calming|grounding|meditation|pranayama|reset)\b/i.test(
    message,
  );
}

function buildChoiceReply() {
  return `Thank you for sharing that. I’m hearing that this feels heavy right now, and we do not have to rush past that. We can go one of two ways from here: would you like a short breathing exercise first, or would you like me to switch into research-grounded mode and answer from the approved PCOS papers?`;
}

function buildSupportReply(message: string, relaxRoutine: RelaxRoutine | null) {
  const normalized = message.toLowerCase();

  if (/(overwhelmed|stressed|anxious|panic|spiraling|wired)/i.test(normalized) && relaxRoutine) {
    return `Thank you for sharing that. It sounds like your system may need something gentler before anything else. If you want, try "${relaxRoutine.title}" for ${relaxRoutine.duration}. When you are done, tell me whether it helped and how you feel now.`;
  }

  if (/(sad|lonely|discouraged|ashamed|guilty)/i.test(normalized) && relaxRoutine) {
    return `I’m really glad you said that out loud. We can absolutely come back to the research, but first I’d like to offer "${relaxRoutine.title}" as a gentler reset. If you try it, tell me whether it helped and how you feel afterward.`;
  }

  return "I’m here with you. You can tell me how you are feeling, ask a research question, or share labs, cycle changes, and symptoms so we can build a clearer picture together.";
}

function buildAssistantMessage(
  grounded: GroundedAnswer | null,
  relaxRoutine: RelaxRoutine | null,
  fallbackMessage: string,
) {
  if (!grounded) {
    return fallbackMessage;
  }

  if (!relaxRoutine) {
    return grounded.answer;
  }

  return `${grounded.answer}\n\nIf you want a gentler reset right now, you could also try "${relaxRoutine.title}" for ${relaxRoutine.duration}.`;
}

export async function POST(request: Request) {
  try {
    const user = await requireCurrentBetaUser();
    const body = (await request.json()) as ChatBody;
    const message = body.message?.trim() ?? "";

    if (!message) {
      return Response.json({ ok: false, error: "A message is required." }, { status: 400 });
    }

    const session = await getOrCreateLatestChatSession(user.id);
    await ensureCheckInOpener(session.id);
    await appendChatMessage({
      chatSessionId: session.id,
      role: "user",
      kind: "question",
      content: message,
    });

    const profile = await appendProfileContext(user.id, message);
    const fallbackRelaxRoutine =
      suggestRelaxRoutine(message) ??
      relaxRoutines.find((routine) => routine.id === "breath-reset") ??
      null;
    const emotionalCheckIn = isEmotionalCheckIn(message);
    const relaxIntent = wantsRelaxSupport(message);
    const researchIntent = wantsResearchAnswer(message);
    const grounded = researchIntent ? await answerQuestionFromCorpus(message) : null;
    const shouldOfferChoice = emotionalCheckIn && !relaxIntent && !researchIntent;
    const assistantKind = grounded
      ? "research-answer"
      : relaxIntent && fallbackRelaxRoutine
        ? "relax-suggestion"
        : "support";
    const assistantMessage = await appendChatMessage({
      chatSessionId: session.id,
      role: "assistant",
      kind: assistantKind,
      content: shouldOfferChoice
        ? buildChoiceReply()
        : buildAssistantMessage(
            grounded,
            relaxIntent ? fallbackRelaxRoutine : null,
            buildSupportReply(message, relaxIntent ? fallbackRelaxRoutine : null),
          ),
      metadata: {
        groundedAnswer: grounded,
        relaxSuggestion: relaxIntent ? fallbackRelaxRoutine : null,
        choicePrompt: shouldOfferChoice
          ? {
              breathingMessage: "I want a short breathing exercise right now.",
              researchMessage: `Please give me a research-grounded answer about this: ${message}`,
              originalMessage: message,
            }
          : null,
      },
    });

    const [messages, relaxOverview] = await Promise.all([
      listChatMessages(session.id),
      getRelaxOverview(user.id),
    ]);

    return Response.json({
      ok: true,
      chatSession: session,
      messages,
      latestAssistantMessage: assistantMessage,
      profile,
      relaxOverview,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown chat error.";
    const status = message.includes("sign in") ? 401 : 500;
    return Response.json({ ok: false, error: message }, { status });
  }
}
