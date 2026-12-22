import { noTicketId } from "@/ui/lib/meta";
import type { LiveCall, LiveEvent } from "@/server/contracts";

/** The parts of the system, as they stand on the map. */
export type NodeId = "mail" | "reader" | "investigator" | "records" | "phone" | "seal" | "planner" | "person" | "gate" | "bank" | "reporter";

const NODE: Record<string, NodeId> = {
  read: "reader", story: "mail", investigate: "investigator", ruling: "seal", rule_skipped: "seal", plan: "planner", held: "planner", call: "phone", missing: "phone", arrived: "phone",
  needs_approval: "person", approved: "person", setting: "person", number_added: "person", ticket: "gate", gate: "gate", attack: "gate", paid: "bank", watch: "bank", recovery: "bank", summary: "reporter",
};
export const nodeOf = (e: LiveEvent): NodeId => NODE[e.type] ?? (e.actor === "person" ? "person" : "records");

/** What fills the big card while an event is on screen. */
export type SceneId = "mail" | "checks" | "think" | "ruling" | "plan" | "call" | "ticket" | "money" | "gate" | "unwind" | "person" | "note";
export function sceneOf(e: LiveEvent): SceneId {
  if (e.mail) return "mail";
  if (e.call) return "call";
  if (e.ruling) return "ruling";
  if (e.money) return "money";
  if (e.unwind) return "unwind";
  if (e.gate) return "gate";
  if (e.type.startsWith("check_") || e.type === "signal" || e.type === "stamp") return "checks";
  return ({ investigate: "think", plan: "plan", held: "plan", ticket: "ticket", needs_approval: "person", approved: "person", setting: "person" } as Record<string, SceneId>)[e.type] ?? "note";
}

/** What the notes say about an event while it is on screen. A call keeps its answer to itself until the end. */
export function noteOf(e: LiveEvent, now: boolean): string {
  if (e.call && now) return e.call.kind === "receipt" ? `Asking ${e.call.calleeName} if the money arrived` : `Calling ${e.call.calleeName}`;
  const attack = /^Attack lab: (.+)\. (Handled as expected|Not finished|Not as expected)$/.exec(e.title);
  return attack ? `${attack[1]}: ${attack[2] === "Handled as expected" ? "stopped" : attack[2].toLowerCase()}` : e.title;
}

export interface Line { us: boolean; text: string }
const first = (name: string) => name.split(" ")[0];
const dollars = (cents: number) => (cents / 100).toLocaleString("en-US", { style: "currency", currency: "USD" });

/** The words of a simulated call. They follow the answer in the journal and never add a fact of their own. */
export function transcript(c: LiveCall): Line[] {
  const hello = `Hi ${first(c.calleeName)}, this is ${first(c.callerName)} at Ridgeline Builders.`, us = (text: string): Line => ({ us: true, text }), them = (text: string): Line => ({ us: false, text });
  if (c.kind === "receipt") {
    const ask = us(`${hello} Did our ${dollars(c.amountCents)} arrive?`);
    return c.outcome === "confirmed" ? [ask, them("Yes, it came in. Thank you.")] : [ask, them("No. We were never paid for that bill."), us(c.last4 ? `We sent it to the account ending ${c.last4}.` : "Our records say it was sent."), them("That is not our account.")];
  }
  const ask = us(`${hello} ${{
    bill: "Did you send us this bill?", bank_change: "Did you ask us to pay you at a new bank?", contact_change: "Did you ask us to use new contact details for you?",
    new_vendor: "Did you ask to be set up as a vendor?", payroll_change: "Did you ask for your pay to go to a new account?",
  }[c.kind]}`);
  if (c.outcome === "no_answer") return [us("Calling."), them("No answer.")];
  const account = c.last4 && c.kind !== "contact_change" ? c.last4 : null;
  if (c.outcome === "denied") return [ask, them(c.kind === "bank_change" ? "No, we never changed banks." : "No, that was not me."), ...(account ? [us(`The request names an account ending ${account}.`), them("That one is not ours.")] : []), us("Thank you. We will stop it.")];
  return [ask, them(c.kind === "bank_change" ? "Yes, that is our new account." : "Yes, that was me."), ...(account ? [us(`The one ending ${account}?`), them("That is the one.")] : [])];
}

/** Milliseconds a call takes on screen: it rings, each line is said, and the answer lands. */
export const RING = 1300, PER_LINE = 1500;
export const callTime = (c: LiveCall) => RING + transcript(c).length * PER_LINE + 900;

/** How long one event stays, long enough to read its few words. */
const STAY: Partial<Record<SceneId, number>> = { mail: 3600, checks: 850, think: 1900, ruling: 2900, plan: 1900, ticket: 1700, money: 2600, gate: 2000, unwind: 4200, person: 1800, note: 1500 };
/** The first email plays in full. The ones after it follow the same path, so they run about three times as fast. */
const AGAIN = 0.32;
export function stay(events: LiveEvent[], i: number): number {
  const e = events[i];
  if (e.call) return callTime(e.call);
  const mails = events.slice(0, i + 1).filter((x) => x.type === "read" && x.mail).length;
  return (STAY[sceneOf(e)] ?? 1500) * (mails > 1 ? AGAIN : 1);
}

/** Puts an attack's calls before the line that sums the attack up. The two lists come from different tables. */
export function weave(events: LiveEvent[], gate: LiveEvent[], attacks: { id: string; name: string }[]): LiveEvent[] {
  const left = [...gate], out: LiveEvent[] = [];
  for (const e of events) {
    const name = e.type === "attack" ? attacks.find((a) => e.title.includes(`: ${a.name}. `))?.id : undefined;
    if (name) for (let i = 0; i < left.length;) if (left[i].gate?.attack === name) out.push(...left.splice(i, 1)); else i++;
    out.push(e);
  }
  return [...out, ...left];
}

/** What happened, for a line that already shows who did it: "Luis Ferreira" + "Called Dana", not the name twice. */
export function sayOf(e: LiveEvent): string {
  const title = noTicketId(e.title), name = e.person?.name;
  return name && title.startsWith(`${name} `) ? title[name.length + 1].toUpperCase() + title.slice(name.length + 2) : title;
}
