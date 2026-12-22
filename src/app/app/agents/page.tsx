import type { Metadata } from "next";
import { agentStats, liveCase } from "@/server/live";
import { AgentsView } from "@/ui/agents/agents-view";
import { PageHead } from "@/ui/kit/page";
import { workspace } from "@/ui/server";

export const metadata: Metadata = { title: "Agents", description: "The four AI agents, what each may do, and how they checked the latest request." };

export default async function Page() {
  const ws = await workspace();
  const { agents, replay } = await agentStats(ws);
  const events = replay ? (await liveCase(ws, replay)).events : [];
  return <><PageHead title="Agents" /><AgentsView agents={agents} events={events} number={replay} /></>;
}
