import type { Metadata } from "next";
import { CaseDetail } from "@/ui/case/case-detail";
import { caseBy, cases } from "@/ui/server";

export async function generateMetadata({ params }: PageProps<"/app/requests/[number]">): Promise<Metadata> {
  const { number } = await params;
  const row = (await cases()).find((c) => String(c.number) === number || c.id === decodeURIComponent(number));
  return { title: row ? `${row.number} ${row.title}` : "Request", description: "Who could have faked this request, and what is still missing." };
}
export default async function Page({ params }: PageProps<"/app/requests/[number]">) {
  return <CaseDetail data={await caseBy((await params).number)} />;
}
