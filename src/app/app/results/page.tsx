import type { Metadata } from "next";
import { getBench } from "@/server/queries";
import { PageHead } from "@/ui/kit/page";
import { NoResults, ResultsView } from "@/ui/results/results-view";
import { workspace } from "@/ui/server";

export const metadata: Metadata = { title: "Results", description: "How Countersign did against made-up fraud, next to simpler setups." };

export default async function Page() {
  await workspace();
  const data = await getBench();
  return <><PageHead title="Results" note="How this did against made-up fraud, next to simpler setups." />{data ? <ResultsView data={data} /> : <NoResults />}</>;
}
