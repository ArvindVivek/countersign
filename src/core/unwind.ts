import type { Contact, Fact, UnwindItem } from "./types";

export interface UnwindRoot { kind: "fact" | "contact" | "account"; id: string; label: string }
export interface UnwindGraph {
  facts: Fact[]; contacts: Contact[];
  accounts: { id: string; label: string; ownerId: string; basedOnContactId?: string | null; factId?: string | null }[];
  payments: { id: string; label: string; accountId: string; state: string; amountCents: number }[];
}
type Found = Omit<UnwindItem, "because" | "depth">;

/** Lists everything that rested on something now known to be false, nearest first. The root itself is not listed. */
export function unwind(root: UnwindRoot, graph: UnwindGraph): UnwindItem[] {
  const seen = new Set([`${root.kind}:${root.id}`]);
  const out: UnwindItem[] = [];
  const queue: { kind: UnwindItem["kind"]; id: string; depth: number }[] = [{ ...root, depth: 0 }];
  for (let i = 0; i < queue.length; i++) {
    const parent = queue[i];
    for (const item of restingOn(parent.kind, parent.id, graph)) {
      const key = `${item.kind}:${item.id}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({ ...item, because: parent.id, depth: parent.depth + 1 });
      queue.push({ kind: item.kind, id: item.id, depth: parent.depth + 1 });
    }
  }
  return out;
}

function restingOn(kind: UnwindItem["kind"], id: string, g: UnwindGraph): Found[] {
  const fallen = (k: "fact" | "contact" | "account", x: { id: string; label: string }): Found =>
    ({ kind: k, id: x.id, label: x.label, action: "no_longer_trusted" });
  const facts = (test: (f: Fact) => boolean) => g.facts.filter(test).map((f) => fallen("fact", { id: f.id, label: `${f.key}: ${f.value}` }));
  const contacts = (test: (c: Contact) => boolean) => g.contacts.filter(test).map((c) => fallen("contact", c));
  const accounts = (test: (a: UnwindGraph["accounts"][number]) => boolean) => g.accounts.filter(test).map((a) => fallen("account", a));

  switch (kind) {
    case "fact": {
      const fact = g.facts.find((f) => f.id === id);
      return [
        ...accounts((a) => a.factId === id || (!!fact && names(fact, a.id))),
        ...contacts((c) => !!fact && names(fact, c.id)),
        ...facts((f) => f.dependsOn.includes(id)),
      ];
    }
    case "contact":
      return [
        ...accounts((a) => a.basedOnContactId === id),
        ...contacts((c) => c.confirmedThroughId === id),
        ...facts((f) => names(f, id)),
      ];
    case "account": {
      const factId = g.accounts.find((a) => a.id === id)?.factId;
      return [
        ...g.payments.filter((p) => p.accountId === id).map((p): Found =>
          ({ kind: "payment", id: p.id, label: p.label, action: paymentAction(p.state), amountCents: p.amountCents })),
        ...facts((f) => f.id === factId || names(f, id)),
      ];
    }
    case "payment": return [];
  }
}

/** A fact is about a record when its value, or the end of its key ("ven_x.account=acc_1"), is that record's id. */
const names = (f: Fact, id: string) => f.value === id || f.key.endsWith(`=${id}`);

function paymentAction(state: string): UnwindItem["action"] {
  if (state === "waiting") return "freeze";
  return state === "sent" || state === "doubted" ? "recall" : "review";
}
