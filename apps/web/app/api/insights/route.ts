import { getDemoInsights } from "@folia/insights";
import { getCurrentBetaUser, requireCurrentBetaUser } from "@/lib/auth";
import { getUserProfile, updateProfileFromMedicalHistory } from "@/lib/profile";

type InsightBody = {
  medicalHistory?: string;
};

export async function GET() {
  const user = await getCurrentBetaUser();

  if (!user) {
    return Response.json(getDemoInsights());
  }

  const profile = await getUserProfile(user.id);

  return Response.json({
    metrics: profile.derivedMetrics,
    cards: profile.insightCards,
    medicalHistory: profile.medicalHistory,
  });
}

export async function POST(request: Request) {
  try {
    const user = await requireCurrentBetaUser();
    const body = (await request.json()) as InsightBody;
    const medicalHistory = body.medicalHistory?.trim() ?? "";
    const profile = await updateProfileFromMedicalHistory(user.id, medicalHistory);

    return Response.json({
      metrics: profile.derivedMetrics,
      cards: profile.insightCards,
      medicalHistory: profile.medicalHistory,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown insights error.";
    const status = message.includes("sign in") ? 401 : 500;
    return Response.json({ ok: false, error: message }, { status });
  }
}
