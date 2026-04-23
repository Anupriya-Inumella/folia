import { answerQuestionFromCorpus } from "@/lib/retrieval";

type QuestionBody = {
  question?: string;
};

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as QuestionBody;
    const question = body.question?.trim() ?? "";

    return Response.json({
      stackMode: "database-grounded",
      result: await answerQuestionFromCorpus(question),
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown question error.";

    return Response.json(
      {
        stackMode: "database-grounded",
        result: {
          answer:
            "I could not answer from the corpus because the retrieval system is not ready or encountered an error.",
          confidence: "low",
          abstained: true,
          citations: [],
          nextStep: message,
        },
      },
      { status: 500 },
    );
  }
}
