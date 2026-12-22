import { needsTrustedCall } from "./settle";
import type { Contact, RequestKind, Signal } from "./types";

export interface Snapshot {
  vendors: { id: string; name: string; sinceAt: string }[];
  employees: { id: string; name: string; email?: string }[];
  accounts: { id: string; ownerId: string; fingerprint: string }[];
  contacts: Contact[];
  /** Past and current requests, in any order. */
  cases: {
    id: string; kind: RequestKind; vendorId: string | null; employeeId?: string | null; accountId?: string | null;
    senderAddr: string | null; amountCents: number; openedAt: string;
  }[];
  now: string;
  approvalLimitCents: number;
}
type PastCase = Snapshot["cases"][number];

const DAY = 86_400_000;
const BURST_COUNT = 3, BURST_DAYS = 30;
const NEW_VENDOR_DAYS = 90, CLIMB_COUNT = 3, NEAR_LIMIT = 0.85;
/** Anyone can open a mailbox here, so sharing one of these domains links nobody. */
const PUBLIC_MAIL = new Set([
  "gmail.com", "googlemail.com", "outlook.com", "hotmail.com", "live.com", "msn.com", "yahoo.com", "icloud.com", "me.com",
  "aol.com", "proton.me", "protonmail.com", "gmx.com", "mail.com", "zoho.com",
]);

/** Patterns across weeks. A signal asks for more proof; it never blocks alone. */
export function findSignals(s: Snapshot): Signal[] {
  return [...sharedAccounts(s), ...contactThenBank(s), ...bursts(s), ...climbingBills(s), ...lookalikes(s)];
}

const time = (iso: string) => Date.parse(iso);
const byTime = (a: PastCase, b: PastCase) => time(a.openedAt) - time(b.openedAt);
const addressOf = (addr: string) => (addr.match(/<([^>]+)>/)?.[1] ?? addr).trim().toLowerCase();
const domainOf = (addr: string) => addressOf(addr).split("@")[1] ?? "";
const nameIn = (list: { id: string; name: string }[], id: string) => list.find((x) => x.id === id)?.name ?? "Unknown";
const companyDomains = (s: Snapshot) => new Set(s.employees.flatMap((e) => (e.email ? [domainOf(e.email)] : [])));

function groupBy<T>(items: T[], key: (item: T) => string): Map<string, T[]> {
  const groups = new Map<string, T[]>();
  for (const item of items) groups.set(key(item), [...(groups.get(key(item)) ?? []), item]);
  return groups;
}

function sharedAccounts(s: Snapshot): Signal[] {
  return [...groupBy(s.accounts, (a) => a.fingerprint).values()].flatMap((group) => {
    const owners = [...new Set(group.map((a) => a.ownerId))];
    const vendors = owners.filter((o) => s.vendors.some((v) => v.id === o));
    const staff = owners.filter((o) => s.employees.some((e) => e.id === o));
    const accountIds = group.map((a) => a.id);
    const caseIds = s.cases.filter((c) => c.accountId && accountIds.includes(c.accountId)).map((c) => c.id);
    const vendorNames = vendors.map((v) => nameIn(s.vendors, v)).join(" and ");
    const found: Signal[] = [];
    if (vendors.length > 1) found.push({
      rule: "shared_account", label: "One bank account, several vendors",
      detail: `${vendorNames} use the same bank account.`, entityIds: [...vendors, ...accountIds], caseIds,
    });
    if (vendors.length > 0 && staff.length > 0) found.push({
      rule: "employee_account", label: "Vendor account matches an employee",
      detail: `The bank account for ${vendorNames} is also the pay account of ${staff.map((e) => nameIn(s.employees, e)).join(" and ")}.`,
      entityIds: [...vendors, ...staff, ...accountIds], caseIds,
    });
    return found;
  });
}

function contactThenBank(s: Snapshot): Signal[] {
  const owners: { id: string; name: string }[] = [...s.vendors, ...s.employees];
  return owners.flatMap(({ id, name }): Signal[] => {
    const mine = s.cases.filter((c) => c.vendorId === id || c.employeeId === id).sort(byTime);
    const asked = mine.filter((c) => c.kind === "contact_change");
    const added = s.contacts.filter((c) => c.ownerId === id && c.origin === "request");
    const firstChange = Math.min(...asked.map((c) => time(c.openedAt)), ...added.map((c) => time(c.validFrom)));
    const later = mine.filter((c) => (c.kind === "bank_change" || c.kind === "payroll_change") && time(c.openedAt) >= firstChange);
    if (later.length === 0) return [];
    const days = Math.round((time(later[0].openedAt) - firstChange) / DAY);
    return [{
      rule: "contact_then_bank", label: "New contact, then new bank account",
      detail: `The contact details for ${name} changed ${days} ${days === 1 ? "day" : "days"} before a request to change the bank account.`,
      entityIds: [id, ...added.map((c) => c.id)], caseIds: [...asked, ...later].map((c) => c.id),
    }];
  });
}

function bursts(s: Snapshot): Signal[] {
  const ours = companyDomains(s);
  const print = new Map(s.accounts.map((a) => [a.id, a.fingerprint]));
  const changes = s.cases.filter((c) => needsTrustedCall(c.kind)).sort(byTime);

  // Two requests are linked when they share an address, a private domain, or the bank account they point to.
  const linksOf = (c: PastCase) => {
    const domain = c.senderAddr ? domainOf(c.senderAddr) : "";
    return [
      ...(c.senderAddr ? [`address:${addressOf(c.senderAddr)}`] : []),
      ...(domain && !PUBLIC_MAIL.has(domain) && !ours.has(domain) ? [`domain:${domain}`] : []),
      ...(c.accountId && print.has(c.accountId) ? [`account:${print.get(c.accountId)}`] : []),
    ];
  };
  let groups: { links: Set<string>; cases: PastCase[] }[] = [];
  for (const c of changes) {
    const links = linksOf(c);
    const touching = groups.filter((g) => links.some((l) => g.links.has(l)));
    groups = [
      ...groups.filter((g) => !touching.includes(g)),
      { links: new Set([...touching.flatMap((g) => [...g.links]), ...links]), cases: [...touching.flatMap((g) => g.cases), c].sort(byTime) },
    ];
  }

  return groups.flatMap(({ cases }): Signal[] => {
    const windows = cases.map((first, i) => cases.slice(i).filter((c) => time(c.openedAt) - time(first.openedAt) <= BURST_DAYS * DAY));
    const hit = [...new Set(windows.filter((w) => w.length >= BURST_COUNT).flat())];
    if (hit.length === 0) return [];
    const owners = [...new Set(hit.flatMap((c) => c.vendorId ?? c.employeeId ?? []))];
    return [{
      rule: "burst_of_changes", label: "Several changes from linked senders",
      detail: `${hit.length} requests to change where money goes came from linked senders, with at least ${BURST_COUNT} inside ${BURST_DAYS} days.`,
      entityIds: owners, caseIds: hit.map((c) => c.id),
    }];
  });
}

function climbingBills(s: Snapshot): Signal[] {
  return s.vendors.filter((v) => time(s.now) - time(v.sinceAt) < NEW_VENDOR_DAYS * DAY).flatMap((v): Signal[] => {
    const bills = s.cases.filter((c) => c.kind === "bill" && c.vendorId === v.id).sort(byTime);
    const runs = bills.map((_, i) => bills.slice(i, i + CLIMB_COUNT)).filter((run) => {
      const last = run.at(-1)!.amountCents;
      return run.length === CLIMB_COUNT && run.every((b, i) => i === 0 || b.amountCents > run[i - 1].amountCents)
        && last <= s.approvalLimitCents && last >= s.approvalLimitCents * NEAR_LIMIT;
    });
    const run = runs.at(-1);
    return run ? [{
      rule: "climbing_bills", label: "Bills climbing toward the approval limit",
      detail: `${v.name} is a new vendor, and its last ${CLIMB_COUNT} matching bills rose to just under the approval limit.`,
      entityIds: [v.id], caseIds: run.map((b) => b.id),
    }] : [];
  });
}

function lookalikes(s: Snapshot): Signal[] {
  const known = new Map<string, string>(); // domain -> vendor id
  for (const c of s.contacts) {
    if (c.channel !== "email" || c.state !== "trusted" || !s.vendors.some((v) => v.id === c.ownerId)) continue;
    const domain = domainOf(c.value);
    if (domain && !PUBLIC_MAIL.has(domain)) known.set(domain, c.ownerId);
  }
  const ours = companyDomains(s);
  const isKnown = (d: string) => PUBLIC_MAIL.has(d) || [...known.keys(), ...ours].some((k) => d === k || d.endsWith(`.${k}`));

  const senders = [
    ...s.cases.flatMap((c) => (c.senderAddr ? [{ domain: domainOf(c.senderAddr), caseId: c.id, contactId: null }] : [])),
    ...s.contacts.filter((c) => c.channel === "email").map((c) => ({ domain: domainOf(c.value), caseId: null, contactId: c.id })),
  ].filter((x) => x.domain && !isKnown(x.domain));

  return [...groupBy(senders, (x) => x.domain)].flatMap(([domain, from]) =>
    [...known].filter(([real]) => looksLike(domain, real)).map(([real, vendorId]): Signal => ({
      rule: "lookalike_domain", label: "Sender address looks like a vendor's",
      detail: `${domain} is not ${real}, the address we know for ${nameIn(s.vendors, vendorId)}.`,
      entityIds: [vendorId, ...from.flatMap((x) => x.contactId ?? [])], caseIds: from.flatMap((x) => x.caseId ?? []),
    })));
}

/** True when a different domain could be misread as the real one: a typo, an added hyphen or word, or another ending. */
export function looksLike(domain: string, real: string): boolean {
  if (domain === real) return false;
  const bare = (d: string) => d.split(".").slice(0, -1).join("").replace(/-/g, "");
  const a = bare(domain), b = bare(real);
  // Very short names sit within two edits of half the internet, so they allow one edit and no added words.
  const short = b.length < 5;
  return a === b || (!short && a.includes(b)) || editDistance(domain, real) <= (short ? 1 : 2);
}

function editDistance(a: string, b: string): number {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++)
      next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    row = next;
  }
  return row[b.length];
}
