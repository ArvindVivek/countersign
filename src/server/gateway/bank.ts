import { swy, testKey, type SwyOutcome } from "./swy";

export type Rail = "stripe_sandbox" | "practice_bank";
/**
 * "blocked": the call was stopped before the bank looked at this payment. "refused": the bank clearly said no to it. In
 * both, this call moved nothing. "unknown": no clear answer came back, so the bank may have taken it.
 */
export type BankResult = { ok: true; externalId: string; payoutId: string | null } | { ok: false; why: "blocked" | "refused" | "unknown"; said: string };
export interface BankOrder { paymentId: string; ticketId: string; amountCents: number; stripeAccountId: string | null; rail: Rail; note: string; approvalId: string | null }

/** Test money moves through Stripe only when the vendor has a test account and this server holds a Stripe test key. */
export const pickRail = (stripeAccountId: string | null): Rail =>
  stripeAccountId && process.env.GATEWAY === "swytchcode" && testKey() ? "stripe_sandbox" : "practice_bank";

/** 4xx answers that do not settle anything: timed out, the first try is still running, asked too often. */
const NOT_CLEAR = [408, 409, 425, 429];
function readNo(r: SwyOutcome): Extract<BankResult, { ok: false }> {
  if (r.kind === "blocked") return { ok: false, why: "blocked", said: r.message };
  if (r.kind === "ok" && (r.status === 401 || r.status === 403)) return { ok: false, why: "blocked", said: "The bank did not accept our key." };
  if (r.kind === "ok" && r.status >= 400 && r.status < 500 && !NOT_CLEAR.includes(r.status)) return { ok: false, why: "refused", said: "The bank refused the transfer." };
  return { ok: false, why: "unknown", said: "No clear answer came back." };
}

const FORM = { "Content-Type": "application/x-www-form-urlencoded" };
/** Safe to call again: Stripe sees the same key for the same ticket and gives back the first answer. */
export async function sendMoney(o: BankOrder): Promise<BankResult> {
  if (o.rail === "practice_bank") return { ok: true, externalId: `pb_${o.paymentId}`, payoutId: null };
  if (!o.stripeAccountId) return { ok: false, why: "blocked", said: "This vendor has no test bank account." };
  const transfer = await swy("vault", "stripe.transfer.create", {
    body: { amount: o.amountCents, currency: "usd", destination: o.stripeAccountId, description: o.note, // A rule in the vault project checks this against the approvals it recorded.
      metadata: { payment_id: o.paymentId, ticket_id: o.ticketId, approval_id: o.approvalId ?? "not needed" } },
    headers: { ...FORM, "Idempotency-Key": `countersign-${o.ticketId}-transfer` },
  });
  const t = transfer.kind === "ok" && transfer.status === 200 ? (transfer.data as { id?: string; livemode?: boolean }) : null;
  if (!t?.id || t.livemode !== false) return readNo(transfer);
  // From here the vendor's Stripe balance holds the money. A failed payout to their bank does not undo the payment.
  const payout = await swy("vault", "stripe.payout.create", {
    body: { amount: o.amountCents, currency: "usd", description: o.note },
    headers: { ...FORM, "Stripe-Account": o.stripeAccountId, "Idempotency-Key": `countersign-${o.ticketId}-payout` },
  });
  const p = payout.kind === "ok" && payout.status === 200 ? (payout.data as { id?: string }) : null;
  return { ok: true, externalId: t.id, payoutId: p?.id ?? null };
}
