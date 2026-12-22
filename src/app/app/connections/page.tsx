import type { Metadata } from "next";
import { getMap } from "@/server/queries";
import { PageHead } from "@/ui/kit/page";
import { MapView } from "@/ui/map/map-view";
import { workspace } from "@/ui/server";

export const metadata: Metadata = { title: "Connections" };

export default async function Page() {
  return <><PageHead title="Connections" note="How every vendor, phone, mailbox and bank account ties together. Point at one to see its links." /><MapView map={await getMap(await workspace())} /></>;
}
