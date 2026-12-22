import type { Metadata } from "next";
import { getJournal } from "@/server/queries";
import { JournalView } from "@/ui/journal/journal-view";
import { workspace } from "@/ui/server";

export const metadata: Metadata = { title: "Journal", description: "Everything that happened, in order. Each entry is locked to the one before it." };

export default async function Page() { return <JournalView data={await getJournal(await workspace(), 300)} />; }
