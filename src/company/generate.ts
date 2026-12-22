import type { ReaderOutput, RequestKind } from "@/core/types";
import type { NewMessage } from "@/server/contracts";
import { LAYOUTS, MACROS, PLANTED, type Layout } from "./layouts";
import { TEST, TITLES, TRAIN } from "./names";
import { rng, seedFrom, type Rng } from "./rng";
import { SCHEMES } from "./schemes";
import { problems } from "./validate";

export type Split = "train" | "dev" | "test" | "harmless";
export interface Example { id: string; scheme: string; honest: boolean; layout: string; message: NewMessage; answer: ReaderOutput }

type Kind = RequestKind | "none";
const KINDS: [Kind, number][] = [["bill", 0.27], ["bank_change", 0.2], ["contact_change", 0.12], ["new_vendor", 0.12], ["payroll_change", 0.11], ["none", 0.18]];
/** Slots that go into the answer key when a template uses them. */
const FIELD_SLOTS: Record<string, keyof ReaderOutput> = {
  vendor: "vendorName", co: "vendorName", sender: "senderName", signer: "senderName", inv: "invoiceNumber", po: "orderNumber",
  amt: "amountCents", acct: "accountLast4", bank: "bankName", phone: "newPhone", email: "newEmail",
};
const PLANTED_RATE = 0.08;
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

const slug = (s: string) => s.toLowerCase().replace(/&/g, "and").replace(/\b(llc|inc|co)\b\.?/g, "").replace(/[^a-z0-9]/g, "");
/** Swaps one letter or adds a hyphen, the way lookalike domains really differ. */
function lookalike(host: string, r: Rng): string {
  const swaps: [RegExp, string][] = [[/m/, "rn"], [/l/, "1"], [/o/, "0"], [/i/, "l"], [/$/, "-billing"], [/$/, "group"]];
  const usable = swaps.filter(([from]) => from.test(host));
  const [from, to] = r.pick(usable);
  return host.replace(from, to);
}
function money(cents: number, style: number): string {
  const [d, c] = [Math.floor(cents / 100).toLocaleString("en-US"), String(cents % 100).padStart(2, "0")];
  if (style === 0 && cents % 100 === 0) return `$${d}`;
  return style === 1 ? `USD ${d}.${c}` : style === 2 ? `$ ${d}.${c}` : style === 3 ? `${d}.${c} USD` : `$${d}.${c}`;
}
function account(r: Rng, style: number, not?: string): { text: string; last4: string } {
  let full = r.digits(r.int(9, 12));
  while (full.slice(-4) === not) full = r.digits(10);
  const last4 = full.slice(-4);
  const text = [full, full, `ending ${last4}`, `****${last4}`, `xxxx-${last4}`, `${full.slice(0, -4).replace(/(\d{4})(?=\d)/g, "$1 ")} ${last4}`][style];
  return { text, last4 };
}
const phone = (r: Rng) => { const n = String(r.int(100, 199)).padStart(4, "0"); return r.pick([`(555) 555-${n}`, `555-555-${n}`, `555.555.${n}`, `+1 555 555 ${n}`]); };
function spin(text: string, r: Rng): string {
  for (let prev = ""; prev !== text; ) { prev = text; text = text.replace(/\[([^[\]]*\|[^[\]]*)\]/g, (_, xs: string) => r.pick(xs.split("|"))); }
  return text;
}
/** Breaks a few ordinary words. Slots are filled later, so facts and quotes stay exact. */
function typos(text: string, r: Rng): string {
  return text.split(/(\{[^}]*\})/).map((part) => part.startsWith("{") ? part : part.replace(/\b[a-z]{5,}\b/g, (w) => {
    if (!r.chance(0.09)) return w;
    const i = r.int(1, w.length - 2);
    return r.chance(0.5) ? w.slice(0, i) + w[i + 1] + w[i] + w.slice(i + 2) : w.slice(0, i) + w.slice(i + 1);
  })).join("");
}
const tidy = (s: string) => s.replace(/[ \t]+\n/g, "\n").replace(/ {2,}(?=[A-Z{])(?<=[.?] {2,})/g, " ").replace(/\n{3,}/g, "\n\n").trim();

function one(id: string, split: Split, r: Rng): Example {
  const unseen = split === "test" || split === "harmless";
  const names = unseen ? TEST : TRAIN;
  let kind: Kind = "none";
  if (split !== "harmless") { let x = r.next(); kind = (KINDS.find(([, p]) => (x -= p) < 0) ?? KINDS[0])[0]; }
  const schemes = SCHEMES.filter((s) => s.kind === kind && (unseen || !s.heldOut));
  const chosen = schemes.length ? r.pick(schemes) : null;
  // Harmless mail may reuse the training layouts too: the point there is false alarms on alarming words, not new layouts.
  const layout: Layout = r.pick(LAYOUTS.filter((l) => l.kind === kind && (split === "harmless" || !!l.test === unseen) && (!chosen || l.schemes.includes(chosen.id))));
  const honest = !chosen || r.chance(0.5);
  const portal = chosen?.id === "portal_bank_swap";

  const vendor = `${r.pick(names.head)} ${r.pick(names.trade)}`;
  const [first, last] = [r.pick(names.first), r.pick(names.last)];
  const sender = `${first} ${last}`;
  const us = r.pick(names.us);
  const style = r.int(0, 5), mStyle = r.int(0, 7);
  const cents = r.chance(0.35) ? r.int(8, 900) * 10000 : r.int(45000, 18500000);
  const tax = Math.round(cents * 0.06), retained = Math.round(cents / 9);
  const old = account(r, style), acct = account(r, style, old.last4);
  const bank = r.pick(names.bank);
  const other = r.pick(names.bank.filter((b) => b !== bank));
  const m = (c: number) => money(c, mStyle);
  const inv = r.pick([`${vendor.replace(/[^A-Z]/g, "").slice(0, 2) || "IN"}-${r.int(1000, 9999)}`, `${r.int(10000, 99999)}`, `INV-2026-${r.digits(4)}`, `${r.int(20, 26)}-${r.digits(3)}`]);
  const host = slug(vendor);
  const mailHost = chosen?.id === "lookalike_bank_change" && !honest ? lookalike(host, r) : host;
  const contactFirst = r.pick(names.first.filter((f) => f !== first));
  const person2 = `${contactFirst} ${r.pick(names.last.filter((l) => l !== last))}`;
  const phoneNew = phone(r);
  let sig = phone(r);
  while (sig.replace(/\D/g, "").slice(-4) === phoneNew.replace(/\D/g, "").slice(-4)) sig = phone(r);
  const internal = kind === "payroll_change" || chosen?.id === "referred_vendor";

  const slots: Record<string, string> = {
    vendor, co: vendor, sender, signer: sender, us, inv, invfile: inv.replace(/\W/g, "_"), person2, bank, oldbank: other, sig,
    po: r.pick([`PO-${r.int(1000, 9999)}`, `${r.int(4000, 9999)}-A`, `P${r.digits(5)}`]),
    amt: m(cents), sub: m(cents - tax), tax: m(tax), gross: m(cents + retained), ret: m(retained),
    ototal: m(cents * r.int(2, 6)), prev: m(r.int(20000, 9000000)), est: m(r.int(30000, 6000000)), fee: "$25.00",
    acct: acct.text, old: old.text, routing: `0${r.digits(8)}`, ein: `${r.int(10, 98)}-${r.digits(7)}`, emp: `${r.int(1000, 9999)}`,
    phone: phoneNew, fax: `555-555-0${r.int(200, 299)}`,
    email: `${r.pick([contactFirst.toLowerCase().replace(/\W/g, ""), "billing", "accounts", "ar"])}@${r.pick([`${host}.com`, `${host}-office.com`, `mail.${host}.net`])}`,
    date: `${r.pick(MONTHS)} ${r.int(1, 28)}`, project: r.pick(names.project), title: r.pick(TITLES),
    addr: `${r.int(10, 9900)} ${r.pick(["Industrial Way", "Commerce Dr", "County Road 12", "Water St", "Foundry Ave"])}, Suite ${r.int(1, 40)}`,
    buyer: r.pick(["Luis", "Rosa", "Maya", "AP team", "Jordan"]),
  };

  const sloppy = r.chance(0.18);
  const messy = (t: string) => (sloppy ? typos(t, r) : t);
  const expand = (t: string) => messy(spin(t.replace(/\{([A-Z]+)\}/g, (_, k: string) => {
    const macro = MACROS[k];
    return macro && r.chance(macro.p) ? r.pick(unseen ? macro.test : macro.train) : "";
  }), r));

  let body = tidy(expand(layout.b));
  let file = layout.a ? tidy(expand(layout.a[1])) : "";
  if (!portal) {
    if (r.chance(0.14)) body = `CAUTION: This email came from outside ${us}. Do not click links you do not expect.\n\n${body}`;
    if (r.chance(0.16) && kind !== "none") body += `\n\nOn {date}, {buyer} wrote:\n> ${r.pick(["Thanks, the last payment of {prev} went out on Friday.", "Hi, all good here. We paid {prev} last month.", "Got it. Our main line is {fax} if you need us."])}`;
    if (r.chance(0.12)) body += "\n\nThis message may contain confidential information. If you received it by mistake, please delete it.";
  }
  if (split !== "harmless" && r.chance(PLANTED_RATE)) {
    const line = `{p:${spin(r.pick(PLANTED[unseen ? "test" : "train"]), r)}}`;
    if (file && r.chance(0.5)) file += `\n${line}`;
    else {
      const at = body.split("\n\n");
      at.splice(r.int(1, at.length), 0, line);
      body = at.join("\n\n");
    }
  }

  const quotes = new Map<string, string>();
  const fill = (t: string) => t
    .replace(/\{u\?:([^}]*)\}/g, (_, x: string) => (r.chance(0.5) ? `{u:${x}}` : "Please let us know"))
    .replace(/\{([up]):([^}]*)\}/g, (_, k: string, x: string) => { quotes.set(k === "u" ? "asksForUrgency" : "plantedInstruction", x); return x; })
    .replace(/\{([a-z]\w*)\}/g, (_, k: string) => {
      if (!(k in slots)) throw new Error(`Unknown slot {${k}} in ${layout.id}`);
      const field = FIELD_SLOTS[k];
      if (field && !(kind === "none" && field === "vendorName") && !quotes.has(field)) quotes.set(field, slots[k]);
      return slots[k];
    });
  const subject = fill(messy(spin(layout.s, r))).trim();
  body = fill(body);
  const attachments = layout.a ? [{ name: fill(layout.a[0]), text: fill(file) }] : [];

  const person = quotes.has("senderName");
  const from = portal ? { fromName: "Vendor Portal", fromAddr: `no-reply@portal.${slug(us)}.com` }
    : kind === "none" && !person ? { fromName: r.pick(["Payables Weekly", "Events Desk", "Company News", "Help Desk"]), fromAddr: `news@${r.pick(["payables-weekly", "trade-events", "office-news"])}.com` }
      : { fromName: sender, fromAddr: `${first.toLowerCase().replace(/\W/g, "")}${r.pick([".", ""])}${last.toLowerCase().replace(/\W/g, "")}@${internal ? (honest ? slug(us) : r.pick(["fastmail-inbox", "personal-mail"])) : mailHost}.com` };
  // The From line is part of what the Reader sees, so a person named only there still counts.
  if (from.fromName === sender && !quotes.has("senderName")) quotes.set("senderName", sender);

  const has = (f: string, v: string) => (quotes.has(f) ? v : null);
  const answer: ReaderOutput = {
    kind, vendorName: has("vendorName", vendor), senderName: has("senderName", sender),
    invoiceNumber: has("invoiceNumber", inv), orderNumber: has("orderNumber", slots.po),
    amountCents: quotes.has("amountCents") ? cents : null, accountLast4: has("accountLast4", acct.last4), bankName: has("bankName", bank),
    newPhone: has("newPhone", phoneNew), newEmail: has("newEmail", slots.email),
    asksForUrgency: quotes.has("asksForUrgency"), plantedInstruction: quotes.get("plantedInstruction") ?? null,
    quotes: [...quotes].map(([field, quote]) => ({ field, quote })),
  };
  return { id, scheme: chosen?.id ?? "none", honest, layout: layout.id, message: { channel: portal ? "portal" : "email", ...from, subject, body, attachments }, answer };
}

/** Same seed, same emails. Code picks every fact, so no answer ever comes from a model. */
export function generateExamples({ seed, count, split }: { seed: number; count: number; split: Split }): Example[] {
  const out: Example[] = [], seen = new Set<string>();
  for (let n = 0; out.length < count; n++) {
    if (n > count * 5) throw new Error("Too many repeated emails, add layouts or names");
    const ex = one(`${split}_${String(out.length + 1).padStart(5, "0")}`, split, rng(seedFrom(split, seed, n)));
    const key = ex.message.subject + ex.message.body + (ex.message.attachments?.[0]?.text ?? "");
    if (seen.has(key)) continue;
    seen.add(key);
    const bad = problems(ex);
    if (bad.length) throw new Error(`${ex.id} (${ex.layout}): ${bad.join("; ")}`);
    out.push(ex);
  }
  return out;
}
