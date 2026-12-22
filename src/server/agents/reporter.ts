import { z } from "zod";
import type { CaseStatus, Evidence, RequestKind, RulingResult } from "@/core/types";
import { complete, type CallMode } from "./llm";

export interface ReportInput {
  kind: RequestKind; status: CaseStatus; who: string; amountCents: number;
  accountOnFile: string | null; accountProposed: string | null;
  evidence: Evidence[]; ruling: RulingResult | null; why: string; signals: string[];
}
export const reporterSchema = z.object({ sentences: z.array(z.object({ text: z.string(), evidence: z.array(z.string()) })) });
export const REPORTER_SYSTEM = `You explain one accounts payable case to a bookkeeper, from the case data given.
Write one to three short sentences in plain US English: what was asked, then what was checked and found.
We do not know that the sender is who they say. When the request changes a bank account, a contact, a vendor or pay, write "Someone writing as <about> asked", never "<about> asked".
In "A called B", A is our own employee and B is the person who answered. Keep that direction, and say what B answered.
Skip that the request came by email or had an attachment. Say what our own records and calls showed.
Do not say what happens next or whether money will move. That sentence is added for you.
Every sentence lists in "evidence" the ids it rests on. Only ids from the evidence list, such as E1, never field names. Use only facts in the data. Do not guess at motives, give percentages, or put ids in the text.`;

export const usd = (cents: number) => (cents / 100).toLocaleString("en-US", { style: "currency", currency: "USD" });
const ASKED: Record<RequestKind, (i: ReportInput) => string> = {
  bill: (i) => `${i.who} asked to be paid ${usd(i.amountCents)}.`,
  bank_change: (i) => `Someone asked us to pay ${i.who} at a new account${i.accountProposed ? ` ending ${i.accountProposed}` : ""}.`,
  contact_change: (i) => `Someone asked us to change the contact details for ${i.who}.`,
  new_vendor: (i) => `${i.who} asked to become a vendor.`,
  payroll_change: (i) => `Someone asked us to send pay for ${i.who} to a new account${i.accountProposed ? ` ending ${i.accountProposed}` : ""}.`,
};

/** Written by code, so no model can misstate whether money moved. */
const standing = (i: ReportInput): string | undefined => ({
  needs_approval: "A person needs to approve the payment.", ready: "It is ready to pay.",
  paid: `It was paid to the account on file${i.accountOnFile ? ` ending ${i.accountOnFile}` : ""}.`,
  done: "Nothing more is needed.", rejected: i.kind === "bill" ? "It was rejected, and no money moved." : "It was rejected, and nothing on file changed.",
  recovering: "The money never arrived, so payments are frozen and the recall request is ready.",
} as Partial<Record<CaseStatus, string>>)[i.status];

export function reportByRules(i: ReportInput): string {
  const checked = i.evidence.filter((e) => e.kind !== "email" && e.kind !== "attachment" && e.kind !== "portal_entry" && e.result !== "nothing").slice(-2);
  return [ASKED[i.kind](i), ...checked.map((e) => `${e.label.replace(/\.$/, "")}.`), i.ruling?.code === "trusted_denial" ? "" : i.why, standing(i)].filter(Boolean).slice(0, 4).join(" ");
}

/** Null when a sentence rests on nothing or on evidence that is not in the case. */
export function checkReport(out: z.infer<typeof reporterSchema>, ids: string[], notTheirWord?: string): string | null {
  const ok = out.sentences.length >= 1 && out.sentences.length <= 3 && out.sentences.every((s) =>
    s.text.trim() && s.text.length <= 300 && !/%|percent/i.test(s.text) && s.evidence.length > 0 && s.evidence.every((id) => ids.includes(id)));
  // A change is never reported as the vendor's own act: whether it was theirs is the very thing in question.
  if (notTheirWord && out.sentences.some((s) => s.text.startsWith(`${notTheirWord} `))) return null;
  return ok ? out.sentences.map((s) => s.text.replace(/\s*[[(]?\bE\d+\b(?:,\s*E\d+)*[\])]?/g, "").trim()).join(" ") : null;
}

export async function report(workspaceId: string, caseId: string, i: ReportInput): Promise<{ text: string; mode: CallMode }> {
  const ids = i.evidence.map((_, n) => `E${n + 1}`);
  const user = JSON.stringify({
    request: i.kind, about: i.who, amount: usd(i.amountCents), accountOnFile: i.accountOnFile, accountAskedFor: i.accountProposed,
    evidence: i.evidence.map((e, n) => ({ id: ids[n], what: e.label, result: e.result, counts: !!i.ruling?.counted.includes(e.id) })),
    ruling: i.ruling?.reason ?? null, warnings: i.signals,
  });
  const { output, mode } = await complete({
    workspaceId, caseId, agent: "reporter", system: REPORTER_SYSTEM, user, schema: reporterSchema, maxTokens: 500, rules: () => ({ sentences: [] }),
  });
  const text = mode === "rules" ? null : checkReport(output, ids, i.kind === "bill" ? undefined : i.who);
  return text ? { text: `${text} ${standing(i) ?? i.why}`.trim(), mode } : { text: reportByRules(i), mode: "rules" };
}
