import { Ban, Building2, Check, ChevronRight, Globe, Landmark, Mail, Phone, Unlink, UserRound } from "lucide-react";
import Link from "next/link";
import type { MapView } from "@/server/contracts";
import { cn } from "@/ui/lib/format";

type Node = MapView["nodes"][number];
type Edge = MapView["edges"][number];
const ICON = { vendor: Building2, employee: UserRound, account: Landmark, phone: Phone, mailbox: Mail, domain: Globe };
const TONE = { ok: { icon: Check, cls: "text-ink-3" }, watch: { icon: Unlink, cls: "text-warn" }, bad: { icon: Ban, cls: "text-bad" } };
/** The map's line labels, reworded to stand alone at the end of a row. */
const SAYS: Record<string, string> = {
  "paid at": "Paid here", "was paid at": "Paid here before", "asked to be paid at": "Asked for, not proven", "refused account": "Refused", "refused, once on file": "Refused, was on file once",
  "confirmed contact": "Confirmed", "never confirmed": "Never confirmed", "no longer trusted": "No longer trusted",
};

/** The same connections as the drawn map, one block for each vendor or employee, for screens too narrow for the drawing. */
export function MapStack({ map, owners }: { map: MapView; owners: Node[] }) {
  const byId = new Map(map.nodes.map((n) => [n.id, n]));
  return (
    <ul className="grid gap-3 p-4 md:p-6">
      {owners.map((o) => {
        const mine = map.edges.filter((e) => e.from === o.id && byId.has(e.to));
        const accounts = mine.filter((e) => byId.get(e.to)!.kind === "account"), contacts = mine.filter((e) => !accounts.includes(e));
        const Icon = ICON[o.kind];
        const head = <><Icon size={16} className={o.kind === "employee" ? "text-employee" : "text-ink-3"} /><span className="min-w-0 flex-1 truncate"><span className="font-medium">{o.label}</span> <span className="text-ink-2">{o.sub}</span></span></>;
        return (
          <li key={o.id} className="card overflow-hidden">
            {o.kind === "vendor"
              ? <Link href={`/app/vendors/${o.id}`} data-row="" className="flex min-h-10 items-center gap-2 bg-raised px-4 outline-offset-[-2px] hover:bg-hover md:px-6">{head}<ChevronRight size={14} className="text-ink-3" /></Link>
              : <div className="flex min-h-10 items-center gap-2 bg-raised px-4 md:px-6">{head}</div>}
            <div className="grid gap-3 py-2.5 pr-4 pl-10 md:pr-6 md:pl-12">
              {([["How we reach them", contacts], ["Where the money goes", accounts]] as const).map(([title, list]) => list.length > 0 && (
                <div key={title} className="min-w-0">
                  <h3 className="text-xs text-ink-3">{title}</h3>
                  <ul className="mt-0.5 grid gap-1">{list.map((e) => <Row key={e.to} e={e} n={byId.get(e.to)!} owner={o} map={map} byId={byId} />)}</ul>
                </div>
              ))}
            </div>
          </li>
        );
      })}
    </ul>
  );
}

function Row({ e, n, owner, map, byId }: { e: Edge; n: Node; owner: Node; map: MapView; byId: Map<string, Node> }) {
  const t = TONE[e.tone], Icon = ICON[n.kind];
  const site = map.edges.find((x) => x.from === n.id && byId.get(x.to)?.kind === "domain");
  const others = map.edges.filter((x) => x.to === n.id && x.from !== owner.id).flatMap((x) => byId.get(x.from)?.label ?? []);
  return (
    <li className="flex flex-wrap items-start gap-x-3">
      <span className="flex min-w-0 flex-1 items-start gap-2">
        <Icon size={14} className={cn("mt-[3px]", n.kind === "phone" ? "text-phone" : n.kind === "mailbox" ? "text-mailbox" : "text-ink-3")} />
        <span className="min-w-0"><span className="block break-words">{n.label}</span><span className="block text-xs text-ink-3">{n.sub}</span></span>
      </span>
      <span className={cn("flex shrink-0 items-center gap-1 text-xs leading-5", t.cls)}><t.icon size={12} />{SAYS[e.label] ?? e.label}</span>
      {site && <span className="w-full pl-[22px] text-xs text-bad">Written from {byId.get(site.to)!.label}. That is not the vendor’s usual address.</span>}
      {others.length > 0 && <span className="w-full pl-[22px] text-xs text-ink-2">Also used by {others.join(" and ")}</span>}
    </li>
  );
}
