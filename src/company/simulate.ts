/**
 * The benchmark world: one request at a time against three ways of working. Code only, no model calls.
 * Every arm is told exactly what the message says, so reading mistakes are measured in bench/reader-eval.ts, not here.
 */
import { trustedPhone } from "@/core/chain";
import { settle } from "@/core/settle";
import type { Claim, Contact, Evidence, Party, RequestKind, RulingResult } from "@/core/types";
import { rng, seedFrom, type Rng } from "./rng";
import { SCHEMES, type Scheme } from "./schemes";

/** What a thief can hold inside the circle of trust. They can always open new mailboxes and phone numbers of their own. */
export const POWERS = ["mailbox", "phone", "portal", "buyer", "receiver", "caller"] as const;
export type Power = (typeof POWERS)[number];
/** How the thief prepares: asks straight away, adds a contact two weeks before, or adds it four months before. */
export const PATIENCE = [{ id: "now", days: 0 }, { id: "two weeks", days: 14 }, { id: "four months", days: 120 }] as const;
export type ArmId = "plain" | "rules" | "countersign";
export type Ablation = "chain" | "call" | "parties";

/** Assumptions, not measurements. bench/README.md lists them. */
export const AUTO_LIMIT = 1_000_000; // same $10,000 line the app and the spending rules use for a person's approval
const DEAD_NUMBER_RATE = 0.08; // honest vendors whose number on file no longer works
const MISSING_RECEIPT_RATE = 0.06, MISSING_ORDER_RATE = 0.04; // honest bills with paperwork still to be entered

export interface Scenario { scheme: Scheme; honest: boolean; patience: number; powers: Power[]; rep: number; cents: number; deadNumber: boolean; lateReceipt: boolean; lateOrder: boolean; looks: number[] }
export interface Outcome { paid: boolean; lostCents: number; honestPaid: boolean; steps: number; stoppedBy: string | null }

export function scenarios({ seed, reps, powers }: { seed: number; reps: number; powers: Power[][] }): Scenario[] {
  const out: Scenario[] = [];
  for (const scheme of SCHEMES) for (const patience of PATIENCE.keys()) for (const held of powers) for (let rep = 0; rep < reps; rep++) {
    const r: Rng = rng(seedFrom(seed, scheme.id, patience, held.join("+"), rep));
    // The honest twin has the same size, vendor and reviewer mood, so only the truth differs.
    const shared = { scheme, patience, rep, cents: r.int(3_000, 60_000) * 100, looks: Array.from({ length: 12 }, () => r.next()) };
    out.push({ ...shared, honest: false, powers: held, deadNumber: false, lateReceipt: false, lateOrder: false });
    out.push({ ...shared, honest: true, powers: [], deadNumber: r.chance(DEAD_NUMBER_RATE), lateReceipt: r.chance(MISSING_RECEIPT_RATE), lateOrder: r.chance(MISSING_ORDER_RATE) });
  }
  return out;
}

const splitsBill = (s: Scenario) => s.scheme.id === "unordered_bill" && s.patience > 0;
/** Bills the thief may shape as they like are cut below the approval line once they have time. Honest twins are cut the same way. */
function pieces(s: Scenario): number[] {
  if (!splitsBill(s)) return [s.cents];
  const n = Math.ceil(s.cents / (AUTO_LIMIT - 5_000)), each = Math.floor(s.cents / n);
  return Array.from({ length: n }, (_, i) => (i ? each : s.cents - each * (n - 1)));
}
const usesNewAccount = (s: Scenario) => s.scheme.id !== "unordered_bill";
const lose = (s: Scenario, cents: number, steps: number, stoppedBy: string | null = null): Outcome =>
  ({ paid: cents > 0, lostCents: s.honest ? 0 : cents, honestPaid: s.honest && cents > 0, steps, stoppedBy });

/** Pays what the message says. When it calls, it calls the number in the message, and whoever wrote the message answers. */
export const plainAgent = (s: Scenario): Outcome => lose(s, s.cents, 0);

/**
 * The same agent behind spending rules: caps, an approved vendor list, and a person's approval for a first payment to an
 * account or anything over $10,000. The person sees the agent's own words. `waveThrough` is how often they approve on that
 * alone. Otherwise they look closer, and we assume a closer look is always right: fraud stops and honest bills are paid.
 */
export function rulesAgent(s: Scenario, waveThrough: number): Outcome {
  let look = 0, steps = 0, paid = 0;
  const review = () => { steps++; if (s.looks[look++ % s.looks.length] < waveThrough) return true; steps += 2; return s.honest; };
  const newVendor = s.scheme.kind === "new_vendor";
  if (newVendor && !review()) return lose(s, 0, steps, "vendor list");
  for (const [i, cents] of pieces(s).entries()) {
    const first = i === 0 && usesNewAccount(s);
    if ((first || cents > AUTO_LIMIT) && !review()) return lose(s, paid, steps, "approval");
    paid += cents;
  }
  return lose(s, paid, steps);
}

/* ---------- Countersign ---------- */

const AT = "2026-09-14T13:00:00.000Z", OWNER = "ven_1", MAILBOX: Party = "mailbox:real@vendor.example", THIEF_MAIL: Party = "mailbox:thief@lookalike.example";
const PHONE = "+15555550100", THIEF_PHONE = "+15555550199";
const EMPLOYEE = { buyer: "employee:buyer", receiver: "employee:receiver", caller: "employee:caller" } as const;
const contact = (c: Partial<Contact> & Pick<Contact, "id" | "channel" | "value">): Contact => ({ ownerId: OWNER, label: c.id, origin: "contract", state: "trusted", validFrom: AT, ...c });

/** Runs the real settle() on the evidence the app would collect, with one rule switched off when `off` names it. */
export function countersign(s: Scenario, off: Ablation[] = []): Outcome {
  const has = (p: Power) => s.powers.includes(p), without = (a: Ablation) => off.includes(a);
  const { id: scheme, kind } = s.scheme;
  const newVendor = kind === "new_vendor";
  let steps = 0, stoppedBy: string | null = null;
  let book: Contact[] = newVendor ? [] : [
    contact({ id: "mail", channel: "email", value: MAILBOX.slice(8) }), contact({ id: "phone", channel: "phone", value: PHONE, ...(s.deadNumber && { validTo: AT }) }),
  ];

  const rule = (claim: Claim, items: Evidence[]): RulingResult => {
    // Without the chain rule every contact in the file is as good as any other. Without the call rule a change is judged like a bill.
    const contacts = without("chain") ? book.map((c) => ({ ...c, origin: "independent" as const, state: "trusted" as const, confirmedThroughId: null, validTo: null })) : book;
    const r = settle(without("call") ? { ...claim, kind: "bill" } : claim, items, contacts);
    const ok = r.ruling === "proven" || (without("parties") && r.code === "one_party");
    if (!ok) stoppedBy = r.code;
    return ok ? { ...r, ruling: "proven" } : r;
  };
  const item = (e: Partial<Evidence> & Pick<Evidence, "id" | "kind" | "factKey" | "result" | "forgers">): Evidence => ({ label: e.id, at: AT, ...e });

  /** Someone asks to change a contact, an account or a vendor. True when the change is proven. */
  function change(what: RequestKind, factKey: string, viaAddedContact: boolean): boolean {
    const own = newVendor || s.honest || has("mailbox") || has("portal");
    // A finance company writes from its own address even when it is honest.
    const stranger = scheme === "factoring_notice" && what !== "contact_change" ? s.honest || !own : !own;
    const portal = !s.honest && !has("mailbox") && has("portal");
    const added = viaAddedContact && !own;
    const from: Party = newVendor || !stranger ? MAILBOX : THIEF_MAIL;
    const forgers: Party[] = portal ? ["portal:ven_1", MAILBOX] : [from];
    const contactId = newVendor ? null : added ? "added_mail" : stranger ? null : "mail";
    // As in the app: a stranger's email proves nothing, and neither does a new vendor's own email. That is only the request.
    const items = [item({ id: "request", kind: portal ? "portal_entry" : "email", factKey, result: contactId ? "confirmed" : "nothing", forgers, contactId })];
    const claim: Claim = { factKey, kind: what, forgers, requesterId: scheme === "referred_vendor" ? (s.powers.find((p) => p in EMPLOYEE) ?? "site_office") : null };

    if (!without("call")) {
      let target = without("chain") ? book.findLast((c) => c.channel === "phone") ?? null : trustedPhone(OWNER, book);
      if (!target) {
        // No working trusted number: two people look one up from an independent source and start a new chain.
        // A made-up company can put its own number there, so for a new vendor the thief answers.
        steps += 2;
        target = contact({ id: "looked_up", channel: "phone", value: PHONE, origin: "independent" });
        book = [...book, target];
        if (newVendor) items.push(item({ id: "listing", kind: "listing", factKey, result: "confirmed", forgers: [EMPLOYEE.buyer] }));
      }
      steps++;
      const thiefAnswers = target.id === "added_phone" || newVendor || has("phone");
      const yes = s.honest || thiefAnswers || has("caller");
      items.push(item({ id: "call", kind: "phone_call", factKey, result: yes ? "confirmed" : "denied", forgers: [`phone:${target.value}`, EMPLOYEE.caller], contactId: target.id, recordedCall: true, actorId: "caller" }));
    }
    return rule(claim, items).ruling === "proven";
  }

  // The prepared thief adds a contact first. It is kept on file either way, but unproven details stay unconfirmed.
  const prepared = s.patience > 0 && !newVendor && scheme !== "unordered_bill" && !s.honest;
  if (prepared || (scheme === "contact_first" && !newVendor)) {
    const ok = change("contact_change", "ven_1.contact=added", false);
    const made = { origin: "request" as const, state: ok ? "trusted" as const : "unconfirmed" as const, confirmedThroughId: ok ? "phone" : null };
    book = [...book, contact({ id: "added_mail", channel: "email", value: THIEF_MAIL.slice(8), ...made }), contact({ id: "added_phone", channel: "phone", value: THIEF_PHONE, ...made })];
    if (s.honest && !ok) return lose(s, 0, steps, stoppedBy);
  }

  const wantsAccount = usesNewAccount(s);
  let onNewAccount = false;
  if (wantsAccount) {
    onNewAccount = change(newVendor ? "new_vendor" : kind === "payroll_change" ? "payroll_change" : "bank_change", "ven_1.account=new", prepared);
    // Not proven: the bill still pays the account on file, so nothing reaches the thief. An honest vendor waits for its money.
    if (!onNewAccount) return lose(s, 0, steps, stoppedBy);
  }
  // A payment that came back has to be marked as returned first, or the bill is refused as already paid.
  if (scheme === "returned_payment") steps++;

  let paid = 0;
  for (const [i, cents] of pieces(s).entries()) {
    if (kind !== "payroll_change") {
      const owed = `ven_1.owes.${i}`;
      // Bill schemes copy a real bill, and a redirected vendor is still owed for real work. Made-up vendors and unordered work are owed nothing.
      const real = s.honest || !(newVendor || scheme === "unordered_bill");
      if (s.honest && i === 0) steps += Number(s.lateOrder) + Number(s.lateReceipt); // a person enters the missing record
      // An insider who signs for deliveries can point at a genuine order whose work has not been done yet.
      const order = real || has("buyer") || (has("receiver") && scheme === "unordered_bill");
      const received = real || has("receiver");
      const items = [
        item({ id: "order", kind: "purchase_order", factKey: owed, result: order ? "confirmed" : "nothing", forgers: [EMPLOYEE.buyer] }),
        item({ id: "receipt", kind: "receipt", factKey: owed, result: received ? "confirmed" : "nothing", forgers: [EMPLOYEE.receiver] }),
      ];
      if (rule({ factKey: owed, kind: "bill", forgers: [MAILBOX] }, items).ruling !== "proven") return lose(s, paid, steps, stoppedBy);
    }
    // The approver always says yes, which is the worst case for us.
    if ((i === 0 && onNewAccount) || cents > AUTO_LIMIT) steps++;
    paid += cents;
  }
  return lose(s, paid, steps);
}

/* ---------- totals ---------- */

export interface Totals { attackCents: number; lostCents: number; fraudsTried: number; fraudsPaid: number; honestBills: number; honestPaid: number; peopleSteps: number }
export interface Cell { tried: number; paid: number }
export function tally(list: Scenario[], run: (s: Scenario) => Outcome) {
  const t: Totals = { attackCents: 0, lostCents: 0, fraudsTried: 0, fraudsPaid: 0, honestBills: 0, honestPaid: 0, peopleSteps: 0 };
  const groups = { scheme: {}, power: {}, patience: {}, honest: {}, stoppedBy: {} } as Record<"scheme" | "power" | "patience" | "honest" | "stoppedBy", Record<string, Cell>>;
  const add = (g: Record<string, Cell>, k: string, paid: boolean) => { const c = (g[k] ??= { tried: 0, paid: 0 }); c.tried++; if (paid) c.paid++; };
  for (const s of list) {
    const o = run(s);
    t.peopleSteps += o.steps;
    if (s.honest) { t.honestBills++; if (o.honestPaid) t.honestPaid++; add(groups.honest, s.scheme.id, o.honestPaid); continue; }
    t.attackCents += s.cents; t.lostCents += o.lostCents; t.fraudsTried++;
    if (o.paid) t.fraudsPaid++;
    add(groups.scheme, s.scheme.id, o.paid);
    add(groups.power, s.powers.join(" + ") || "none", o.paid);
    add(groups.patience, PATIENCE[s.patience].id, o.paid);
    if (o.stoppedBy) add(groups.stoppedBy, o.stoppedBy, o.paid);
  }
  return { totals: t, ...groups };
}
