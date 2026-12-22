import type { Metadata } from "next";
import { CaseDetail } from "@/ui/case/case-detail";
import { RequestsView } from "@/ui/requests/requests-view";
import { recentEvents } from "@/server/live";
import { caseBy, cases, payments, workspace } from "@/ui/server";

export const metadata: Metadata = { title: "Dashboard", description: "Bills and changes waiting for proof, and what each one needs next." };

export default async function Page({ searchParams }: PageProps<"/app">) {
  const { open, view } = await searchParams;
  const [rows, paid, recent] = await Promise.all([cases(), payments(), workspace().then(recentEvents)]);
  const number = view === "split" && rows.some((r) => String(r.number) === open) ? String(open) : null;
  return <RequestsView rows={rows} paid={paid} recent={recent} open={number ? Number(number) : null} pane={number && <Pane number={number} />} />;
}
async function Pane({ number }: { number: string }) {
  return <CaseDetail data={await caseBy(number)} pane />;
}
