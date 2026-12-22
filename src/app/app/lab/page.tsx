import type { Metadata } from "next";
import { ATTACKS } from "@/server/attacks";
import { LabView } from "@/ui/lab/lab-view";

export const metadata: Metadata = { title: "Attack lab" };

export default async function Page({ searchParams }: PageProps<"/app/lab">) {
  const { run } = await searchParams;
  return <LabView attacks={ATTACKS} first={typeof run === "string" ? run : null} />;
}
