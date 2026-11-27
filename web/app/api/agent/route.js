// POST /api/agent  body: {"question": "..."}  ->  AgentResult JSON (see lib/agent.ts)
// Validates input (non-empty string, max 300 characters) and returns 400 for bad requests.
// Errors are logged on the server; the client only gets a generic message, never a stack trace.
import { runAgent } from "@/lib/agent";

export async function POST(req) {
  let question = "";
  try {
    const body = await req.json();
    question = typeof body.question === "string" ? body.question.trim() : "";
  } catch {
    return Response.json({ error: 'Send JSON like {"question": "..."}.' }, { status: 400 });
  }
  if (!question) return Response.json({ error: "Ask a question first." }, { status: 400 });
  if (question.length > 300) return Response.json({ error: "Keep questions under 300 characters." }, { status: 400 });

  try {
    return Response.json(runAgent(question));
  } catch (err) {
    console.error("agent error", err);
    return Response.json({ error: "Something went wrong answering that. Try rephrasing." }, { status: 500 });
  }
}
