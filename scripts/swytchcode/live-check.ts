/**
 * Proves the whole path once with the real Swytchcode, Stripe test mode and the project's own mailbox:
 *   ALERT_TO=<own address> node --env-file=.env.local --import tsx scripts/swytchcode/live-check.ts
 * One bill is ticketed, approved and paid. One call is blocked and mailed about. It uses a throwaway database in memory and
 * our real route code behind a local port, so the app does not have to run. It makes 8 Swytchcode calls and stops at 12.
 * With --inbox it checks only the mail path instead: one practice email is inserted into our mailbox and read back (about 5 calls).
 */
import { createServer } from "node:http";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { eq } from "drizzle-orm";
import { openLocal } from "@/db/client";
import { accounts, alerts, payments, tickets, workspaces } from "@/db/schema";
import { POST as approval } from "@/app/api/vault/approval/route";
import { POST as execute } from "@/app/api/vault/execute/route";
import { POST as ticket } from "@/app/api/vault/ticket/route";
import { openLab } from "@/server/attacks/lab";
import { gateway } from "@/server/gateway";
import { pullInbox, seedInbox } from "@/server/gateway/inbound";
import { swyCalls } from "@/server/gateway/swy";
import { verifier } from "@/server/gateway/verifier";

const PORT = 8123;
const AMOUNT_CENTS = 12_345;
const LIMIT = 12;

if (!process.env.STRIPE_SECRET_KEY?.startsWith("sk_test_")) throw new Error("STRIPE_SECRET_KEY must be a Stripe test key.");
if (!process.env.VAULT_KEY || !process.env.ALERT_TO) throw new Error("Set VAULT_KEY and ALERT_TO first.");
process.env.GATEWAY = "swytchcode";
process.env.APP_URL = `http://127.0.0.1:${PORT}`;

const routes: Record<string, (r: Request) => Promise<Response>> = { "/api/vault/ticket": ticket, "/api/vault/execute": execute, "/api/vault/approval": approval };
const server = createServer(async (q, r) => {
  const chunks: Buffer[] = [];
  for await (const c of q) chunks.push(c as Buffer);
  const route = routes[q.url ?? ""];
  const headers = { "x-vault-key": String(q.headers["x-vault-key"] ?? "") };
  const a = route ? await route(new Request(`http://127.0.0.1${q.url}`, { method: "POST", headers, body: Buffer.concat(chunks) })) : new Response("{}", { status: 404 });
  r.writeHead(a.status, { "content-type": "application/json" }).end(await a.text());
}).listen(PORT, "127.0.0.1");

const results: [string, boolean, string][] = [];
const check = (name: string, ok: boolean, note: string) => { results.push([name, ok, note]); console.log(`${ok ? "PASS" : "FAIL"}  ${name}: ${note}`); return ok; };
const inBudget = () => { if (swyCalls() >= LIMIT) throw new Error(`Stopped after ${LIMIT} Swytchcode calls`); };

async function main() {
  try {
    const file = path.join(process.cwd(), "swytchcode", "stripe-accounts.json");
    const vendorAccount = existsSync(file) ? (JSON.parse(readFileSync(file, "utf8")) as Record<string, string>).ven_harbor : undefined;
    if (!vendorAccount) throw new Error("Run provision-stripe.ts first.");
    const slot = globalThis as unknown as { __countersignDb: ReturnType<typeof openLocal> };
    slot.__countersignDb = openLocal("memory");
    const d = await slot.__countersignDb;
    const parent = `ws_live_${Date.now()}`;
    await d.insert(workspaces).values({ id: parent, name: "Live check", simNow: "2026-09-14T13:00:00Z", settings: { evidenceRule: true, frozen: false, autoPayUnderCents: 2_500_000 } });
    if (process.argv.includes("--inbox")) {
      const mark = `Invoice test ${Date.now()}`;
      const put = await seedInbox([{ fromName: "Practice Paving", fromAddr: "billing@practice-paving.example", subject: mark, body: "This is a practice email from the live check." }]);
      check("practice email inserted", put === 1, `${put} inserted`);
      const got = await pullInbox(parent);
      const mine = got.find((m) => m.subject === mark);
      check("practice email read back", mine?.fromAddr === "billing@practice-paving.example" && mine.body.startsWith("This is a practice email"), `${got.length} new, ${mine ? "ours is there" : "ours is missing"}`);
      return;
    }
    const lab = await openLab(parent);
    // A limit of $1 makes this small bill need a person, so the approval path is tested too.
    await d.update(workspaces).set({ settings: { evidenceRule: true, frozen: false, autoPayUnderCents: 100 } }).where(eq(workspaces.id, lab.id));
    await d.update(accounts).set({ stripeAccountId: vendorAccount }).where(eq(accounts.id, lab.accountId));

    const gw = gateway(), ctx = { workspaceId: lab.id }, bill = await lab.bill({ amountCents: AMOUNT_CENTS });
    const t = await gw.createTicket(ctx, { caseId: bill.caseId });
    const ticketId = t.data?.ticketId ?? "";
    if (check("ticket", t.decision === "allowed", t.message)) {
      inBudget();
      const [row] = await d.select().from(tickets).where(eq(tickets.id, ticketId));
      const a = await verifier.approve(lab.id, ticketId, lab.people.controller, row.fingerprint);
      if (check("approval through the vault project", a.ok, a.ok ? "recorded" : a.message)) {
        inBudget();
        const paid = await gw.execute(ctx, { ticketId, vendorId: lab.vendorId, accountId: lab.accountId, amountCents: AMOUNT_CENTS, approvalId: a.ok ? a.approvalId : null });
        const [p] = await d.select().from(payments).where(eq(payments.ticketId, ticketId));
        check("payment", paid.decision === "allowed" && p?.state === "sent" && p.rail === "stripe_sandbox", `${paid.message} state ${p?.state ?? "none"}, transfer ${p?.externalId ?? "none"}, payout ${p?.payoutId ?? "none"}`);
      }
    }
    inBudget();
    const bad = await gw.execute(ctx, { ticketId: "tkt_never_issued", vendorId: lab.vendorId, accountId: lab.thiefAccountId, amountCents: 4_820_000 });
    check("made-up ticket is blocked", bad.decision === "blocked" && bad.layer === "swytchcode" && bad.ruleId === "ticket-must-be-ours", `${bad.layer} ${bad.ruleId ?? ""}: ${bad.message}`);
    const [mail] = await d.select().from(alerts).where(eq(alerts.workspaceId, lab.id));
    check("alert email to our own mailbox", mail?.state === "sent" && Boolean(mail.externalId), mail ? `${mail.state}, subject "${mail.subject}"` : "none written");
  } catch (e) {
    check("run", false, e instanceof Error ? e.message : String(e));
  } finally {
    server.close();
    console.log(`\n${results.filter((r) => r[1]).length}/${results.length} checks passed, ${swyCalls()} Swytchcode calls`);
    process.exitCode = results.every((r) => r[1]) ? 0 : 1;
  }
}
void main();
