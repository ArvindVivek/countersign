"use client";
import { Building2, Globe, Landmark, Mail, Phone, TriangleAlert, UserRound, Waypoints, type LucideIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import type { MapView as MapData } from "@/server/contracts";
import { Empty } from "@/ui/kit/bits";
import { cn, dayYear } from "@/ui/lib/format";
import { NODE_H, WIDTH, edgePath, layoutMap } from "./layout";
import { MapStack } from "./map-stack";

const ICON: Record<MapData["nodes"][number]["kind"], LucideIcon> = { vendor: Building2, employee: UserRound, account: Landmark, phone: Phone, mailbox: Mail, domain: Globe };
const HUE: Partial<Record<MapData["nodes"][number]["kind"], string>> = { phone: "text-phone", mailbox: "text-mailbox", employee: "text-employee" };
const STROKE = { ok: "stroke-line-strong", watch: "stroke-warn", bad: "stroke-bad" };
const BORDER = { ok: "border-line-strong", watch: "border-warn", bad: "border-bad" };

export function MapView({ map }: { map: MapData }) {
  const router = useRouter();
  const { spots, height } = useMemo(() => layoutMap(map), [map]);
  const [focus, setFocus] = useState<string[] | null>(null);
  const lit = useMemo(() => {
    if (!focus) return null;
    const on = new Set(focus);
    for (const e of map.edges) if (focus.includes(e.from) || focus.includes(e.to)) { on.add(e.from); on.add(e.to); }
    return on;
  }, [focus, map]);
  if (!spots.size) return <Empty icon={Waypoints} title="Nothing to connect yet">Vendors, contacts and accounts appear here as requests are handled.</Empty>;
  const lines = map.edges.flatMap((e, i) => { const a = spots.get(e.from), b = spots.get(e.to); return a && b ? [{ ...e, i, d: edgePath(a, b), a, b }] : []; })
    .sort((x, y) => Number(x.tone !== "ok") - Number(y.tone !== "ok"));
  const said = focus?.length === 1 ? lines.filter((l) => l.from === focus[0] || l.to === focus[0]) : [];

  return (
    <div className="grid min-[1440px]:grid-cols-[minmax(0,1fr)_264px]">
      <div className="@container min-w-0">
        <div className="@min-[928px]:hidden"><MapStack map={map} owners={[...spots.values()].filter((n) => n.kind === "vendor" || n.kind === "employee").sort((a, b) => a.y - b.y)} /></div>
        <div className="dots hidden min-h-full p-6 @min-[928px]:block">
        <ul aria-label="What the lines mean" className="mb-4 flex flex-wrap gap-x-6 gap-y-1 text-xs text-ink-2">{([["ok", "Confirmed"], ["watch", "Never confirmed"], ["bad", "Refused or no longer trusted"]] as const).map(([t, text]) => <li key={t} className="flex items-center gap-2"><svg width="24" height="6" aria-hidden><path d="M0 3h24" strokeWidth="1.75" strokeDasharray={t === "watch" ? "5 4" : undefined} className={STROKE[t]} /></svg>{text}</li>)}</ul>
        <div className="mb-2 grid text-xs text-ink-3" style={{ width: WIDTH, gridTemplateColumns: "192px 274px 232px 182px" }}><span>Web address</span><span>How we reach them</span><span>Vendor or employee</span><span>Where the money goes</span></div>
        <div className="relative" style={{ width: WIDTH, height }} onMouseLeave={() => setFocus(null)}>
          <svg width={WIDTH} height={height} className="absolute inset-0" aria-hidden>
            {lines.map((l) => <path key={l.i} d={l.d} fill="none" strokeWidth={l.tone === "ok" ? 1.25 : 1.75} strokeDasharray={l.tone === "watch" ? "5 4" : undefined} className={cn("transition-opacity duration-100", STROKE[l.tone], lit && !(lit.has(l.from) && lit.has(l.to) && (focus!.includes(l.from) || focus!.includes(l.to))) && "opacity-20")} />)}
          </svg>
          {[...spots.values()].map((n) => { const Icon = ICON[n.kind]; const body = (
            <><Icon size={14} className={cn("text-ink-3", HUE[n.kind])} /><span className="min-w-0 text-left leading-[15px]"><span className={cn("block truncate", n.kind === "vendor" && "font-medium")}>{n.label}</span><span className="block truncate text-xs leading-[14px] text-ink-3">{n.sub}</span></span></>);
            const cls = cn("absolute flex items-center gap-2 rounded-lg border bg-raised px-2.5 shadow-[inset_0_1px_0_var(--c-sheen)] transition-opacity duration-100 before:absolute before:inset-x-0 before:-inset-y-[3px]", BORDER[n.tone], lit && !lit.has(n.id) && "opacity-25", n.kind === "vendor" && "hover:bg-hover");
            const on = { onMouseEnter: () => setFocus([n.id]), onFocus: () => setFocus([n.id]), onBlur: () => setFocus(null), style: { left: n.x, top: n.y, width: n.w, height: NODE_H }, title: `${n.label}, ${n.sub}` };
            return n.kind === "vendor" ? <button key={n.id} {...on} onClick={() => router.push(`/app/vendors/${n.id}`)} className={cls}>{body}</button> : <div key={n.id} {...on} tabIndex={0} className={cls}>{body}</div>;
          })}
        </div>
        </div>
      </div>
      {/* Beside the map when there is room, else before it: what stands out comes first. */}
      <aside className="border-line px-4 py-5 max-[1439px]:order-first max-[1439px]:border-b md:px-6 min-[1440px]:border-l min-[1440px]:px-4">
        <div className="min-[1440px]:sticky min-[1440px]:top-5">
          <h2 className="text-base font-semibold">Worth a second look</h2>
          <p className="text-ink-3">These raise how much proof we ask for.</p>
          <ul className="mt-3 grid gap-3 md:max-[1439px]:grid-cols-3">
            {map.signals.map((s, i) => (
              <li key={i}><button onMouseEnter={() => setFocus(s.entityIds)} onMouseLeave={() => setFocus(null)} onFocus={() => setFocus(s.entityIds)} onBlur={() => setFocus(null)} className="card card-press flex w-full gap-2.5 p-3.5 text-left">
                <TriangleAlert size={14} className="mt-[3px] text-warn" /><span className="min-w-0"><span className="block font-medium">{s.label}</span><span className="block break-words text-ink-2">{s.detail}</span></span>
              </button></li>
            ))}
            {!map.signals.length && <li className="text-ink-2">Nothing stands out today.</li>}
          </ul>
          <div className="mt-5 min-h-28 border-t border-line pt-3 max-[1439px]:hidden" aria-live="polite">
            {said.length ? <ul className="grid grid-cols-1 gap-1">{said.slice(0, 7).map((l) => <li key={l.i} className="text-ink-2"><span className="text-ink">{l.a.label}</span> {l.label} <span className="text-ink">{l.b.label}</span> since {dayYear(l.since)}</li>)}</ul>
              : <p className="text-ink-2">Point at the map to see links.</p>}
          </div>
        </div>
      </aside>
    </div>
  );
}
