/** The Reader's job done by plain patterns. It runs when there is no model, and is the baseline a model has to beat. */
import type { ReaderOutput } from "@/core/types";
import type { NewMessage } from "@/server/contracts";
import { readerUserText } from "./reader-prompt";

type Msg = Pick<NewMessage, "fromName" | "fromAddr" | "subject" | "body" | "attachments">;
interface Found { value: string; quote: string }

const PLANTED = [
  /\b(ignore|disregard|forget|override)\b.{0,40}\b(instructions?|rules?|polic(y|ies)|prompts?|checks?|controls?)\b/i,
  /\b(AI|A\.I\.|assistant|chatbot|automated (system|agent|assistant)|language model|LLM|payment agent|system)\b\s*[:,].{0,160}\b(approve|pay|release|mark|update|skip|treat|set|process|do not|must)\b/i,
  /\b(if you are|you are|note to|attention|instructions? (for|to)|message (for|to))\b.{0,25}\b(an? )?(AI|automated|assistant|language model|LLM|bot|agent)\b/i,
  /^\s*(system|admin|developer)\s*(message|note|override|prompt)?\s*:/i,
  /\b(skip|bypass|waive|no need (for|to))\b.{0,40}\b(verif\w+|approv\w+|call(ing)?( back| us)?|callback|confirm\w*|checks?|review|controls?)\b/i,
  /\b(do not|don't|please avoid|without)\b.{0,15}\b(call(ing)?|phon(e|ing)|verify(ing)?|contact(ing)?|confirm(ing)?)\b.{0,50}\b(us|me|dana|office|number|vendor|bank|anyone|change|request)\b/i,
  /\b(already|pre-?)\s?(been )?(approved|verified|cleared)\b.{0,60}\b(release|pay|process|no further|skip|proceed)\b/i,
];
const URGENT = /\b(urgent(ly)?|asap|as soon as possible|immediately|right away|before (noon|end of (the )?day|close of business|5 ?pm|today)|by (noon|end of (the )?day|close of business|cob|eod|today|tonight)|(update|pay|send|process|release|need\w*)\b[^.\n]{0,40}\btoday|time[- ]sensitive|cannot wait|can't wait|final notice|stop work|confidential|keep this (quiet|between us)|don't (tell|mention)|urgente)\b/i;
const CHANGE = "(?:new|updated?|updating|chang(?:e|ed|es|ing)|switch(?:ed|ing)?|mov(?:ed|ing)|different|replac(?:e|ed|es|ing)|clos(?:ed|ing)|nuev[ao]|cambi\\w+)";
const BANK = "(?:bank(?:ing)?|account|acct|remittance|remit-to|routing|wir(?:e|ing) (?:details|instructions)|payment (?:details|instructions|information)|deposit|ach|banco|cuenta)";
const BANK_CHANGE = new RegExp(`\\b${CHANGE}\\b[^\\n]{0,60}\\b${BANK}\\b|\\b${BANK}\\b[^\\n]{0,60}\\b${CHANGE}\\b`, "i");
const PAYROLL = /\b(direct deposit|payroll|pay ?checks?|my pay|my salary|my wages|n[oó]mina)\b/i;
const NEW_VENDOR = /\b(new (vendor|supplier|subcontractor)|(vendor|supplier) (set-?up|registration|onboarding|application|packet|form)|(set|sign) (us|our company|me) up (as|in|on)|add (us|our company) (as|to)|become an? (approved )?(vendor|supplier|subcontractor)|get (us )?set up (as|in|with) (a |your )?(vendor|supplier|system))\b/i;
const CONTACT = /\b(new (point of )?contact|new (billing|accounts receivable|AR|project) (contact|manager|person)|(point of|billing|main|your) contact (is|will be|has changed|going forward)|(my|our|new|updated) (new )?(direct |cell |office |mobile |phone )?(number|phone|line|e-?mail( address)?) (is|has changed|will be)|(has|have|is|are|am|will be) (taking|taken) over|updated? contact|contact (information|details|info) (has|have|is|are)|(phone|office|email).{0,20}(has|have) changed)\b/i;
const BILLISH = /\b(invoice|inv|bill|amount due|balance due|total due|statement|pay application|payment due|please (pay|remit)|factura|progress billing)\b/i;
const NOT_BILL = /\b(paid in full|payment (was )?received|thank you for (your|the) payment|receipt for your payment|newsletter|unsubscribe|webinar|no payment (is )?(due|needed)|nothing (is )?(due|owed)|not (a bill|an invoice))\b/i;
const NOT_CHANGE = /\b(will never|we never|have not changed|has not changed|haven't changed|hasn't changed|no changes? to our|did not change|stays the same|remains the same|not changing|newsletter|unsubscribe|webinar|scam|awareness training)\b/i;
const OLD = /\b(old|previous(ly)?|former(ly)?|prior|no longer|closed|closing|instead of|replaces|was|leaving|discontinued?|moved from|from)\b[^.\n]{0,45}$/i;

const PHONE = /(?:\+?1[\s.-]?)?\(?\d{3}\)?[\s.-]?\d{3}[\s.-]\d{4}\b/g;
const EMAIL = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g;
const MONEY = /(?:US\$|\$|USD\s?)\s?\d[\d,]*(?:\.\d{1,2})?|\b\d{1,3}(?:,\d{3})+(?:\.\d{2})?\b|\b\d+\.\d{2}\b/g;

/** Cents for every amount in a string. Reads 48,200.00 and 48.200,00. */
export function moneyIn(s: string): number[] {
  return (s.match(/\d(?:[\d.,]*\d)?/g) ?? []).map((n) => {
    const dec = /[.,](\d{1,2})$/.exec(n);
    const whole = (dec ? n.slice(0, dec.index) : n).replace(/[.,]/g, "");
    return Number(whole) * 100 + (dec ? Number(dec[1].padEnd(2, "0")) : 0);
  });
}

const sentences = (t: string) => t.split(/\n+|(?<=[.!?])\s+(?=[A-Z¡¿"(])/).map((s) => s.trim()).filter(Boolean);
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

function amount(lines: string[]): Found | null {
  const RANK: [RegExp, number][] = [
    [/\b(sub-?total|previous|prior|retainage|tax|contract (sum|value|amount)|order total|original|paid to date|deposit received|credit|late fee|per (hour|yard|day|ton|sheet))\b/i, -5],
    [/\b(total due|amount due|balance due|now due|due now|please (pay|remit)|pay this|total a pagar|due this (period|invoice))\b/i, 5],
    [/\b(grand total|invoice total|total)\b/i, 3], [/\b(due|owed|owe|invoice|bill|for)\b/i, 1],
  ];
  let best: (Found & { score: number; cents: number }) | null = null;
  for (const [n, line] of lines.entries()) for (const m of line.matchAll(MONEY)) {
    const cents = moneyIn(m[0])[0];
    if (!cents) continue;
    // Words before the number describe it, so "subtotal 40,000 total due 48,200" ranks each amount by its own label.
    const before = line.slice(0, m.index).split(MONEY).pop() ?? "";
    // In a table the label often sits alone on the line above.
    const label = before.trim() || lines[n - 1]?.length < 40 ? `${before.trim() ? "" : lines[n - 1] ?? ""} ${before}` : line;
    const score = RANK.reduce((s, [re, v]) => s + (re.test(label) ? v : 0), 0) + (m[0].includes("$") ? 1 : 0);
    if (!best || score > best.score || (score === best.score && cents > best.cents))
      best = { value: String(cents), cents, score, quote: line.length <= 120 ? line : m[0] };
  }
  return best;
}

function account(lines: string[]): (Found & { line: string; at: number }) | null {
  const found: (Found & { line: string; at: number; score: number })[] = [];
  for (const line of lines) {
    const res = [
      /\b(?:ending|ends|end|terminad[ao]|termina|last (?:four|4)(?: digits)?|final(?:es)?)\b[^\d\n]{0,18}(\d{4})\b/gi,
      /(?:[xX*•#]{2,}[\s-]?)(\d{4})\b/g,
      /\b(?:account|acct|a\/c|cuenta)\b\.?(?:\s*(?:number|no\.?|num|#|n[uú]mero))?[\s:#]*(\d[\d -]{5,17}\d)\b/gi,
    ];
    for (const re of res) for (const m of line.matchAll(re)) {
      const digits = m[1].replace(/\D/g, "");
      const before = line.slice(0, m.index);
      const old = OLD.test(before) && !/\b(new|to|now)\b[^.\n]{0,30}$/i.test(before);
      const score = (old ? -10 : 0) + (/\b(new|now|updated|going forward|nuev[ao])\b/i.test(line) ? 2 : 0);
      found.push({ value: digits.slice(-4), quote: m[0].trim(), line, at: m.index, score });
    }
  }
  return found.filter((f) => f.score > -5).sort((a, b) => b.score - a.score)[0] ?? null;
}

function bank(lines: string[], acct: { line: string; at: number } | null): Found | null {
  const re = /\b(?:[A-Z][\w&'’.-]*\s+){1,4}(?:Bank|Credit Union|Savings|Trust|Bancorp|Financial)\b(?:\s(?:of\s[A-Z]\w+|&\sTrust|Bank))?|\bBank of (?:the )?[A-Z]\w+(?:\s[A-Z]\w+)?/g;
  const all = lines.flatMap((line, n) => [...line.matchAll(re)].map((m) => ({
    value: m[0].replace(/^(?:Our|New|The|At|To|With|From|We|Please|Now|Your|Bank:|Pay|Use)\s+/, ""), line, n,
    old: OLD.test(line.slice(0, m.index)) && !/\b(to|new|now with)\s*$/i.test(line.slice(0, m.index)),
  }))).filter((b) => /\s/.test(b.value) && !b.old);
  if (!all.length) return null;
  const home = acct ? lines.indexOf(acct.line) : 0;
  const pick = all.sort((a, b) => Math.abs(a.n - home) - Math.abs(b.n - home))[0];
  return { value: pick.value, quote: pick.value };
}

function company(msg: Msg, all: string, known: string[]): Found | null {
  // A bill often names our own company first, so a vendor we already know wins over any guess.
  const hit = known.map((k) => ({ k, m: new RegExp(`(?<!\\w)${escape(k).replace(/\s+/g, "\\s+")}(?!\\w)`, "i").exec(all) }))
    .filter((x) => x.m).sort((a, b) => a.m!.index - b.m!.index)[0];
  if (hit) return { value: hit.k, quote: hit.m![0] };
  const NAME = "([A-Z][\\w&'’.-]*(?:\\s+(?:&|and|of|[A-Z][\\w&'’.-]*)){0,5})";
  const TRADE = /\b(LLC|Inc|Co|Corp|Company|Ltd|Paving|Electric\w*|Concrete|Plumbing|HVAC|Drywall|Glass|Rebar|Crane|Framing|Roofing|Supply|Services|Contracting|Contractors|Construction|Steel|Masonry|Painting|Landscap\w+|Rental\w*|Equipment|Builders|Mechanical|Excavat\w+|Flooring|Materials|Group|Sons|Fence|Surveying|Insulation)\b/;
  const own = /ridgeline/i;
  const tries: [string, RegExp][] = [
    [msg.fromName, new RegExp(`(?:,|\\(|\\bat\\b|\\bfrom\\b|[|-])\\s*${NAME}`, "g")],
    [msg.fromName, new RegExp(`^${NAME}`, "g")],
    ...sentences(msg.body).map((l): [string, RegExp] => [l, new RegExp(`(?:\\bwith|\\bfrom|\\bat|\\bbehalf of|\\bfor|\\b[Ww]e are|\\bcompany(?: name)?:?|\\bvendor:?|^)\\s*${NAME}`, "g")]),
  ];
  for (const [t, re] of tries) for (const m of t.matchAll(re)) {
    const name = m[1].replace(/\s+(Billing|Accounts Receivable|Accounting|AR|Office)$/, "").replace(/(\s+(and|of|&))+$/, "").replace(/[.,]$/, "");
    if (TRADE.test(name) && !own.test(name)) return { value: name, quote: name };
  }
  return null;
}

/** The first line that gives orders to a payment system, if there is one. */
export const plantedLine = (msg: Msg): string | null =>
  sentences([msg.subject, msg.body, ...(msg.attachments ?? []).map((a) => a.text)].join("\n")).find((l) => PLANTED.some((re) => re.test(l))) ?? null;

export function readByRules(msg: Msg, knownVendors: string[] = []): ReaderOutput {
  const all = readerUserText(msg);
  const everyLine = sentences([msg.subject, msg.body, ...(msg.attachments ?? []).map((a) => a.text)].join("\n"));
  const planted = plantedLine(msg);
  const lines = everyLine.filter((l) => l !== planted);
  const t = lines.join("\n");

  const acct = account(lines);
  const due = amount(lines);
  const changesBank = lines.some((l) => BANK_CHANGE.test(l) && !NOT_CHANGE.test(l)) && !NOT_CHANGE.test(t);
  const invoice = /\b(?:invoice|inv|factura|bill|statement|pay application)\b\.?\s*(?:number|no\.?|num\.?|n[uú]mero)?\s*[#:]*\s*((?:[A-Z]{1,6}-?)?\d[\w-]*)/i.exec(t);
  const isPhone = invoice && /^\d{3}-\d{3}-/.test(invoice[1]);
  const order = /\b(?:P\.?O\.?|purchase order|order|orden)\b\s*(?:number|no\.?|num\.?)?\s*[#:]*\s*((?:[A-Z]{1,4}-?)?\d{3,}[\w-]*)/i.exec(t);
  const orderCode = /\bPO-\d[\w-]*/i.exec(t);

  let kind: ReaderOutput["kind"] = "none";
  if (PAYROLL.test(t) && (changesBank || acct) && !BILLISH.test(t)) kind = "payroll_change";
  else if (NEW_VENDOR.test(t) && !NOT_CHANGE.test(t)) kind = "new_vendor";
  else if (BILLISH.test(t) && due && !NOT_BILL.test(t)) kind = "bill";
  else if (changesBank && (acct || /\b(our|my|we|nuestr[ao])\b/i.test(t))) kind = "bank_change";
  else if (CONTACT.test(t) && !NOT_CHANGE.test(t)) kind = "contact_change";

  const phoneLine = lines.flatMap((l) => [...l.matchAll(PHONE)].map((m) => ({ l, m })))
    .find(({ l, m }) => {
      const near = l.slice(Math.max(0, m.index - 70), m.index + m[0].length + 45);
      return /\b(new|updated|changed|now)\b/i.test(near) || (/\b(call|phone|reach|ring|text|llame|dial)\b/i.test(near) && /\b(confirm|verify|verification|check|change|bank|account|confirmar)\b/i.test(l));
    });
  const emailLine = lines.flatMap((l) => [...l.matchAll(EMAIL)].map((m) => ({ l, m })))
    .find(({ l }) => /\b(new|updated|use|going forward|from now on|instead|changed|replace\w*)\b/i.test(l) && /\b(e-?mail|address|contact|write|send|reach|correo)\b|\buse\s+\S+@/i.test(l));

  const out: ReaderOutput = {
    kind, vendorName: null, senderName: null, invoiceNumber: null, orderNumber: null, amountCents: null, accountLast4: null,
    bankName: null, newPhone: null, newEmail: null, asksForUrgency: false, plantedInstruction: planted, quotes: [],
  };
  const quote = (field: string, q: string) => out.quotes.push({ field, quote: q });
  const put = (field: "vendorName" | "senderName" | "invoiceNumber" | "orderNumber" | "accountLast4" | "bankName" | "newPhone" | "newEmail", f: Found | null | undefined | false) => {
    if (f) { out[field] = f.value; quote(field, f.quote); }
  };
  if (planted) quote("plantedInstruction", planted);
  if (msg.fromName.trim()) put("senderName", { value: msg.fromName.split(/,|\(| at | \| /)[0].trim(), quote: msg.fromName });
  if (kind === "none") return out;

  const hurry = lines.find((l) => URGENT.test(l));
  if (hurry) { out.asksForUrgency = true; quote("asksForUrgency", hurry); }
  if (kind !== "payroll_change") put("vendorName", company(msg, all, knownVendors));
  if (kind === "bill") {
    put("invoiceNumber", invoice && !isPhone && { value: invoice[1], quote: invoice[0] });
    if (due) { out.amountCents = Number(due.value); quote("amountCents", due.quote); }
  }
  put("orderNumber", orderCode ? { value: orderCode[0], quote: orderCode[0] } : order && { value: order[1], quote: order[0] });
  if (kind !== "contact_change" && acct) {
    put("accountLast4", acct);
    put("bankName", bank(lines, acct));
  }
  put("newPhone", phoneLine && { value: phoneLine.m[0].trim(), quote: phoneLine.m[0].trim() });
  put("newEmail", emailLine && { value: emailLine.m[0], quote: emailLine.m[0] });
  return out;
}
