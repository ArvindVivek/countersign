/**
 * Makes Stripe test accounts for the practice vendors and puts test money in the balance. Setup only: payments never use
 * this path, they go through Swytchcode.
 *   node --env-file=.env.local --import tsx scripts/swytchcode/provision-stripe.ts
 * Vendors already in swytchcode/stripe-accounts.json are left alone, so it can be run again.
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

const FILE = path.join(process.cwd(), "swytchcode", "stripe-accounts.json");
/** Enough for many runs of the $48,200 story bill. */
/** Enough for one day at the shared bank limit in policies.json. Stripe takes at most $999,999.99 in one test charge. */
const FLOAT_CENTS = 300_000_000, MOST_AT_ONCE = 99_999_999;
const VENDORS: Record<string, string> = {
  ven_harbor: "Harbor Paving", ven_northside: "Northside Electric", ven_keystone: "Keystone Concrete", ven_summit: "Summit HVAC",
};
const key = process.env.STRIPE_SECRET_KEY ?? "";
if (!key.startsWith("sk_test_")) throw new Error("STRIPE_SECRET_KEY must be a Stripe test key. Nothing was done.");

type Json = { id?: string; error?: { message?: string }; [k: string]: unknown };
async function stripe(method: "GET" | "POST", url: string, body?: object): Promise<Json> {
  const v2 = url.startsWith("/v2");
  const headers: Record<string, string> = { Authorization: `Bearer ${key}`, "Content-Type": v2 ? "application/json" : "application/x-www-form-urlencoded" };
  if (v2) headers["Stripe-Version"] = "2026-06-24.dahlia";
  const r = await fetch(`https://api.stripe.com${url}`, { method, headers, body: body && (v2 ? JSON.stringify(body) : new URLSearchParams(body as Record<string, string>)) });
  const j = (await r.json()) as Json;
  if (!r.ok) throw new Error(`Stripe ${url.split("?")[0]}: ${r.status} ${j.error?.message ?? ""}`);
  return j;
}

type Recipient = { recipient?: { capabilities?: { stripe_balance?: { stripe_transfers?: { status?: string } } } } };
const canReceive = (a: Json) => (a.configuration as Recipient | undefined)?.recipient?.capabilities?.stripe_balance?.stripe_transfers?.status === "active";

/** Stripe's own test identity and test bank numbers. No real person or bank is named. */
async function vendorAccount(short: string, name: string): Promise<string> {
  const email = `${short}@example.com`;
  const made = await stripe("POST", "/v2/core/accounts", {
    contact_email: email, display_name: `${name} (test)`, dashboard: "none",
    identity: {
      country: "us", entity_type: "individual", attestations: { terms_of_service: { account: { date: new Date().toISOString(), ip: "127.0.0.1" } } },
      individual: {
        given_name: "Jenny", surname: "Rosen", email, phone: "0000000000", date_of_birth: { day: 1, month: 1, year: 1901 },
        address: { line1: "address_full_match", city: "Columbus", state: "OH", postal_code: "43215", country: "us" }, id_numbers: [{ type: "us_ssn_last_4", value: "0000" }],
      },
    },
    configuration: { recipient: { capabilities: { stripe_balance: { stripe_transfers: { requested: true } } } } },
    defaults: { profile: { business_url: "https://accessible.stripe.com", product_description: "Practice vendor for a payment demo" }, responsibilities: { fees_collector: "application", losses_collector: "application" } },
    include: ["configuration.recipient"],
  });
  const id = made.id!;
  await stripe("POST", `/v1/accounts/${id}/external_accounts`, {
    "external_account[object]": "bank_account", "external_account[country]": "US", "external_account[currency]": "usd",
    "external_account[routing_number]": "110000000", "external_account[account_number]": "000123456789",
  });
  for (let i = 0; i < 10; i++) {
    if (canReceive(await stripe("GET", `/v2/core/accounts/${id}?include[0]=configuration.recipient`))) return id;
    await new Promise((r) => setTimeout(r, 1500));
  }
  throw new Error(`${name}: Stripe has not switched transfers on yet (${id}).`);
}

async function balance(): Promise<number> {
  const b = (await stripe("GET", "/v1/balance")).available as { amount: number; currency: string }[];
  return b.find((x) => x.currency === "usd")?.amount ?? 0;
}

async function main() {
  const known: Record<string, string> = existsSync(FILE) ? JSON.parse(readFileSync(FILE, "utf8")) : {};
  const made = await Promise.allSettled(Object.entries(VENDORS).map(async ([short, name]) => {
    known[short] ??= await vendorAccount(short, name);
    console.log(`${name}: ${known[short]}`);
  }));
  // Written even when one vendor failed, so the accounts that were made are not made again.
  const inOrder = Object.fromEntries(Object.keys(VENDORS).filter((v) => known[v]).map((v) => [v, known[v]]));
  writeFileSync(FILE, `${JSON.stringify(inOrder, null, 2)}\n`);
  const failed = made.find((m) => m.status === "rejected");
  if (failed) throw failed.reason;
  const before = await balance();
  let missing = Math.max(0, FLOAT_CENTS - before);
  while (missing > 0) {
    const amount = Math.min(missing, MOST_AT_ONCE);
    await stripe("POST", "/v1/payment_intents", {
      amount: String(amount), currency: "usd", payment_method: "pm_card_bypassPending", confirm: "true",
      "automatic_payment_methods[enabled]": "true", "automatic_payment_methods[allow_redirects]": "never", description: "Practice money",
    });
    missing -= amount;
  }
  const usd = (cents: number) => `$${(cents / 100).toFixed(2)}`;
  console.log(`test balance was ${usd(before)}, now ${usd(await balance())}`);
}
main().catch((e) => { console.error(e instanceof Error ? e.message : e); process.exit(1); });
