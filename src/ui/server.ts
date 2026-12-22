import "server-only";
import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";
import { cache } from "react";
import { ATTACKS } from "@/server/attacks";
import { getCaseView, getShell, getStory, listCases, listPayments, listVendors } from "@/server/queries";
import { actingPersonId, currentWorkspaceId } from "@/server/workspace";
import { FINISHED_STATUS } from "@/ui/lib/meta";
import type { ShellData } from "@/ui/shell/context";

/** One read per request, shared by the shell and the page under it. */
export const workspace = cache(async (): Promise<string> => {
  await connection(); // the database driver reads the clock, which Next does not allow while it prerenders
  return (await currentWorkspaceId()) ?? redirect("/start");
});
export const cases = cache(async () => listCases(await workspace()));
export const vendors = cache(async () => listVendors(await workspace()));
export const payments = cache(async () => listPayments(await workspace()));

export async function shellData(): Promise<ShellData> {
  const ws = await workspace();
  const [shell, story, rows, names] = await Promise.all([getShell(ws, await actingPersonId()), getStory(ws), cases(), vendors()]);
  if (!shell) redirect("/start");
  return {
    shell, story,
    cases: rows.map((c) => ({ id: c.id, number: c.number, title: c.title, kind: c.kind, vendorName: c.vendorName, open: !FINISHED_STATUS.includes(c.status) })),
    vendors: names.map((v) => ({ id: v.id, name: v.name })),
    attacks: ATTACKS.map((a) => ({ id: a.id, name: a.name })),
  };
}

/** Accepts the number people see, or the id an action hands back. */
export async function caseBy(ref: string) {
  const ws = await workspace();
  const key = decodeURIComponent(ref);
  const row = (await cases()).find((c) => String(c.number) === key || c.id === key);
  return (row && (await getCaseView(ws, row.id, await actingPersonId()))) ?? notFound();
}
