import { trustedPhone } from "@/core/chain";
import { partyKey, phoneParty } from "@/core/party";
import { claimParties, fewestForgers, needsTrustedCall } from "@/core/settle";
import type { Contact, Evidence, Party } from "@/core/types";
import type { CaseView } from "@/server/contracts";
import { phone, plural, word } from "@/ui/lib/format";
import { PARTY, partyKind, partyValue } from "@/ui/lib/meta";

export type BenchCase = Pick<CaseView, "claim" | "evidence" | "contacts" | "ruling" | "parties" | "callContact">;
export interface Lane { party: Party; key: string; name: string; kindLabel: string; asking: boolean; trusted: boolean }
export interface Placed { item: Evidence; from: number; span: number; row: number; also: string[]; slot: boolean }
export interface Bench { lanes: Lane[]; placed: Placed[]; rows: number; slotLane: number | null; slotFilled: boolean; slotContact: Contact | null }

const MAX_SEARCH = 7;

export function buildBench(c: BenchCase): Bench {
  const asking = new Set(claimParties(c.claim).map(partyKey));
  const names = new Map(c.parties.map((p) => [partyKey(p.party), p]));
  const contact = c.callContact ?? trustedPhone(c.claim.factKey.split(".")[0], c.contacts);
  const slotContact = needsTrustedCall(c.claim.kind) ? contact : null;
  const slotKey = slotContact ? phoneParty(slotContact.value) : null;

  const seen = new Map<string, Party>();
  for (const p of [...claimParties(c.claim), ...c.evidence.flatMap((e) => e.forgers)]) if (!seen.has(partyKey(p))) seen.set(partyKey(p), p);
  if (slotKey && !seen.has(slotKey)) seen.set(slotKey, slotKey as Party);

  const sets = c.evidence.map((e) => [...new Set(e.forgers.map(partyKey))]);
  const keys = bestOrder([...seen.keys()], sets, slotKey);
  const lanes = keys.map((key): Lane => {
    const party = seen.get(key)!;
    const known = names.get(key);
    return { party, key, name: known?.name ?? fallbackName(party), kindLabel: known?.kindLabel ?? PARTY[partyKind(party)].label, asking: asking.has(key), trusted: key === slotKey };
  });

  const slotLane = slotKey ? keys.indexOf(slotKey) : null;
  const isSlot = (e: Evidence) => !!slotKey && !!e.recordedCall && e.forgers.some((p) => partyKey(p) === slotKey);
  const depth = lanes.map(() => 0);
  const placed: Placed[] = [];
  // The call goes first, so its place on the bench is the same before and after it is filled.
  for (const item of [...c.evidence].sort((a, b) => Number(isSlot(b)) - Number(isSlot(a)))) {
    const at = [...new Set(item.forgers.map(partyKey))].map((k) => keys.indexOf(k)).sort((a, b) => a - b);
    if (!at.length) continue;
    const together = at[at.length - 1] - at[0] === at.length - 1;
    const span = together ? at.length : 1;
    const from = !together && isSlot(item) ? slotLane! : at[0];
    const row = Math.max(...depth.slice(from, from + span));
    for (let i = from; i < from + span; i++) depth[i] = row + 1;
    placed.push({ item, from, span, row, slot: isSlot(item), also: at.filter((i) => i < from || i >= from + span).map((i) => lanes[i].name) });
  }
  const slotFilled = placed.some((p) => p.slot);
  if (slotLane !== null && !slotFilled) {
    for (const p of placed) if (p.from <= slotLane && slotLane < p.from + p.span) p.row += 1;
    depth[slotLane] += 1;
  }
  return { lanes, placed, rows: Math.max(1, ...depth), slotLane, slotFilled, slotContact };
}

/** Puts parties that share an item side by side, so the item can span them. */
function bestOrder(keys: string[], sets: string[][], last: string | null): string[] {
  const start = last ? [...keys.filter((k) => k !== last), last] : keys;
  if (start.length > MAX_SEARCH) return start;
  const shared = sets.filter((s) => s.length > 1);
  let best = start, low = Infinity;
  const cost = (o: string[]) => {
    let c = 0;
    for (const s of shared) { const at = s.map((k) => o.indexOf(k)); c += (Math.max(...at) - Math.min(...at) + 1 - s.length) * 100; }
    return c + o.reduce((n, k, i) => n + Math.abs(start.indexOf(k) - i), 0);
  };
  const walk = (left: string[], done: string[]) => {
    if (!left.length) { const c = cost(done); if (c < low) { low = c; best = done; } return; }
    left.forEach((k, i) => walk([...left.slice(0, i), ...left.slice(i + 1)], [...done, k]));
  };
  walk(start, []);
  return best;
}

function fallbackName(p: Party): string {
  const v = partyValue(p);
  return { mailbox: v, phone: `Whoever answers ${phone(v)}`, portal: "The vendor portal login", employee: "One of our employees" }[partyKind(p)];
}

/** The count, in words. This sentence is the product's main point. */
export function headline(c: BenchCase, lanes: Lane[]): { lead: string; rest: string | null } {
  if (c.ruling.reason.startsWith("Not checked")) return { lead: "Nobody asked who could have faked this.", rest: "The rule was off, so it went ahead on the sender's word." };
  const yes = c.evidence.filter((e) => e.result === "confirmed" && e.factKey === c.claim.factKey);
  const nameOf = (p: Party) => lanes.find((l) => l.key === partyKey(p))?.name ?? "one party";
  const n = yes.length;
  const agree = n === 1 ? "One thing agrees." : `${word(n)} things agree.`;
  const no = c.evidence.find((e) => e.result === "denied" && c.ruling.counted.includes(e.id));
  if (no) return { lead: "A source we trust said no.", rest: n ? `That outweighs the ${n === 1 ? "one thing that agrees" : `${word(n).toLowerCase()} things that agree`}.` : null };
  if (!n) return { lead: "Nothing agrees with this request yet.", rest: null };
  const all = fewestForgers(yes);
  const counts = yes.some((e) => c.ruling.counted.includes(e.id));
  if (all.count <= 1) {
    const who = all.group[0] ? inLine(nameOf(all.group[0])) : "one party";
    return {
      lead: n === 1 ? `One thing agrees, and ${who} could have faked it.` : `${agree} ${n === 2 ? "Both" : "They all"} come from ${who}, so that counts as one.`,
      rest: counts ? null : "We never confirmed that contact, so for now it counts as none.",
    };
  }
  if (!counts) return { lead: `${agree} None of them count.`, rest: `They came from ${all.group.map((p) => inLine(nameOf(p))).join(" and ")}, and we never confirmed either one.` };
  if (c.ruling.ruling === "proven") return { lead: agree, rest: `At least ${word(c.ruling.fewestForgers).toLowerCase()} separate parties would have to lie together to fake them.` };
  return { lead: agree, rest: `They trace back to ${plural(c.ruling.fewestForgers, "separate party", "separate parties")} we can count.` };
}
export const inLine = (name: string) => (/^(Whoever|One of|The) /.test(name) ? name[0].toLowerCase() + name.slice(1) : name);
