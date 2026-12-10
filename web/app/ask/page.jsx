// Ask the data (/ask, optionally /ask?q=...): the agent UI. Follow-up questions go through
// /api/agent from the browser; a ?q= question is answered here on the server so shared links
// open with the answer already shown. The fallback renders the empty UI while that loads.

import { Suspense } from "react";
import { connection } from "next/server";
import AskAgent from "@/components/AskAgent";
import { Section } from "@/components/ui";
import { runAgent } from "@/lib/agent";
import { SUGGESTED } from "@/lib/suggested";

export const metadata = { title: "Ask the data · Krishi Intelligence" };

export default function Page(props) {
  return (
    <Section
      title="Ask the data"
      lede="Ask about arrivals, prices, MSP crashes, delays, weather, forecasts or what to grow, in plain English (some Hindi crop names work too). Each answer shows how it was interpreted and the exact SQL it ran. No external AI service is involved."
    >
      <Suspense fallback={<AskAgent suggested={SUGGESTED} />}>
        <AskWithQuery searchParams={props.searchParams} />
      </Suspense>
    </Section>
  );
}

/** `/ask?q=...` answers the question on the server, so shared links open with the answer. */
async function AskWithQuery({ searchParams }) {
  const raw = await searchParams;
  const q = typeof raw.q === "string" ? raw.q.trim().slice(0, 300) : "";
  if (!q) return <AskAgent suggested={SUGGESTED} />;
  await connection();
  let initial;
  try {
    initial = { question: q, result: runAgent(q) };
  } catch {
    initial = { question: q, error: "Something went wrong answering that. Try rephrasing." };
  }
  return <AskAgent suggested={SUGGESTED} initial={initial} />;
}
