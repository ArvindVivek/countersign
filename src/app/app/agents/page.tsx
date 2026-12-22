import type { Metadata } from "next";
import { agentStats } from "@/server/live";
import { AgentsView } from "@/ui/agents/agents-view";
import { PageHead } from "@/ui/kit/page";
import { workspace } from "@/ui/server";

export const metadata: Metadata = { title: "Agents", description: "The four AI agents, what each may do, and the system around them, at work." };

export default async function Page() {
  const { agents, replay } = await agentStats(await workspace());
  return <><PageHead title="Agents" /><AgentsView key={replay} agents={agents} replay={replay} /></>;
}
