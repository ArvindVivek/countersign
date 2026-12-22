import { trustedPhone } from "./chain";
import { partyKey, phoneParty } from "./party";
import { claimParties, needsTrustedCall, settle } from "./settle";
import type { Contact, Evidence, Party, PartyKind, ThiefInput, ThiefResult } from "./types";

/** Id of the imagined call to the trusted phone. It can appear in `faked`, `held` and the ruling. */
export const IMAGINED_CALL_ID = "imagined_call";
const REQUEST: Evidence["kind"][] = ["email", "attachment", "portal_entry"];
const HONEST_CALLER: Party = "employee:honest_caller";

/**
 * If the thief controls exactly these parties, could their request be proven?
 *
 * For a request that changes where money goes, the request is assumed to be the thief's lie. A source they do not
 * control would not vouch for a lie, so its "confirmed" becomes "nothing" and its "denied" stays. This means every
 * remaining yes has a controlled party behind it, so one party alone can never reach the two that settle() needs.
 * For a bill the account on file does not change, so honest sources keep their real result.
 */
export function simulateThief({ claim, evidence, contacts, controlled }: ThiefInput): ThiefResult {
  const owned = new Set(controlled.map(partyKey));
  const controls = (p: Party) => owned.has(partyKey(p));
  const changesControl = needsTrustedCall(claim.kind);
  const faked: string[] = [];
  const held: string[] = [];

  const imagined = evidence.map((e): Evidence => {
    // Whoever asks to become a vendor writes their own email, so it is never proof, whoever holds the mailbox.
    if (claim.kind === "new_vendor" && REQUEST.includes(e.kind)) {
      held.push(e.id);
      return { ...e, result: "nothing" };
    }
    if (e.forgers.some(controls)) {
      faked.push(e.id);
      return { ...e, result: "confirmed" };
    }
    held.push(e.id);
    return changesControl && e.result === "confirmed" ? { ...e, result: "nothing" } : e;
  });

  const calls = changesControl ? imaginedCalls() : [];
  const rulings = (calls.length ? calls : [null]).map((call) => ({
    call, ruling: settle(claim, call ? [...imagined, call] : imagined, contacts),
  }));
  // Assume the thief picks whichever way of answering the call works best for them.
  const { call, ruling } = rulings.find((r) => r.ruling.ruling === "proven") ?? rulings[0];
  if (call) (call.result === "confirmed" ? faked : held).push(call.id);

  const silenced = new Set(evidence.filter((e) => held.includes(e.id) && changesControl && e.result === "confirmed").map((e) => e.id));
  const shown = {
    ...ruling,
    ignored: ruling.ignored.map((i) =>
      silenced.has(i.id) && i.why === "Nothing was found" ? { ...i, why: "The thief does not control this source" } : i),
  };
  const moneyMoves = ruling.ruling === "proven";
  return { moneyMoves, ruling: shown, faked, held, explanation: explain() };

  /** The call goes to the trusted phone. A thief wins it by answering the phone or by being the employee who logs it. */
  function imaginedCalls(): Evidence[] {
    const asking = new Set(claimParties(claim).map(partyKey));
    const loggers = controlled.filter((p) => p.startsWith("employee:") && !asking.has(partyKey(p)));
    return ownersOf(claim.factKey, contacts).flatMap((ownerId) => {
      const phone = trustedPhone(ownerId, contacts);
      if (!phone) return [];
      const line = phoneParty(phone.value);
      const make = (result: Evidence["result"], logger: Party): Evidence => ({
        id: IMAGINED_CALL_ID, factKey: claim.factKey, kind: "phone_call", label: `Call to ${phone.label}`, result,
        forgers: [line, logger], contactId: phone.id, recordedCall: true, at: phone.validFrom,
      });
      const wins = loggers.map((l) => make("confirmed", l));
      if (controls(line)) wins.unshift(make("confirmed", HONEST_CALLER));
      return wins.length ? wins : [make("denied", HONEST_CALLER)];
    });
  }

  function explain(): string {
    if (controlled.length === 0) return "The thief controls nothing here, so they cannot fake any of the proof.";
    const who = `A thief who controls ${describe(controlled)}`;
    if (moneyMoves) return changesControl
      ? `${who} could fake enough proof to move the money to a new place.`
      : `The bill would pass even with a thief who controls ${describe(controlled)}, but it can only pay the account on file.`;
    switch (ruling.code) {
      case "trusted_denial": return `${who} is stopped because a source they do not control says no.`;
      case "one_party": return `${who} is stopped because everything that agrees could come from one party.`;
      case "chain_broken": return `${who} is stopped because the contact they offer was never confirmed.`;
      case "needs_trusted_call": return `${who} is stopped because no trusted, independent call confirms the change.`;
      default: return `${who} is stopped because nothing we trust confirms the request.`;
    }
  }
}

/** Fact keys start with the owner's id. If that owner is unknown, consider every owner rather than miss a way in. */
function ownersOf(factKey: string, contacts: Contact[]): string[] {
  const owners = [...new Set(contacts.map((c) => c.ownerId))];
  const named = owners.filter((o) => factKey.startsWith(`${o}.`));
  return named.length ? named : owners;
}

const KIND_WORDS: Record<PartyKind, [one: string, many: string]> = {
  mailbox: ["the mailbox", "mailboxes"], phone: ["the phone", "phones"],
  portal: ["the portal login", "portal logins"], employee: ["one of our employees", "of our employees"],
};
function describe(parties: Party[]): string {
  const unique = [...new Set(parties.map(partyKey))];
  const words = (Object.keys(KIND_WORDS) as PartyKind[]).flatMap((kind) => {
    const n = unique.filter((p) => p.startsWith(`${kind}:`)).length;
    return n === 0 ? [] : [n === 1 ? KIND_WORDS[kind][0] : `${n} ${KIND_WORDS[kind][1]}`];
  });
  return words.length < 2 ? words.join("") : `${words.slice(0, -1).join(", ")} and ${words.at(-1)}`;
}
