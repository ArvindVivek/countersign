import { Bot, ChevronRight, Lock, ScanText, ShieldCheck, Workflow, type LucideIcon } from "lucide-react";
import type { JournalEntry } from "@/core/types";
import type { PersonView } from "@/server/contracts";
import { Avatar } from "@/ui/kit/bits";
import { plural, time } from "@/ui/lib/format";

export const MACHINE: Record<string, { name: string; icon: LucideIcon }> = {
  reader: { name: "Reader", icon: ScanText }, planner: { name: "Planner", icon: Workflow }, code: { name: "Rules", icon: ShieldCheck },
  verifier: { name: "Verifier", icon: Lock }, swytchcode: { name: "Swytchcode", icon: Lock },
};
export const actorName = (id: string, people: PersonView[]) =>
  people.find((p) => p.id === id)?.name ?? MACHINE[id]?.name ?? (id.includes("per_") ? "A colleague" : id[0].toUpperCase() + id.slice(1).replace(/_/g, " "));

/** Some entries repeat the person's name at the start; the name is already beside them. */
export function titleOf(e: JournalEntry, people: PersonView[]) {
  const name = people.find((p) => p.id === e.actor)?.name;
  return name && e.title.startsWith(`${name} `) ? e.title[name.length + 1].toUpperCase() + e.title.slice(name.length + 2) : e.title;
}

export function ActorIcon({ id, people }: { id: string; people: PersonView[] }) {
  const p = people.find((x) => x.id === id);
  if (p) return <Avatar person={p} size={18} />;
  const Icon = MACHINE[id]?.icon ?? Bot;
  return <span className="grid size-[18px] shrink-0 place-items-center text-ink-3"><Icon size={14} /></span>;
}

const lower = (s: string, yes: boolean) => (yes ? s[0].toLowerCase() + s.slice(1) : s);
const Row = ({ e, people, human = people.some((p) => p.id === e.actor) }: { e: JournalEntry; people: PersonView[]; human?: boolean }) => (
  <div className="flex items-start gap-2.5 py-1">
    <span className="mt-px"><ActorIcon id={e.actor} people={people} /></span>
    <p className="min-w-0 flex-1 break-words"><span className="font-medium">{actorName(e.actor, people)}</span> <span className="text-ink-2">{lower(titleOf(e, people), human)}</span></p>
    <time className="shrink-0 text-xs leading-5 text-ink-3">{time(e.at)}</time>
  </div>
);

/** The verifier and the engine each write down the same event. The journal keeps both; a case needs one line. */
const TWICE: Record<string, string> = { ticket_approved: "approved", payment_sent: "paid", ticket_issued: "ticket" };
function once(entries: JournalEntry[]): JournalEntry[] {
  const left = new Map<string, number>();
  for (const e of entries) left.set(e.type, (left.get(e.type) ?? 0) + 1);
  return entries.filter((e) => {
    const n = left.get(TWICE[e.type]) ?? 0;
    if (n) left.set(TWICE[e.type], n - 1);
    return !n;
  });
}

/** People's steps stay visible. Runs of machine steps fold into one line. */
export function Timeline({ entries, people }: { entries: JournalEntry[]; people: PersonView[] }) {
  if (!entries.length) return <p className="text-ink-2">Nothing has happened yet.</p>;
  const groups: JournalEntry[][] = [];
  const human = (e: JournalEntry) => people.some((p) => p.id === e.actor);
  for (const e of once([...entries].sort((a, b) => a.seq - b.seq))) {
    const last = groups.at(-1);
    if (last && !human(e) && !human(last[0])) last.push(e); else groups.push([e]);
  }
  return (
    <div className="grid">
      {groups.map((g) => g.length < 3 ? g.map((e) => <Row key={e.id} e={e} people={people} />) : (
        <details key={g[0].id} className="group">
          <summary className="flex items-center gap-2.5 py-1 text-ink-2 hover:text-ink max-md:min-h-10">
            <span className="grid size-[18px] place-items-center text-ink-3"><ChevronRight size={14} className="transition-transform group-open:rotate-90" /></span>
            <span className="min-w-0 flex-1">{plural(g.length, "automatic step")}, ending with: {g.at(-1)!.title}</span><time className="shrink-0 text-xs text-ink-3">{time(g.at(-1)!.at)}</time>
          </summary>
          <div className="ml-[9px] border-l border-line pl-4">{g.map((e) => <Row key={e.id} e={e} people={people} />)}</div>
        </details>
      ))}
    </div>
  );
}
