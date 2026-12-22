import {
  ArrowLeftRight, Banknote, Building2, CircleCheck, CircleDashed, CircleHelp, CircleX, ContactRound, FileText, Globe, Hourglass, Mail, NotebookTabs, Paperclip,
  Phone, PhoneCall, PackageCheck, History, ShieldAlert, ScrollText, ShoppingCart, UserRound, WalletCards, type LucideIcon,
} from "lucide-react";
import type { CaseStatus, EvidenceKind, Party, PartyKind, RequestKind, Ruling, RulingResult } from "@/core/types";
import type { CaseRow } from "@/server/contracts";

export const KIND: Record<RequestKind, { label: string; plural: string; icon: LucideIcon }> = {
  bill: { label: "Bill", plural: "Bills", icon: FileText },
  bank_change: { label: "Bank change", plural: "Bank changes", icon: ArrowLeftRight },
  contact_change: { label: "New contact", plural: "New contacts", icon: ContactRound },
  new_vendor: { label: "New vendor", plural: "New vendors", icon: Building2 },
  payroll_change: { label: "Payroll change", plural: "Payroll changes", icon: WalletCards },
};

export type Tone = "ok" | "warn" | "bad" | "risk" | "idle";
export const TONE_TEXT: Record<Tone, string> = { ok: "text-ok", warn: "text-warn", bad: "text-bad", risk: "text-risk", idle: "text-ink-3" };
export const TONE_SOFT: Record<Tone, string> = { ok: "bg-ok-soft", warn: "bg-warn-soft", bad: "bg-bad-soft", risk: "bg-risk-soft", idle: "bg-raised" };

export const RULING: Record<Ruling, { label: string; tone: Tone; icon: LucideIcon }> = {
  proven: { label: "Proven", tone: "ok", icon: CircleCheck },
  not_proven: { label: "Not proven", tone: "warn", icon: CircleHelp },
  contradicted: { label: "Contradicted", tone: "bad", icon: CircleX },
};

/** With the evidence rule off, the engine passes a request without checking it. That must never look proven. */
export const rulingLook = (r: RulingResult) => (r.ruling === "proven" && r.reason.startsWith("Not checked") ? { label: "Not checked", tone: "risk" as Tone, icon: ShieldAlert } : RULING[r.ruling]);

export const STATUS: Record<CaseStatus, { label: string; tone: Tone; icon: LucideIcon }> = {
  new: { label: "New", tone: "idle", icon: CircleDashed },
  investigating: { label: "Checking", tone: "idle", icon: CircleDashed },
  needs_call: { label: "Needs a call", tone: "warn", icon: PhoneCall },
  needs_approval: { label: "Needs approval", tone: "warn", icon: UserRound },
  ready: { label: "Ready to pay", tone: "ok", icon: Banknote },
  paid: { label: "Paid, waiting to hear", tone: "idle", icon: Hourglass },
  done: { label: "Done", tone: "ok", icon: CircleCheck },
  held: { label: "Held", tone: "warn", icon: CircleHelp },
  rejected: { label: "Rejected", tone: "bad", icon: CircleX },
  recovering: { label: "Getting money back", tone: "risk", icon: ShieldAlert },
};

/** What a list row says at its end. Missing money matters more than the ruling that let it go. */
export const rowLook = (r: Pick<CaseRow, "status" | "ruling">): { label: string; tone: Tone; icon: LucideIcon } =>
  r.status === "recovering" ? { ...STATUS.recovering, label: "Money missing" } : RULING[r.ruling];

export type GroupId = "needs" | "progress" | "held" | "done";
export const GROUPS: { id: GroupId; label: string; statuses: CaseStatus[]; empty: string }[] = [
  { id: "needs", label: "Needs you", statuses: ["needs_call", "needs_approval", "recovering"], empty: "Nothing is waiting for a person." },
  { id: "progress", label: "In progress", statuses: ["new", "investigating", "ready", "paid"], empty: "Nothing is moving right now." },
  { id: "held", label: "Held", statuses: ["held"], empty: "Nothing is on hold." },
  { id: "done", label: "Done", statuses: ["done", "rejected"], empty: "Nothing is finished yet." },
];
export const FINISHED_STATUS: readonly CaseStatus[] = ["done", "rejected"];
export const groupOf = (row: Pick<CaseRow, "status">): GroupId => GROUPS.find((g) => g.statuses.includes(row.status))!.id;

export const PARTY: Record<PartyKind, { label: string; icon: LucideIcon; text: string; soft: string; border: string; bg: string }> = {
  mailbox: { label: "Mailbox", icon: Mail, text: "text-mailbox", soft: "bg-mailbox-soft", border: "border-mailbox", bg: "bg-mailbox" },
  phone: { label: "Phone", icon: Phone, text: "text-phone", soft: "bg-phone-soft", border: "border-phone", bg: "bg-phone" },
  portal: { label: "Vendor portal", icon: Globe, text: "text-portal", soft: "bg-portal-soft", border: "border-portal", bg: "bg-portal" },
  employee: { label: "Our employee", icon: UserRound, text: "text-employee", soft: "bg-employee-soft", border: "border-employee", bg: "bg-employee" },
};
export const partyKind = (p: Party) => p.slice(0, p.indexOf(":")) as PartyKind;
export const partyValue = (p: Party) => p.slice(p.indexOf(":") + 1);

/** What a gateway tool does, in plain words. */
export function toolName(tool: string): string {
  const t = tool.toLowerCase();
  if (t.includes("ticket")) return "Ask for a payment ticket";
  if (t.includes("mail") || t.includes("message")) return "Send an email";
  if (t.includes("transfer") || t.includes("payout") || t.includes("execute") || t.includes("pay")) return "Send money";
  if (t.includes("approv")) return "Approve a payment";
  const w = tool.replace(/[._-]+/g, " ").trim();
  return w[0].toUpperCase() + w.slice(1);
}

export const EVIDENCE_ICON: Record<EvidenceKind, LucideIcon> = {
  email: Mail, attachment: Paperclip, portal_entry: Globe, phone_call: PhoneCall, purchase_order: ShoppingCart, receipt: PackageCheck,
  payment_history: History, contract: ScrollText, receipt_check: Banknote, listing: NotebookTabs,
};

/** The gateway names the ticket by its id. People get the sentence, and the id stays under "Exact call". */
export const noTicketId = (message: string) => message.replace(/^Ticket \S+ was not issued by the verifier/, "This ticket was made up").replace(/^Ticket \S+ was already used/, "This ticket was already used");
