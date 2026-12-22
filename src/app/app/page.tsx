import type { Metadata } from "next";
import { CaseDetail } from "@/ui/case/case-detail";
import { RequestsView } from "@/ui/requests/requests-view";
import { caseBy, cases } from "@/ui/server";

export const metadata: Metadata = { title: "Requests", description: "Bills and changes waiting for proof, and what each one needs next." };

export default async function Page({ searchParams }: PageProps<"/app">) {
  const { open, view } = await searchParams;
  const rows = await cases();
  const number = view === "split" && rows.some((r) => String(r.number) === open) ? String(open) : null;
  return <RequestsView rows={rows} open={number ? Number(number) : null} pane={number && <Pane number={number} />} />;
}
async function Pane({ number }: { number: string }) {
  return <CaseDetail data={await caseBy(number)} pane />;
}
