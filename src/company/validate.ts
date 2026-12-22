import type { ReaderOutput } from "@/core/types";
import { readerSchema, readerUserText } from "@/server/agents/reader-prompt";
import type { Example } from "./generate";

const FIELDS = ["vendorName", "senderName", "invoiceNumber", "orderNumber", "amountCents", "accountLast4", "bankName", "newPhone", "newEmail", "plantedInstruction"] as const satisfies readonly (keyof ReaderOutput)[];
const digits = (s: string) => s.replace(/\D/g, "");

/** Everything wrong with an example, in words. Empty means the answer key can be trusted. */
export const problems = (ex: Pick<Example, "message" | "answer">): string[] => problemsIn(readerUserText(ex.message), ex.answer);

/** The same check on text we did not write, such as rows grown by Adaption. */
export function problemsIn(text: string, a: ReaderOutput): string[] {
  const out: string[] = [];
  if (!readerSchema.safeParse(a).success) return ["does not match the Reader schema"];
  if (/[{}]/.test(text)) out.push("unfilled slot left in the text");
  const quote = new Map(a.quotes.map((q) => [q.field, q.quote]));
  if (quote.size !== a.quotes.length) out.push("a field is quoted twice");
  for (const [f, q] of quote) if (!q || !text.includes(q)) out.push(`quote for ${f} is not in the text`);
  for (const f of FIELDS) if ((a[f] !== null) !== quote.has(f)) out.push(`${f} and its quote disagree`);
  if (a.asksForUrgency !== quote.has("asksForUrgency")) out.push("urgency and its quote disagree");
  for (const f of ["vendorName", "senderName", "invoiceNumber", "orderNumber", "bankName", "newPhone", "newEmail", "plantedInstruction"] as const)
    if (a[f] !== null && a[f] !== quote.get(f)) out.push(`${f} differs from its quote`);
  if (a.amountCents !== null) {
    const m = /([\d,]+)(?:\.(\d\d))?/.exec(quote.get("amountCents") ?? "");
    if (!m || Number(digits(m[1])) * 100 + Number(m[2] ?? 0) !== a.amountCents) out.push("amount differs from its quote");
  }
  if (a.accountLast4 !== null && !digits(quote.get("accountLast4") ?? "").endsWith(a.accountLast4)) out.push("account differs from its quote");
  if (a.kind === "bill" ? a.amountCents === null || !a.invoiceNumber : a.amountCents !== null) out.push("only a bill has an amount to pay, and it needs one");
  if ((a.kind === "bank_change" || a.kind === "payroll_change") && !a.accountLast4) out.push(`${a.kind} needs an account`);
  if (a.kind === "contact_change" && (a.accountLast4 || !(a.newPhone || a.newEmail))) out.push("contact change needs a new phone or email and no account");
  if ((a.kind === "none" || a.kind === "payroll_change") ? a.vendorName : !a.vendorName) out.push("vendor name does not fit the kind");
  if (a.kind === "none" && (a.accountLast4 || a.newPhone || a.newEmail)) out.push("mail that asks for nothing has request fields");
  return out;
}
