import type { Party, PartyKind } from "./types";

/** One canonical spelling per party, so "Dana@X.com" and "dana@x.com" can never count as two people. */
export function partyKey(party: Party): string {
  const cut = party.indexOf(":");
  const kind = party.slice(0, cut) as PartyKind;
  const value = party.slice(cut + 1).trim();
  if (kind === "phone") return phoneParty(value);
  if (kind === "mailbox") return `mailbox:${value.toLowerCase().replace(/\+[^@]*@/, "@")}`;
  return `${kind}:${value}`;
}

/** US numbers are written with and without the country code; both become +1. */
export function phoneParty(value: string): Party {
  const digits = value.replace(/\D/g, "");
  return `phone:+${digits.length === 10 ? "1" : ""}${digits}`;
}

export const overlaps = (a: Party[], b: Party[]): boolean => {
  const keys = new Set(b.map(partyKey));
  return a.some((p) => keys.has(partyKey(p)));
};
