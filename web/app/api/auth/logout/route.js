import { logoutUser } from "@/lib/auth";

export async function POST() {
  try {
    await logoutUser();
    return Response.json({ ok: true });
  } catch (err) {
    console.error("logout error", err);
    return Response.json({ error: "Could not sign out right now." }, { status: 500 });
  }
}
