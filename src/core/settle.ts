import { traceChain } from "./chain";
import { overlaps, partyKey } from "./party";
import { CHANGES_CONTROL } from "./types";
import type { Claim, Contact, Evidence, Party, RequestKind, RulingResult } from "./types";

export const needsTrustedCall = (kind: RequestKind): boolean => CHANGES_CONTROL.includes(kind);

/** Everyone on the asking side, including the employee who raised the request. */
export const claimParties = (claim: Claim): Party[] =>
  claim.requesterId ? [...claim.forgers, `employee:${claim.requesterId}`] : claim.forgers;

/** Above this many parties the exact search could be slow, so only the answers that decide a ruling stay exact. */
const EXACT_PARTY_LIMIT = 20;

/**
 * The smallest set of parties that could have faked every item, and one such set.
 * Above 20 parties: 0, 1 and 2 are still exact. Past that `count` is a lower bound (items that share no forger each
 * need their own), because an upper bound would claim more safety than there is. `group` is then a real group that
 * could fake everything, found greedily, and may be larger than `count`.
 */
export function fewestForgers(items: Evidence[]): { count: number; group: Party[] } {
  const spelling = new Map<string, Party>();
  const sets = items.filter((e) => e.forgers.length > 0).map((e) => {
    const keys = new Set<string>();
    for (const p of e.forgers) {
      const key = partyKey(p);
      if (!spelling.has(key)) spelling.set(key, p);
      keys.add(key);
    }
    return keys;
  }).sort((a, b) => a.size - b.size);

  const search = (left: Set<string>[], budget: number): string[] | null => {
    if (left.length === 0) return [];
    if (budget === 0) return null;
    for (const key of left[0]) {
      const rest = search(left.filter((s) => !s.has(key)), budget - 1);
      if (rest) return [key, ...rest];
    }
    return null;
  };
  const named = (keys: string[]) => keys.map((k) => spelling.get(k)!);

  const exactUpTo = spelling.size > EXACT_PARTY_LIMIT ? 2 : spelling.size;
  for (let size = 0; size <= exactUpTo; size++) {
    const found = search(sets, size);
    if (found) return { count: size, group: named(found) };
  }

  const used = new Set<string>();
  let separate = 0;
  for (const s of sets) {
    if ([...s].some((k) => used.has(k))) continue;
    separate++;
    s.forEach((k) => used.add(k));
  }
  const group: string[] = [];
  for (let left = sets; left.length > 0;) {
    const hits = (k: string) => left.filter((s) => s.has(k)).length;
    const best = [...spelling.keys()].reduce((a, b) => (hits(b) > hits(a) ? b : a));
    group.push(best);
    left = left.filter((s) => !s.has(best));
  }
  return { count: Math.max(3, separate), group: named(group) };
}

const SENDER_WORDS: Evidence["kind"][] = ["email", "attachment", "portal_entry"];
/** Decides whether the request is proven. Same input, same answer, no AI. */
export function settle(claim: Claim, evidence: Evidence[], contacts: Contact[]): RulingResult {
  const asking = claimParties(claim);
  const askingKeys = new Set(asking.map(partyKey));
  const counted: Evidence[] = [];
  const ignored: RulingResult["ignored"] = [];
  const offered = new Map<string, boolean>(); // contact id -> unbroken

  for (const e of evidence) {
    const why = whyIgnored(e);
    if (why) ignored.push({ id: e.id, why });
    else counted.push(e);
  }

  function whyIgnored(e: Evidence): string | null {
    if (e.factKey !== claim.factKey) return "About something else";
    let chainProblem: string | null = null;
    if (e.contactId) {
      const chain = traceChain(e.contactId, contacts);
      offered.set(e.contactId, chain.unbroken);
      if (!chain.unbroken) {
        const broken = contacts.find((c) => c.id === chain.brokenAt);
        chainProblem = broken && (broken.state === "revoked" || broken.validTo)
          ? "Came through a contact we no longer trust" : "Came through a contact we never confirmed";
      }
    }
    if (e.result === "nothing") return "Nothing was found";
    if (chainProblem) return chainProblem;
    if (e.result === "confirmed" && e.forgers.length === 0) return "We do not know who could have faked this";
    // Anyone can open a mailbox, so words from an address that is not in our records are not a second party.
    if (e.result === "confirmed" && !e.contactId && SENDER_WORDS.includes(e.kind)) return "Came from an address we do not know";
    if (e.result === "denied" && e.forgers.length > 0 && e.forgers.every((p) => askingKeys.has(partyKey(p))))
      return "Only the person asking controls this source";
    return null;
  }

  const yes = counted.filter((e) => e.result === "confirmed");
  const { count, group } = fewestForgers(yes);
  const rule = (ruling: RulingResult["ruling"], code: RulingResult["code"], reason: string): RulingResult =>
    ({ ruling, code, reason, fewestForgers: count, forgerGroup: group, counted: counted.map((e) => e.id), ignored });

  const no = counted.find((e) => e.result === "denied");
  if (no) return rule("contradicted", "trusted_denial", `A source we trust said no: ${no.label}.`);

  // A call with no contact on record was not made to a trusted number, whatever its flag says.
  if (needsTrustedCall(claim.kind) && !yes.some((e) => e.recordedCall && e.contactId && !overlaps(e.forgers, asking))) {
    const allBroken = offered.size > 0 && [...offered.values()].every((ok) => !ok);
    return allBroken
      ? rule("not_proven", "chain_broken", "The only contact offered was never confirmed through one we already trusted.")
      : rule("not_proven", "needs_trusted_call", "This changes where money goes, so it needs a recorded call to a trusted number.");
  }
  if (yes.length === 0) return rule("not_proven", "no_trusted_evidence", "Nothing we trust confirms this yet.");
  if (count < 2) return rule("not_proven", "one_party", "One party could have faked everything that agrees.");
  return rule("proven", "proven", `At least ${count} separate parties would have to lie together for this to be false.`);
}
