import { clearBetaSession } from "@/lib/auth";

export async function POST() {
  try {
    await clearBetaSession();
    return Response.json({ ok: true });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not sign out.";
    return Response.json({ ok: false, error: message }, { status: 500 });
  }
}
