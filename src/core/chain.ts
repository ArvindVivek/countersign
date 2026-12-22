import type { ChainLink, ChainResult, Contact } from "./types";

/** Follows a contact back to where its trust started. `useInstead` is set only when the chain is broken. */
export function traceChain(contactId: string, contacts: Contact[]): ChainResult {
  const links = walk(contactId, contacts);
  // Links run newest to oldest, so the last bad one is where the trouble began.
  const broken = links.findLast((l) => !l.ok);
  if (links.length > 0 && !broken) return { unbroken: true, links };

  const ownerId = links[0]?.contact.ownerId;
  const earlier = links.slice(1).map((l) => l.contact)
    .find((c) => c.channel === "phone" && c.ownerId === ownerId && isUnbroken(c.id, contacts));
  const useInstead = earlier ?? (ownerId ? trustedPhone(ownerId, contacts) : null);
  return { unbroken: false, links, brokenAt: broken?.contact.id ?? contactId, ...(useInstead && { useInstead: useInstead.id }) };
}

/** The owner's phone with the fewest steps back to its start. The longest-held number wins a tie. */
export function trustedPhone(ownerId: string, contacts: Contact[]): Contact | null {
  return contacts
    .filter((c) => c.ownerId === ownerId && c.channel === "phone")
    .map((contact) => ({ contact, links: walk(contact.id, contacts) }))
    .filter(({ links }) => links.every((l) => l.ok))
    .sort((a, b) => a.links.length - b.links.length || Date.parse(a.contact.validFrom) - Date.parse(b.contact.validFrom))
    [0]?.contact ?? null;
}

const isUnbroken = (id: string, contacts: Contact[]) => {
  const links = walk(id, contacts);
  return links.length > 0 && links.every((l) => l.ok);
};

function walk(contactId: string, contacts: Contact[]): ChainLink[] {
  const byId = new Map(contacts.map((c) => [c.id, c]));
  const seen = new Set<string>();
  const links: ChainLink[] = [];
  let contact = byId.get(contactId);
  while (contact) {
    seen.add(contact.id);
    const parentId: string | null | undefined = contact.confirmedThroughId;
    const parent: Contact | undefined = parentId ? byId.get(parentId) : undefined;
    const problem = problemWith(contact, parent, seen);
    links.push({ contact, ok: !problem, why: problem ?? (parent ? `Confirmed through ${parent.label}` : START[contact.origin]) });
    contact = parent && !seen.has(parent.id) ? parent : undefined;
  }
  return links;
}

const START: Record<Contact["origin"], string> = {
  contract: "Comes from the signed contract",
  in_person: "Received in person",
  independent: "Found by our own staff from an independent source",
  hiring_file: "Comes from the hiring file",
  request: "Came from a request and was never confirmed",
};

function problemWith(c: Contact, parent: Contact | undefined, seen: Set<string>): string | null {
  if (c.state === "revoked") return "We no longer trust this contact";
  if (c.validTo) return "This contact is no longer in use";
  if (c.state === "unconfirmed") return "Never confirmed through a contact we already trusted";
  if (!c.confirmedThroughId) return c.origin === "request" ? START.request : null;
  if (!parent) return "The contact it was confirmed through is missing";
  if (parent.ownerId !== c.ownerId) return "It was confirmed through someone else's contact";
  if (seen.has(parent.id)) return "These contacts only confirm each other";
  return null;
}
