import { authenticateBetaUser, createBetaSession } from "@/lib/auth";

type LoginBody = {
  email?: string;
  password?: string;
};

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as LoginBody;
    const email = body.email?.trim() ?? "";
    const password = body.password ?? "";

    if (!email || !password) {
      return Response.json(
        { ok: false, error: "Email and password are required." },
        { status: 400 },
      );
    }

    const user = await authenticateBetaUser({ email, password });

    if (!user) {
      return Response.json({ ok: false, error: "Invalid email or password." }, { status: 401 });
    }

    await createBetaSession(user.id);

    return Response.json({ ok: true, user });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not sign in.";
    return Response.json({ ok: false, error: message }, { status: 500 });
  }
}
