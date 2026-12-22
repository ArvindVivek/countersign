"use client";
import { ChevronRight, Columns2, Filter, Inbox, Kanban, List } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState, useTransition, type ReactNode } from "react";
import type { RequestKind } from "@/core/types";
import type { CaseRow } from "@/server/contracts";
import { Avatar, Empty } from "@/ui/kit/bits";
import { buttonClass } from "@/ui/kit/button";
import { Menu, MenuContent, MenuItem, MenuLabel, MenuTrigger, Tip } from "@/ui/kit/overlay";
import { CaseSkeleton, PageHead } from "@/ui/kit/page";
import { age, cn, money, plural } from "@/ui/lib/format";
import { GROUPS, KIND, STATUS, TONE_TEXT, groupOf, rowLook, type GroupId } from "@/ui/lib/meta";
import { useWide } from "@/ui/lib/prefs";
import { useNow } from "@/ui/shell/context";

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
  const current = shown.some((r) => r.number === picked) ? picked : null;
  const select = (n: number) => { if (n !== picked) { setPicked(n); go({ open: String(n) }); } };
  const setView = (v: View) => {
    const n = v === "split" ? current ?? first?.number ?? null : null;
    setPicked(n);
    go({ view: v === "list" ? null : v, open: n ? String(n) : null });
  };
  const needs = rows.filter((r) => groupOf(r) === "needs");
  const waiting = needs.reduce((n, r) => n + r.amountCents, 0);

  return (
    <div className="flex h-full flex-col">
      <PageHead title={only ? "Needs you" : "Requests"} note={needs.length ? `${plural(needs.length, "request")} waiting for a person${waiting ? `, ${money(waiting)} in total` : ""}.` : "Nothing is waiting for a person."}>
        <div className="flex items-center gap-2">
          <Menu>
            <MenuTrigger className={buttonClass(kind || status ? "plain" : "quiet", "sm")}><Filter size={14} />{[kind && KIND[kind].plural, status && GROUPS.find((g) => g.id === status)!.label].filter(Boolean).join(", ") || "Filter"}</MenuTrigger>
            <MenuContent align="end">
              <MenuLabel>Type</MenuLabel>
              {(Object.keys(KIND) as RequestKind[]).map((k) => { const K = KIND[k]; return <MenuItem key={k} onSelect={() => go({ kind: kind === k ? null : k })} className={cn(kind === k && "bg-selected")}><K.icon size={14} />{K.plural}<span className="num ml-auto text-ink-3">{rows.filter((r) => r.kind === k).length}</span></MenuItem>; })}
              {!only && <><MenuLabel>Status</MenuLabel>{GROUPS.map((g) => <MenuItem key={g.id} onSelect={() => go({ status: status === g.id ? null : g.id })} className={cn(status === g.id && "bg-selected")}>{g.label}<span className="num ml-auto text-ink-3">{rows.filter((r) => groupOf(r) === g.id).length}</span></MenuItem>)}</>}
              {(kind || status) && <MenuItem onSelect={() => go({ kind: null, status: null })} className="text-accent-ink">Clear the filter</MenuItem>}
            </MenuContent>
          </Menu>
          <div role="group" aria-label="Layout" className="flex rounded-md border border-line-strong p-px">
            {VIEWS.map((v) => (
              <Tip key={v.id} text={v.label}><button aria-label={v.label} aria-pressed={view === v.id} onClick={() => setView(v.id)} className={cn("grid h-6 w-7 place-items-center rounded-sm text-ink-3 hover:text-ink max-md:size-10", view === v.id && "bg-selected text-ink", v.id === "split" && "max-[1179px]:hidden")}><v.icon size={14} /></button></Tip>
            ))}
          </div>
        </div>
      </PageHead>
      {!shown.length ? (
        <Empty icon={Inbox} title={only && !kind ? "You’re all caught up" : "No requests match"} action={<button className={buttonClass("plain")} onClick={() => go({ show: null, kind: null, status: null })}>Show all requests</button>}>{only && !kind ? "Nothing needs a call or an approval right now." : "Try a different type or status."}</Empty>
      ) : view === "board" ? <Board rows={shown} /> : view === "split" ? (
        <div className="grid min-h-0 flex-1 grid-cols-[minmax(340px,2fr)_minmax(0,3fr)]">
          <div className="quiet-scroll overflow-y-auto border-r border-line"><Groups rows={shown} compact picked={current} onPick={select} single={only} /></div>
          <div className="quiet-scroll overflow-y-auto" aria-live="polite">
            {current && current === open ? <Suspense key={current} fallback={<CaseSkeleton pane />}>{pane}</Suspense> : current ? <CaseSkeleton pane /> : <Empty icon={Inbox} title="Pick a request">Use J and K to move, and Enter to open the full page.</Empty>}
          </div>
        </div>
      ) : <Groups rows={shown} single={only} />}
    </div>
  );
}

function Groups({ rows, compact, picked, onPick, single }: { rows: CaseRow[]; compact?: boolean; picked?: number | null; onPick?: (n: number) => void; single?: boolean }) {
  const [closed, setClosed] = useState<GroupId[]>([]);
  const [all, setAll] = useState(false);
  return (
    <div className="@container">
      {GROUPS.filter((g) => !single || g.id === "needs").map((g) => {
        const mine = rows.filter((r) => groupOf(r) === g.id);
        if (!mine.length) return null;
        const isClosed = closed.includes(g.id);
        const cut = g.id === "done" && !all ? mine.slice(0, DONE_SHOWN) : mine;
        return (
          <section key={g.id} aria-label={g.label}>
            <h2 className="sticky top-0 z-10 border-b border-line bg-raised">
              <button aria-expanded={!isClosed} onClick={() => setClosed(isClosed ? closed.filter((x) => x !== g.id) : [...closed, g.id])} className="flex h-8 w-full items-center gap-2 px-4 text-left max-md:h-10 md:px-5">
                <ChevronRight size={14} className={cn("text-ink-3 transition-transform", !isClosed && "rotate-90")} /><span className="font-medium">{g.label}</span><span className="num text-ink-3">{mine.length}</span>
              </button>
            </h2>
            {!isClosed && <ul>{cut.map((r) => <RequestRow key={r.id} r={r} compact={compact} on={picked === r.number} onPick={onPick} />)}</ul>}
            {!isClosed && cut.length < mine.length && <button onClick={() => setAll(true)} className="h-9 w-full border-b border-line px-4 text-left text-ink-2 hover:bg-hover hover:text-ink max-md:h-10 md:px-12">Show all {mine.length}</button>}
          </section>
        );
      })}
    </div>
  );
}

function RequestRow({ r, compact, on, onPick }: { r: CaseRow; compact?: boolean; on?: boolean; onPick?: (n: number) => void }) {
  const now = useNow();
  const K = KIND[r.kind], R = rowLook(r), S = STATUS[r.status];
  const closed = groupOf(r) === "done";
  return (
    <li>
      <Link href={`/app/requests/${r.number}`} data-row={on ? "on" : ""} aria-current={on || undefined}
        onFocus={onPick && (() => onPick(r.number))}
        // A mouse click picks the row; Enter (detail 0) and double click open the page.
        onClick={onPick && ((e) => { if (e.detail === 1 && !e.metaKey && !e.ctrlKey) { e.preventDefault(); onPick(r.number); } })}
        className={cn("grid items-center gap-x-3 border-b border-line px-4 py-2 outline-offset-[-2px] hover:bg-hover focus-visible:bg-hover md:px-5", on && "bg-selected hover:bg-selected",
          compact ? "grid-cols-[16px_minmax(0,1fr)_auto]" : "grid-cols-[16px_minmax(0,1fr)_auto] @min-[820px]:grid-cols-[16px_36px_minmax(0,21fr)_minmax(0,10fr)_minmax(0,18fr)_92px_108px_36px_20px]")}>
        <Tip text={K.label}><K.icon size={16} className="text-ink-3 max-md:self-start max-md:mt-0.5" /></Tip>
        {compact ? <Stacked r={r} /> : (
          <>
            <span className="num hidden text-ink-3 @min-[820px]:block">{r.number}</span>
            <span className={cn("hidden truncate @min-[820px]:block", !closed && "font-medium")}>{r.title}</span>
            <span className="hidden truncate text-ink-2 @min-[820px]:block">{r.vendorName}</span>
            <span className={cn("hidden truncate @min-[820px]:block", closed ? "text-ink-3" : "text-ink-2")}>{closed ? S.label : r.nextStep}</span>
            <span className="contents @min-[820px]:hidden"><Stacked r={r} /></span>
            <span className="num hidden text-right @min-[820px]:block">{r.amountCents > 0 ? money(r.amountCents) : ""}</span>
            <span className={cn("hidden items-center gap-1.5 @min-[820px]:flex", TONE_TEXT[R.tone])}><R.icon size={14} />{R.label}</span>
            <span className="hidden text-right text-xs text-ink-3 @min-[820px]:block">{age(r.updatedAt, now)}</span>
            <span className="hidden @min-[820px]:block">{r.assignee && <Tip text={r.assignee.name}><span><Avatar person={r.assignee} /></span></Tip>}</span>
          </>
        )}
      </Link>
    </li>
  );
}

function Stacked({ r }: { r: CaseRow }) {
  const R = rowLook(r);
  return (
    <>
      <span className="min-w-0"><span className="block truncate font-medium">{r.title}</span><span className="block truncate text-ink-2">{groupOf(r) === "done" ? `${r.vendorName}. ${STATUS[r.status].label}` : r.nextStep}</span></span>
      <span className="grid justify-items-end"><span className="num">{r.amountCents > 0 ? money(r.amountCents) : ""}</span><span className={cn("flex items-center gap-1 text-xs", TONE_TEXT[R.tone])}><R.icon size={12} />{R.label}</span></span>
    </>
  );
}

function Board({ rows }: { rows: CaseRow[] }) {
  return (
    <div className="quiet-scroll grid min-h-0 flex-1 content-start bg-raised max-[1289px]:overflow-y-auto sm:max-[1289px]:grid-cols-2 min-[1290px]:grid-cols-4 min-[1290px]:content-stretch min-[1290px]:divide-x min-[1290px]:divide-line">
      {GROUPS.map((g) => {
        const mine = rows.filter((r) => groupOf(r) === g.id);
        return (
          <section key={g.id} aria-label={g.label} className="quiet-scroll min-w-0 px-2 pb-4 min-[1290px]:overflow-y-auto">
            <h2 className="sticky top-0 z-10 bg-raised px-1 py-2 font-medium">{g.label} <span className="num font-normal text-ink-3">{mine.length}</span></h2>
            {!mine.length && <p className="px-1 text-ink-3">{g.empty}</p>}
            <ul className="grid grid-cols-1 gap-1.5">{mine.slice(0, 20).map((r) => { const K = KIND[r.kind], R = rowLook(r); return (
              <li key={r.id}><Link data-row="" href={`/app/requests/${r.number}`} className="block rounded-md border border-line-strong bg-surface px-3 py-2 hover:border-ink-3">
                <span className="flex items-center gap-1.5 text-xs text-ink-3"><K.icon size={12} />{K.label} <span className="num">{r.number}</span><span className="num ml-auto text-ink">{r.amountCents > 0 ? money(r.amountCents) : ""}</span></span>
                <span className="mt-0.5 line-clamp-2 font-medium">{r.title}</span>
                <span className="mt-1 flex items-center justify-between gap-2"><span className={cn("flex items-center gap-1 text-xs", TONE_TEXT[R.tone])}><R.icon size={12} />{R.label}</span>{r.assignee && <Avatar person={r.assignee} size={18} />}</span>
              </Link></li>); })}</ul>
          </section>
        );
      })}
    </div>
  );
}
