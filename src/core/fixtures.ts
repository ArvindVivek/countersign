/** Small builders shared by the core tests. */
import type { Claim, Contact, Evidence, RequestKind } from "./types";

export const T0 = "2026-09-14T13:00:00Z";
export const daysFrom = (n: number, from = T0) => new Date(Date.parse(from) + n * 86_400_000).toISOString();

export const contact = (id: string, over: Partial<Contact> = {}): Contact => ({
  id, ownerId: "ven_harbor", channel: "phone", value: "(555) 555-0100", label: `contact ${id}`, origin: "contract",
  state: "trusted", validFrom: "2025-03-01T00:00:00Z", ...over,
});
export const PHONE = "phone:+15555550100" as const;
export const MAILBOX = "mailbox:dana@harborpaving.com" as const;
export const phone = contact("con_phone");
export const mail = contact("con_mail", { channel: "email", value: "dana@harborpaving.com" });
export const newPhone = contact("con_new", {
  value: "(555) 555-0199", origin: "request", state: "unconfirmed", validFrom: "2026-05-04T00:00:00Z",
});
export const contacts = [phone, mail, newPhone];

export const FACT = "ven_harbor.account=acc_7731";
export const claim = (kind: RequestKind, over: Partial<Claim> = {}): Claim =>
  ({ factKey: FACT, kind, forgers: [MAILBOX], requesterId: null, ...over });
export const item = (id: string, over: Partial<Evidence> = {}): Evidence => ({
  id, factKey: FACT, kind: "email", label: id, result: "confirmed", forgers: [MAILBOX], at: T0, ...over,
});
export const email = item("email", { contactId: "con_mail" });
export const call = item("call", {
  kind: "phone_call", forgers: [PHONE, "employee:per_luis"], contactId: "con_phone", recordedCall: true,
});
export const order = item("order", { kind: "purchase_order", forgers: ["employee:per_rosa"] });
export const receipt = item("receipt", { kind: "receipt", forgers: ["employee:per_sam"] });
