import type { Metadata } from "next";
import { CaseDetail } from "@/ui/case/case-detail";
import { caseBy } from "@/ui/server";

export async function generateMetadata({ params }: PageProps<"/app/requests/[number]">): Promise<Metadata> {
  const { number } = await params;
  return { title: /^\d+$/.test(number) ? `Request ${number}` : "Request" };
}
export default async function Page({ params }: PageProps<"/app/requests/[number]">) {
  return <CaseDetail data={await caseBy((await params).number)} />;
}
