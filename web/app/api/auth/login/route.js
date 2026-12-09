import { validateAuthInput } from "@/lib/auth-crypto";
import { authenticateUser } from "@/lib/auth";

export async function POST(req) {
  let body;
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: "Send JSON with email and password." }, { status: 400 });
  }

  const check = validateAuthInput({
    mode: "login",
    email: body?.email,
    password: body?.password,
  });
  if (!check.ok) {
    return Response.json({ error: check.error }, { status: 400 });
  }

  try {
    const result = await authenticateUser(check.values);
    if (!result.ok) {
      return Response.json({ error: result.error }, { status: 401 });
    }
    return Response.json({ user: result.user });
  } catch (err) {
    console.error("login error", err);
    return Response.json({ error: "Could not sign you in right now." }, { status: 500 });
  }
}
