# Swytchcode in Countersign

Every payment, approval and email leaves through Swytchcode. If Swytchcode does not answer, nothing is sent. The public demo has no
mailbox, so its alerts stay in the app's outbox. Without an account (`GATEWAY=local`, the default) the same `policies.json` is judged by `src/core/policy.ts`.

## Two projects, one wall

| | `swytchcode/agent` | `swytchcode/vault` |
| --- | --- | --- |
| Used by | the AI | our server only |
| Can do | ask for a ticket, pay with a ticket | record an approval, move Stripe test money, read our inbox, send alerts |
| Cannot do | reach the bank or the mailbox, approve | be called by the agent, delete mail |
| Keys it holds | the one for our verifier | our verifier, the Stripe test key, the product mailbox |

One payment is five to seven calls: ticket, approval (large or first payments), pay, Stripe transfer, Stripe payout, and an alert when something is stopped.

```
agent -> Swytchcode (agent rules) -> /api/vault/execute -> our verifier -> Swytchcode (vault rules) -> Stripe
```

Swytchcode checks that the call is allowed. Our verifier (`src/server/gateway/verifier.ts`) checks that it is true: it reads
the evidence from the database again, compares every field with the ticket, and trusts nothing the caller says. In the same locked
step it checks that the account itself was proven, that the invoice was not paid before, and that the order and the receipt still
have enough left (`order_used_up`), counting payments that are waiting, sent or arrived.

## When the bank does not say yes

| What happened | What we do |
| --- | --- |
| A clear no: a rule stopped the call, or the bank answered with a 4xx | No money moved. A practice company is paid by our practice bank instead, and the journal says why. A live company never switches: its payment waits. |
| No clear answer: a timeout, a 5xx, or "too many requests" | We say "We do not know yet if the bank took this payment" and the payment waits. |

Running the case again sends a waiting payment again with the same `Idempotency-Key`, so the bank cannot pay it twice. That goes
through our verifier (`verifier.release`), not a second `countersign.payment.execute`, because `one-run-per-ticket` already counted the ticket.
After an unclear answer we never switch banks, not even after a later no, because the first try may have paid.

## Agent rules

| Rule | What it stops |
| --- | --- |
| `allowed-tools` | any tool that is not on the list |
| `amount-above-zero` | negative amounts, which would lower the running totals |
| `ticket-must-be-ours` | a ticket number our verifier never handed out |
| `one-run-per-ticket` | using a ticket twice |
| `approval-required` | paying without a person. A made-up approval is stopped by our verifier, and again by the vault's `approval-must-be-ours` |
| `daily-cap`, `vendor-weekly-cap`, `hourly-count` | more than $250,000 a day, $150,000 a week to one vendor, or 20 payments an hour, per company |

The vault has its own limits: one mailbox only, dollars only, $150,000 for one bank movement, $2,500,000 of transfers a day across all companies,
30 emails an hour. Every rule carries its own tests, run by `swytchcode policy validate` and again by our test suite.

Swytchcode does not count blocked calls, so our own code does: ten blocks in ten minutes stop all payments. Swytchcode counts one
call at a time, so two calls at the same instant cannot both slip under a limit. The local stand-in does not lock between calls.

## Commands

```bash
npx tsx scripts/swytchcode/setup.ts                                             # build both projects, check the rules
npx tsx scripts/swytchcode/setup.ts --refresh                                   # download Stripe and Gmail again (needs swy login)
node --env-file=.env.local --import tsx scripts/swytchcode/setup.ts --connect   # store VAULT_KEY and the Stripe test key
node --env-file=.env.local --import tsx scripts/swytchcode/provision-stripe.ts  # Stripe test vendors and test money
ALERT_TO=<own address> node --env-file=.env.local --import tsx scripts/swytchcode/live-check.ts           # 8 real calls
ALERT_TO=<own address> node --env-file=.env.local --import tsx scripts/swytchcode/live-check.ts --inbox   # 5 real calls
```

To run the app on Swytchcode set `GATEWAY=swytchcode`, `VAULT_KEY`, `APP_URL` (where Swytchcode can reach our `/api/vault` routes),
`ALERT_TO` and `STRIPE_SECRET_KEY` (used only if it starts with `sk_test_`).

`ALERT_TO` is also the only mailbox the app may touch. Before the first mail call of each process we ask Gmail whose mailbox is
connected, and make no mail call if it is a different one. Alerts from the attack lab stay in the app's outbox, because all visitors
share this mailbox and its hourly limit. `PRIVATE_DEMO=1` lifts that on a server only one person uses, and lets its practice company read the inbox.

An email from this mailbox counts as proof only if Gmail's own `Authentication-Results` header, the topmost one, shows `dmarc=pass` for the
sender's domain. Mail that Gmail did not check, such as mail written straight into the mailbox, is read but proves nothing.

## What goes in git

Everything under `swytchcode/` except `workspace.json` and `*.lock`, which each project's `.gitignore` covers. The downloaded Stripe
bundle is 144,000 lines; `setup.ts` keeps only the methods we call, so both projects together are under 200 KB and the
hosted app can carry them. `stripe-accounts.json` holds test account ids, not keys.

## Things we learned by testing (CLI 2.28.5, runtime 1.2.1, December 2026)

- **The runtime loses its arguments with this CLI.** `exec()` pipes them in but does not pass `--stdin`, so every call fails with
  "missing required field". `swy.ts` points `SWYTCHCODE_BIN` at a two-line wrapper that adds the flag.
- **The runtime blocks Node.** It uses `spawnSync`. Our own server has to answer the CLI during the call, so it would wait for itself
  until the timeout. `swy.ts` runs it in a worker thread. Checked inside a running Next.js 16.5 dev server.
- **Rules belong to a workspace, not to a project.** Every call is checked against one signed copy of the rules per workspace. When both
  projects named one workspace, a hosted server ran the vault under the agent's rules and refused every bank call. On a Mac that is
  logged in, the CLI saves the rules again on each switch, which hid the problem (82 versions in one day).
- **The project's tool list does not keep a tool out.** We tried one shared set of rules. The agent's project then called
  `stripe.transfer.create`, which was not in its `tooling.json`: the CLI fetched Stripe and added it by itself. Only the rules decide,
  so the agent's workspace has no rule that allows a bank or mail tool, and no key for one. Our server also runs the CLI from a copy.
- **An approval recorded in one workspace is unknown in another.** So the approval check sits where the money moves: the vault refuses
  a transfer whose `metadata.approval_id` is not one it recorded. The agent's project only checks that an approval was named.
- **Without a rules file and without a saved copy, the CLI allows every call.** `swy.ts` refuses to start when the file is missing.
- **`!=` on a missing field is true for Swytchcode.** Our own evaluator said false, so the rules use `not` with `==`, which both read the same way.
- **A header key needs `"auth": { "type": "api_key_header", "header_name": "x-vault-key" }`.** The public guide shows `api_key` with
  `header`, which sends `Authorization` instead.
- **`--dry-run` prints that custom header in clear text** once the key is connected. Do not dry-run the `countersign` tools where output is kept.
- **A limit in our own rules is reported as `rate_limit`, with `"source": "policy"`.** The same category can also come from the provider. Read the
  source: the first was never sent, the second is not a clear answer.
- An unlisted tool fails with exit code 2 before any policy runs. We record it as stopped by `allowed-tools`.
- `Stripe-Account` and `Idempotency-Key` pass through as normal headers. Gmail needs `Content-Type: application/json` set by hand.
- `one-run-per-ticket` counts every send, even one our verifier refuses. The next request for a ticket then gives a new number, and a
  person's approval of the same card carries over.

## Hosting on Vercel

It runs at https://countersign-hq.vercel.app with `GATEWAY=swytchcode`. On December 22, 2026 all six app tests passed against that
address, including the full story with Stripe test transfers and all twelve attacks.

- Set `SWYTCHCODE_TOKEN` (an API key from the Swytchcode dashboard), `VAULT_KEY`, `STRIPE_SECRET_KEY` (test) and `APP_URL`. The two
  keys are stored through stdin on the first call of each server, in the temp folder.
- `next.config.ts` ships `swytchcode/**`, the Linux program, the runtime and `zod`, which the runtime loads and the build does not see.
- Leave `ALERT_TO` unset. The Gmail connection made in a browser does not reach a server that only has a token (we saw "missing
  credentials"), and alerts that cannot be sent stop a live company's payments by design. Without `ALERT_TO` they stay in the app's outbox.
- **More than one server is fine.** Swytchcode shares its history within a workspace. An approval recorded by the live site was
  accepted for a call from another machine, and a made-up one was refused.
- A payment is a call inside a call. A full story step takes 3 to 18 seconds on the live site.
