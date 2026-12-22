import type { StoryView } from "@/server/contracts";

/** One stop of the guide: a page, the part of it to look at, and a few words on what it is for. */
export interface Stop {
  id: string; chapter: string; title: string; body: string;
  /** The `data-tour` name of the part that gets a frame. */
  target: string;
  href: (m: StoryView["marks"]) => string;
  /** How many story steps must be finished before there is anything to see here. */
  need: number;
  /** The story step its main button runs. Without one, the button only moves on. */
  act?: number;
}
const request = (n: number | null, tab: string) => (n ? `/app/requests/${n}?tab=${tab}` : "/app");

/** Every feature once, in the order a request meets them. */
export const STOPS: Stop[] = [
  { id: "dashboard", chapter: "Check a request", title: "Every payment request lands here", target: "overview", href: () => "/app", need: 0, act: 0,
    body: "Vendors email bills and new bank details. Agents check each one. This page shows what was paid, what is waiting and what needs you." },
  { id: "approve", chapter: "Check a request", title: "A proven bill only needs your OK", target: "ruling", href: (m) => request(m.approval, "card"), need: 1, act: 1,
    body: "Three bills came in. Two matched an order and finished work, so they were paid. This one is over $10,000, so a person approves it. Try it, or move on." },
  { id: "proof", chapter: "Check a request", title: "Who could have faked this?", target: "proof", href: (m) => request(m.change, "proof"), need: 2, act: 2,
    body: "Kyle Mercer billed $48,200 for real work, but to a new bank account. On the left is the proof. In the middle is who could have faked it. Nothing here counts yet, so the money waits." },
  { id: "call-sender", chapter: "Make the call", title: "Calling the sender proves nothing", target: "calls", href: (m) => `${request(m.change, "calls")}&play=1`, need: 3, act: 3,
    body: "Kyle says yes. But the number came from his own email, so his answer doesn’t count. Calls in this demo are simulated." },
  { id: "call-vendor", chapter: "Make the call", title: "A number we already trusted settles it", target: "calls", href: (m) => `${request(m.change, "calls")}&play=1`, need: 4,
    body: "Dana’s number is in the signed contract. She says they never changed banks. The change is rejected, and the bill is paid to the account on file." },
  { id: "payments", chapter: "See what you have", title: "Follow the money", target: "payments", href: () => "/app/payments", need: 4,
    body: "Every payment that left, which account it went to, and whether the vendor says it arrived." },
  { id: "vendors", chapter: "See what you have", title: "What we know about each vendor", target: "vendors", href: () => "/app/vendors", need: 4,
    body: "Open a vendor to see its bank accounts and contacts, and who confirmed each one." },
  { id: "agents", chapter: "See what you have", title: "Four agents do the checking", target: "agents", href: () => "/app/agents", need: 4,
    body: "They read, investigate, plan and report. None of them can approve or pay. Click any step to see what happened on a request." },
  { id: "rule", chapter: "Keep it safe", title: "One rule decides, and it isn’t AI", target: "rule", href: () => "/app/rules", need: 4,
    body: "The two-party rule: money goes to a new account only when two separate parties confirm it. It is plain code, so no email can talk its way past it." },
  { id: "attack", chapter: "Keep it safe", title: "Attack it yourself", target: "lab", href: () => "/app/lab", need: 4, act: 4,
    body: "Here our own payment agent turns on us, in twelve different ways. Run any of them, or let us run the first three." },
  { id: "blocked", chapter: "Keep it safe", title: "Every refused call is listed", target: "blocked", href: () => "/app/blocked", need: 5, act: 5,
    body: "Each try was stopped before it reached the bank. Next, see what the two-party rule prevents: we switch it off for one bill, then straight back on." },
  { id: "loss", chapter: "When it goes wrong", title: "Without the rule, the money is gone", target: "ruling", href: (m) => request(m.unproven, "proof"), need: 6, act: 6,
    body: "Kyle tried again, and $61,900 went to his account. The rule is already back on." },
  { id: "recovery", chapter: "When it goes wrong", title: "Get it back", target: "recovery", href: (m) => (m.lost ? `/app/payments/${m.lost}` : "/app/payments"), need: 7,
    body: "The vendor says the money never came. We prepare the recall for the bank, freeze the vendor, and undo everything that relied on Kyle." },
  { id: "journal", chapter: "When it goes wrong", title: "Every step is on record", target: "journal", href: () => "/app/journal", need: 7,
    body: "Each entry locks the one before it, so nobody can quietly change the past. That is everything. Now try your own email in the Attack lab." },
];

/** The stop to show: the saved one, or the last one there is something to see at. A restarted company starts at the top. */
export function stopAt(saved: number, step: number): number {
  const wanted = Math.min(Math.max(0, Number.isFinite(saved) ? saved : 0), STOPS.length - 1);
  return STOPS[wanted].need <= step ? wanted : STOPS.findLastIndex((s) => s.need <= step);
}
