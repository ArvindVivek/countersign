"use client";
import { Building2, Link2, Snowflake, Unlink } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import type { VendorRow, VendorView } from "@/server/contracts";
import { Empty, Pill } from "@/ui/kit/bits";
import { cn, dayYear, dollars, initials, money, phone, plural } from "@/ui/lib/format";
import { useNow } from "@/ui/shell/context";

/** Two letters on a color of the vendor's own, so a row is found by eye. */
export function Monogram({ name, size = 40 }: { name: string; size?: number }) {
  const hue = [...name].reduce((n, c) => (n * 31 + c.charCodeAt(0)) % 360, 7);
  return <span aria-hidden className="grid shrink-0 place-items-center rounded-lg font-semibold text-white" style={{ width: size, height: size, fontSize: size * 0.34, background: `linear-gradient(145deg, oklch(0.56 0.09 ${hue}), oklch(0.36 0.07 ${(hue + 40) % 360}))` }}>{initials(name)}</span>;
}

export function VendorList({ rows }: { rows: VendorRow[] }) {
  if (!rows.length) return <Empty icon={Building2} title="No vendors yet">A vendor is added when its first request is proven.</Empty>;
  return (
    <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 min-[1360px]:grid-cols-3">{[...rows].sort((a, b) => Number(a.chainOk) - Number(b.chainOk) || a.name.localeCompare(b.name)).map((v) => (
      <li key={v.id} className="min-w-0"><Link href={`/app/vendors/${v.id}`} data-row="" className="card card-press flex h-full flex-col p-4">
        <span className="flex items-center gap-3"><Monogram name={v.name} /><span className="min-w-0 flex-1"><span className="line-clamp-2 text-base font-semibold">{v.name}</span><span className="block truncate text-ink-3">{v.trade}</span></span>{v.openCases > 0 && <Pill tone="idle">{v.openCases} open</Pill>}</span>
        <span className="mt-5 flex items-end justify-between gap-3">
          <span className="min-w-0"><span className="block text-lg font-semibold tracking-tight tabular-nums">{dollars(v.paidCents)}</span><span className="block truncate text-xs text-ink-3">{v.account ? `${v.account.last4} at ${v.account.bankName}` : "No account yet"}</span></span>
          {v.status === "frozen" ? <Pill tone="warn"><Snowflake size={12} />Frozen</Pill> : v.status === "pending" ? <Pill tone="idle">New</Pill> : v.chainOk ? <Pill tone="ok"><Link2 size={12} />Known</Pill> : <Pill tone="warn"><Unlink size={12} />Unconfirmed contact</Pill>}
        </span>
      </Link></li>))}</ul>
  );
}

const ACCOUNT: Record<string, string> = { on_file: "On file", proposed: "Asked for, not proven", rejected: "Rejected", revoked: "No longer trusted" };
export function AccountHistory({ accounts }: { accounts: VendorView["accounts"] }) {
  if (!accounts.length) return <p className="text-ink-2">No account has been proven yet.</p>;
  return <ul className="grid grid-cols-1 gap-1.5">{accounts.map((a) => (
    <li key={a.id} className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 sm:grid-cols-[minmax(0,2fr)_minmax(0,1.5fr)_minmax(0,2fr)]">
      <span className="min-w-0 break-words">{a.bankName} <span className="text-ink-2">ending</span> <span className="num">{a.last4}</span></span>
      <span className={a.state === "on_file" ? "text-ok" : a.state === "proposed" ? "text-warn" : "text-bad"}>{ACCOUNT[a.state]}</span>
      <span className="text-ink-2">Since {dayYear(a.since)}{a.timesPaid ? `, paid ${plural(a.timesPaid, "time")}` : ", never paid"}</span>
    </li>))}</ul>;
}

/** Facts keep their dates, so we can show what we believed on any day. */
export function BeliefSlider({ facts, accounts, contacts }: Pick<VendorView, "facts" | "accounts" | "contacts">) {
  const now = Date.parse(useNow());
  const start = Math.min(now - 86400_000, ...facts.map((f) => Date.parse(f.validFrom)));
  const days = Math.max(1, Math.ceil((now - start) / 86400_000));
  const [at, setAt] = useState(days);
  const when = at === days ? now : start + at * 86400_000;
  if (!facts.length) return <p className="text-ink-2">We have not proven anything about them yet.</p>;
  const factValue = (f: { key: string; value: string }) => {
    const a = accounts.find((x) => x.id === f.value), c = contacts.find((x) => x.id === f.value);
    return a ? `${a.bankName} ending ${a.last4}` : c ? `${c.label}, ${phone(c.value)}` : f.key.includes(".owes.") ? money(Number(f.value)) : f.value;
  };
  const held = facts.filter((f) => Date.parse(f.validFrom) <= when && (!f.validTo || Date.parse(f.validTo) > when));
  return (
    <div>
      <label className="flex flex-wrap items-center gap-x-4 gap-y-1">
        <span className="w-52">What we believed on <span className="font-medium">{at === days ? "today" : dayYear(new Date(when).toISOString())}</span></span>
        <input type="range" min={0} max={days} value={at} onChange={(e) => setAt(Number(e.target.value))} aria-valuetext={dayYear(new Date(when).toISOString())} className="h-6 min-w-48 flex-1 accent-(--c-accent-ink) max-md:h-10" />
      </label>
      <ul className="mt-2 grid min-h-24 content-start gap-1">
        {held.map((f) => <li key={f.id} className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 sm:grid-cols-[minmax(0,1.2fr)_minmax(0,2fr)_116px]"><span className="truncate text-ink-2">{factName(f.key)}</span><span className="min-w-0 break-words max-sm:order-3 max-sm:col-span-2">{factValue(f)}</span><span className={cn("text-right text-xs leading-5", f.state === "false" ? "text-bad" : "text-ink-3")}>{f.state === "false" ? "Turned out false" : `since ${dayYear(f.validFrom)}`}</span></li>)}
        {!held.length && <li className="text-ink-2">Nothing yet on that day.</li>}
      </ul>
    </div>
  );
}
const factName = (key: string) => {
  const part = key.slice(key.indexOf(".") + 1);
  if (part.startsWith("account")) return "Bank account";
  if (part.startsWith("contact")) return "Contact";
  if (part.startsWith("owes")) return `Work owed, ${part.slice(5).replace(/^.*ord_/, "PO-")}`;
  return `${part[0].toUpperCase()}${part.slice(1).split(/[=.]/)[0].replace(/_/g, " ")}`;
};
