import { createBetaSession, registerBetaUser } from "@/lib/auth";

type RegisterBody = {
  displayName?: string;
  email?: string;
  password?: string;
};

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as RegisterBody;
    const displayName = body.displayName?.trim() ?? "";
    const email = body.email?.trim() ?? "";
    const password = body.password ?? "";

    if (!displayName || !email || password.length < 8) {
      return Response.json(
        {
          ok: false,
          error: "Name, email, and a password with at least 8 characters are required.",
        },
        { status: 400 },
      );
    }

    const user = await registerBetaUser({ displayName, email, password });
    await createBetaSession(user.id);

    return Response.json({ ok: true, user });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not create beta account.";
    const status = message.includes("duplicate key") ? 409 : 500;
    return Response.json({ ok: false, error: message }, { status });
  }
}
