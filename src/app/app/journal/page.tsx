import type { Metadata } from "next";
import { getJournal } from "@/server/queries";
import { JournalView } from "@/ui/journal/journal-view";
import { workspace } from "@/ui/server";

export const metadata: Metadata = { title: "Journal" };

export default async function Page() { return <JournalView data={await getJournal(await workspace(), 300)} />; }
