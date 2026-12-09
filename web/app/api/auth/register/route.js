import { validateAuthInput } from "@/lib/auth-crypto";
import { registerUser } from "@/lib/auth";

export async function POST(req) {
  let body;
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: "Send JSON with name, email, and password." }, { status: 400 });
  }

  const check = validateAuthInput({
    mode: "register",
    name: body?.name,
    email: body?.email,
    password: body?.password,
  });
  if (!check.ok) {
    return Response.json({ error: check.error }, { status: 400 });
  }

  try {
    const result = await registerUser(check.values);
    if (!result.ok) {
      return Response.json({ error: result.error }, { status: result.status });
    }
    return Response.json({ user: result.user }, { status: 201 });
  } catch (err) {
    console.error("register error", err);
    return Response.json({ error: "Could not create your account right now." }, { status: 500 });
  }
}
