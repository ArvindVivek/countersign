import type { Metadata } from "next";
import { listPayments } from "@/server/queries";
import { PageHead } from "@/ui/kit/page";
import { PaymentList } from "@/ui/payments/payments";
import { workspace } from "@/ui/server";

export const metadata: Metadata = { title: "Payments", description: "Every payment we sent, and whether the vendor says it arrived." };

export default async function Page() {
  const rows = await listPayments(await workspace());
  return <><PageHead title="Payments" note="Every payment we sent, and whether the vendor says it arrived." /><PaymentList rows={rows} /></>;
}
