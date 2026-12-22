import type { Metadata } from "next";
import { getPolicies } from "@/server/queries";
import { PageHead } from "@/ui/kit/page";
import { RulesView } from "@/ui/rules/rules-view";
import { workspace } from "@/ui/server";

export const metadata: Metadata = { title: "Rules", description: "What the agent can never do, in plain English." };

export default async function Page() {
  return <><PageHead title="Rules" note="What the agent can never do, in plain English." /><RulesView policies={await getPolicies(await workspace())} /></>;
}
