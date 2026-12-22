import type { Metadata } from "next";
import { PageHead } from "@/ui/kit/page";
import { vendors } from "@/ui/server";
import { VendorList } from "@/ui/vendors/vendors";

export const metadata: Metadata = { title: "Vendors", description: "Who we pay, and whether we can trust the ways we reach them." };

export default async function Page() {
  return <><PageHead title="Vendors" note="Who we pay, and whether we can trust the ways we reach them." /><VendorList rows={await vendors()} /></>;
}
