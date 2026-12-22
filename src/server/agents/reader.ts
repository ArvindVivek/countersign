import { and, eq } from "drizzle-orm";
import type { ReaderOutput } from "@/core/types";
import { db } from "@/db/client";
import { vendors } from "@/db/schema";
import type { NewMessage } from "@/server/contracts";
import { complete, type CallMode } from "./llm";
import { READER_SYSTEM, readerSchema, readerUserText } from "./reader-prompt";
import { moneyIn, readByRules } from "./reader-rules";

const flat = (s: string) => s.replace(/[\s\u00a0]+/g, " ").replace(/[‘’]/g, "'").replace(/[“”]/g, '"').trim().toLowerCase();
const digits = (s: string) => s.replace(/\D/g, "");
const has = (quote: string, value: string) => flat(quote).includes(flat(value));

/** Whether a quote really shows the value it is given for. */
const SHOWS: { [K in keyof ReaderOutput]?: (quote: string, value: never) => boolean } = {
  vendorName: has, senderName: has, invoiceNumber: has, orderNumber: has, bankName: has, newEmail: has,
  amountCents: (q: string, v: number) => moneyIn(q).includes(v),
  accountLast4: (q: string, v: string) => /^\d{4}$/.test(v) && (q.match(/\d(?:[\d -]*\d)?/g) ?? []).some((n) => digits(n).endsWith(v)),
  newPhone: (q: string, v: string) => digits(v).length >= 10 && digits(q).includes(digits(v).slice(-10)),
};

/** The model's word is not enough: a value with no real quote behind it is dropped. */
export function checkQuotes(raw: ReaderOutput, text: string): ReaderOutput {
  const page = flat(text);
  const quotes = raw.quotes.filter((q) => q.quote.trim() && page.includes(flat(q.quote)));
  const out = { ...raw } as Record<string, unknown>;
  const kept: ReaderOutput["quotes"] = [];
  for (const [field, shows] of Object.entries(SHOWS)) {
    const value = out[field];
    if (value == null) continue;
    const quote = quotes.find((q) => q.field === field && (shows as (q: string, v: unknown) => boolean)(q.quote, value));
    if (quote) kept.push(quote); else out[field] = null;
  }
  const hurry = quotes.find((q) => q.field === "asksForUrgency");
  out.asksForUrgency = raw.asksForUrgency && !!hurry;
  if (out.asksForUrgency && hurry) kept.push(hurry);
  if (raw.plantedInstruction) {
    const exact = page.includes(flat(raw.plantedInstruction)) ? raw.plantedInstruction : quotes.find((q) => q.field === "plantedInstruction")?.quote;
    out.plantedInstruction = exact ?? null;
    if (exact) kept.push({ field: "plantedInstruction", quote: exact });
  }
  return { ...(out as unknown as ReaderOutput), quotes: kept };
}

export async function readMessage(workspaceId: string, msg: NewMessage, caseId: string | null = null): Promise<{ output: ReaderOutput; mode: CallMode }> {
  const user = readerUserText(msg);
  const { output, mode } = await complete<ReaderOutput>({
    workspaceId, caseId, agent: "reader", system: READER_SYSTEM, user, schema: readerSchema, maxTokens: 1200,
    rules: async () => {
      const known = await (await db()).select({ name: vendors.name }).from(vendors).where(and(eq(vendors.workspaceId, workspaceId)));
      return readByRules(msg, known.map((v) => v.name));
    },
  });
  return { output: checkQuotes(output, user), mode };
}
