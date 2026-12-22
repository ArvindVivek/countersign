import type { Metadata } from "next";
import { listGateEvents } from "@/server/queries";
import { BlockedView } from "@/ui/blocked/blocked-view";
import { workspace } from "@/ui/server";

export const metadata: Metadata = { title: "Blocked calls", description: "Everything the agent tried to do with money or mail, and what stopped it." };

export default async function Page() { return <BlockedView events={await listGateEvents(await workspace())} />; }
