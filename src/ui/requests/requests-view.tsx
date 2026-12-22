"use client";
import { ArrowRight, Columns2, Filter, Inbox, Kanban, List, OctagonMinus, PhoneCall, ShieldAlert, UserRound } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState, useTransition, type ReactNode, useEffect } from "react";
import type { RequestKind } from "@/core/types";
import type { CaseRow } from "@/server/contracts";
import { Avatar, Empty, Pill, Segmented, Stat, Tile } from "@/ui/kit/bits";
import { buttonClass } from "@/ui/kit/button";
import { Menu, MenuContent, MenuItem, MenuLabel, MenuTrigger, Tip } from "@/ui/kit/overlay";
import { CaseSkeleton, ListCard, PageHead, Wrap } from "@/ui/kit/page";
import { SealMark } from "@/ui/kit/seal";
import { age, cn, dollars, money } from "@/ui/lib/format";
import { GROUPS, KIND, groupOf, rowLook, type GroupId } from "@/ui/lib/meta";
import { useWide } from "@/ui/lib/prefs";
import { useNow, useShell } from "@/ui/shell/context";

type View = "list" | "split" | "board";
const VIEWS: { id: View; label: string; icon: typeof List }[] = [{ id: "list", label: "List", icon: List }, { id: "split", label: "List and details", icon: Columns2 }, { id: "board", label: "Board", icon: Kanban }];
const DONE_SHOWN = 6;

export function RequestsView({ rows, pane, open }: { rows: CaseRow[]; pane: ReactNode; open: number | null }) {
  const params = useSearchParams();
  const router = useRouter();
  const wide = useWide("(min-width: 1180px)");
  const [, start] = useTransition();
  const only = params.get("show") === "needs";
  const kind = params.get("kind") as RequestKind | null;
  const status = params.get("status") as GroupId | null;
  const asked = (params.get("view") as View | null) ?? "list";
  const view: View = asked === "split" && !wide ? "list" : asked;
  const [picked, setPicked] = useState(open);

  const go = (patch: Record<string, string | null>) => {
    const q = new URLSearchParams(params);
    for (const [k, v] of Object.entries(patch)) if (v) q.set(k, v); else q.delete(k);
    start(() => router.replace(`/app${q.size ? `?${q}` : ""}`, { scroll: false }));
  };
  const shown = rows.filter((r) => (!kind || r.kind === kind) && (!status || groupOf(r) === status) && (!only || groupOf(r) === "needs"));
  const first = shown.find((r) => groupOf(r) === "needs") ?? shown[0];
  const current = [picked, open].find((n) => shown.some((r) => r.number === n)) ?? null;
  const select = (n: number) => { if (n !== picked) { setPicked(n); go({ open: String(n) }); } };
  const setView = (v: View) => {
    const n = v === "split" ? current ?? first?.number ?? null : null;
    setPicked(n);
    go({ view: v === "list" ? null : v, open: n ? String(n) : null });
  };
  // A link to the split view with nothing picked opens the first request, so half the screen is never empty.
  const fallback = view === "split" && !current ? first?.number : undefined;
  useEffect(() => {
    if (!fallback) return;
    const q = new URLSearchParams(params); q.set("open", String(fallback));
    router.replace(`/app?${q}`, { scroll: false });
  }, [fallback, params, router]);
  const filterName = [kind && KIND[kind].plural, status && GROUPS.find((g) => g.id === status)!.label].filter(Boolean).join(", ");

  return (
    <div className={cn("flex min-h-full flex-col", view === "split" && "h-full")}>
      <PageHead title={only ? "Needs you" : "Requests"}>
        <div className="flex items-center gap-2">
          <Menu>
            <MenuTrigger className={buttonClass(filterName ? "plain" : "quiet", "md")}><Filter size={14} />{filterName || "Filter"}</MenuTrigger>
            <MenuContent align="end">
              <MenuLabel>Type</MenuLabel>
              {(Object.keys(KIND) as RequestKind[]).map((k) => { const K = KIND[k]; return <MenuItem key={k} onSelect={() => go({ kind: kind === k ? null : k })} className={cn(kind === k && "bg-selected")}><K.icon size={14} />{K.plural}<span className="num ml-auto text-ink-3">{rows.filter((r) => r.kind === k).length}</span></MenuItem>; })}
              {!only && <><MenuLabel>Status</MenuLabel>{GROUPS.map((g) => <MenuItem key={g.id} onSelect={() => go({ status: status === g.id ? null : g.id })} className={cn(status === g.id && "bg-selected")}>{g.label}<span className="num ml-auto text-ink-3">{rows.filter((r) => groupOf(r) === g.id).length}</span></MenuItem>)}</>}
              {(kind || status) && <MenuItem onSelect={() => go({ kind: null, status: null })} className="text-accent-ink">Clear the filter</MenuItem>}
            </MenuContent>
          </Menu>
          <Segmented label="Layout" value={view} onChange={setView} options={VIEWS.map((v) => ({ id: v.id, name: v.label, label: <v.icon size={15} />, className: v.id === "split" ? "max-[1179px]:hidden" : undefined }))} />
        </div>
      </PageHead>
      {!shown.length ? (
        <Empty icon={Inbox} title={only && !kind ? "You’re all caught up" : "No requests match"} action={<button className={buttonClass("plain")} onClick={() => go({ show: null, kind: null, status: null })}>Show all requests</button>} />
      ) : view === "board" ? <Board rows={shown} /> : view === "split" ? (
        <div className="grid min-h-0 flex-1 grid-cols-[minmax(320px,2fr)_minmax(0,3fr)]">
          <div className="quiet-scroll overflow-y-auto border-r border-line p-3"><Groups rows={shown} picked={current} onPick={select} single={only} /></div>
          <div className="quiet-scroll overflow-y-auto" aria-live="polite">
            {current && current === open ? <Suspense key={current} fallback={<CaseSkeleton pane />}>{pane}</Suspense> : <CaseSkeleton pane />}
          </div>
        </div>
      ) : (
        <Wrap className="gap-7">
          {!only && !kind && !status && <Overview rows={rows} />}
          <NeedsYou rows={shown.filter((r) => groupOf(r) === "needs")} />
          {!only && <Groups rows={shown.filter((r) => groupOf(r) !== "needs")} />}
        </Wrap>
      )}
    </div>
  );
}

/** Three numbers, each drawn from the requests themselves. */
function Overview({ rows }: { rows: CaseRow[] }) {
  const { shell } = useShell();
  const sum = (list: CaseRow[]) => list.reduce((n, r) => n + r.amountCents, 0);
  // Only money we are really keeping back: not what is proven and waits for a person, and not what already left.
  const waiting = rows.filter((r) => groupOf(r) !== "done" && r.ruling !== "proven" && r.status !== "recovering");
  const cleared = rows.filter((r) => r.status === "done" && r.ruling === "proven" && r.amountCents > 0).reverse();
  const top = Math.max(1, ...cleared.map((r) => r.amountCents));
  return (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-[1fr_1.5fr_1fr]">
      <Stat label="Held until proven" value={dollars(sum(waiting))}><span className="max-sm:hidden"><SealMark ruling="not_proven" size={38} /></span></Stat>
      <Stat label="Proven and paid" value={dollars(sum(cleared))} className="max-lg:order-last max-lg:col-span-2">
        <span role="img" aria-label={`${cleared.length} paid bills`} className="flex h-11 min-w-0 flex-1 items-end justify-end gap-[3px]">
          {cleared.slice(-30).map((r) => <i key={r.id} className="w-[5px] shrink rounded-full bg-linear-to-t from-ok/25 to-ok" style={{ height: `${Math.max(14, (r.amountCents / top) * 100)}%` }} />)}
        </span>
      </Stat>
      <Stat label="Calls blocked" value={shell.counts.blocked}><OctagonMinus size={34} className={cn("max-sm:hidden", shell.counts.blocked ? "text-bad" : "text-ink-3")} /></Stat>
    </div>
  );
}

/** What is waiting for a person, as cards. Each says the one thing to do next. */
function NeedsYou({ rows }: { rows: CaseRow[] }) {
  const now = useNow();
  if (!rows.length) return null;
  return (
    <section aria-label="Needs you">
      <GroupTitle label="Needs you" count={rows.length} />
      <ul className={cn("grid grid-cols-1 gap-3 sm:grid-cols-2", rows.length % 3 !== 1 && "xl:grid-cols-3")}>
        {rows.map((r) => { const K = KIND[r.kind], R = rowLook(r), Next = r.status === "recovering" ? ShieldAlert : r.status === "needs_approval" ? UserRound : PhoneCall; return (
          <li key={r.id} className="min-w-0">
            <Link href={`/app/requests/${r.number}`} data-row="" className="card card-press group flex h-full min-h-[158px] flex-col p-4">
              <span className="flex items-center gap-2.5"><Tile icon={K.icon} /><span className="min-w-0 flex-1 truncate text-ink-3">{K.label}</span><span className="text-xs text-ink-3">{age(r.updatedAt, now)}</span><Pill tone={R.tone}><SealMark ruling={r.ruling} tone={R.tone} size={13} />{R.label}</Pill></span>
              <span className="mt-3 line-clamp-2 text-base font-medium text-pretty">{r.title}</span>
              <span className="mt-auto flex items-end justify-between gap-3 pt-3">
                <span className="flex min-w-0 items-center gap-1.5 text-ink-2"><Next size={14} className="text-ink-3" /><span className="line-clamp-2">{r.nextStep.replace(/\.$/, "")}</span></span>
                {r.amountCents > 0 ? <span className="text-lg font-semibold tracking-tight tabular-nums">{money(r.amountCents)}</span> : <ArrowRight size={16} className="text-ink-3 transition-transform group-hover:translate-x-0.5 group-hover:text-ink" />}
              </span>
            </Link>
          </li>); })}
      </ul>
    </section>
  );
}

const GroupTitle = ({ label, count }: { label: string; count: number }) => <h2 className="mb-2.5 flex items-center gap-2 px-1 font-medium">{label}<span className="text-ink-3 tabular-nums">{count}</span></h2>;

function Groups({ rows, picked, onPick, single }: { rows: CaseRow[]; picked?: number | null; onPick?: (n: number) => void; single?: boolean }) {
  const [all, setAll] = useState(false);
  return (
    <div className="grid grid-cols-1 gap-6">
      {GROUPS.filter((g) => !single || g.id === "needs").map((g) => {
        const mine = rows.filter((r) => groupOf(r) === g.id);
        if (!mine.length) return null;
        const cut = g.id === "done" && !all ? mine.slice(0, DONE_SHOWN) : mine;
        return (
          <section key={g.id} aria-label={g.label}>
            <GroupTitle label={g.label} count={mine.length} />
            <ListCard>
              <ul>{cut.map((r) => <RequestRow key={r.id} r={r} on={picked === r.number} onPick={onPick} />)}</ul>
              {cut.length < mine.length && <button onClick={() => setAll(true)} className="h-11 w-full border-t border-line px-4 text-center text-ink-3 hover:bg-hover hover:text-ink">Show all {mine.length}</button>}
            </ListCard>
          </section>
        );
      })}
    </div>
  );
}

function RequestRow({ r, on, onPick }: { r: CaseRow; on?: boolean; onPick?: (n: number) => void }) {
  const K = KIND[r.kind], R = rowLook(r);
  const closed = groupOf(r) === "done";
  return (
    <li>
      <Link href={`/app/requests/${r.number}`} data-row={on ? "on" : ""} aria-current={on || undefined}
        onFocus={onPick && (() => onPick(r.number))}
        // A mouse click picks the row; Enter (detail 0) and double click open the page.
        onClick={onPick && ((e) => { if (e.detail === 1 && !e.metaKey && !e.ctrlKey) { e.preventDefault(); onPick(r.number); } })}
        className={cn("flex min-h-13 items-center gap-3 border-b border-line px-4 py-2 outline-offset-[-2px] transition-colors hover:bg-hover focus-visible:bg-hover", on && "bg-selected hover:bg-selected")}>
        <Tip text={R.label}><span><SealMark ruling={r.ruling} tone={R.tone} size={18} /></span></Tip>
        <span className="min-w-0 flex-1"><span className={cn("block truncate", !closed && "font-medium")}>{r.title}</span>{!closed && <span className="block truncate text-xs text-ink-3">{r.nextStep}</span>}</span>
        <Tip text={K.label}><K.icon size={15} className="text-ink-3 max-sm:hidden" /></Tip>
        <span className="text-right tabular-nums sm:w-24">{r.amountCents > 0 ? money(r.amountCents) : ""}</span>
        {r.assignee && !onPick && <Tip text={r.assignee.name}><span className="max-sm:hidden"><Avatar person={r.assignee} size={22} /></span></Tip>}
      </Link>
    </li>
  );
}

function Board({ rows }: { rows: CaseRow[] }) {
  return (
    <div className="grid flex-1 content-start gap-3 p-4 sm:grid-cols-2 md:px-6 min-[1290px]:grid-cols-4">
      {GROUPS.map((g) => {
        const mine = rows.filter((r) => groupOf(r) === g.id);
        return (
          <section key={g.id} aria-label={g.label} className="min-w-0 rounded-xl border border-line bg-ink/2 p-2.5">
            <GroupTitle label={g.label} count={mine.length} />
            {!mine.length && <p className="px-1 text-ink-3">{g.empty}</p>}
            <ul className="grid grid-cols-1 gap-2">{mine.slice(0, 12).map((r) => { const K = KIND[r.kind], R = rowLook(r); return (
              <li key={r.id}><Link data-row="" href={`/app/requests/${r.number}`} className="card card-press block rounded-lg p-3">
                <span className="flex items-center gap-2 text-ink-3"><K.icon size={14} /><span className="flex-1 truncate text-xs">{K.label}</span><SealMark ruling={r.ruling} tone={R.tone} /></span>
                <span className="mt-1.5 line-clamp-2 font-medium">{r.title}</span>
                {r.amountCents > 0 && <span className="mt-1.5 block text-ink-2 tabular-nums">{money(r.amountCents)}</span>}
              </Link></li>); })}</ul>
          </section>
        );
      })}
    </div>
  );
}
