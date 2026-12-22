# Build contracts

Read `src/core/types.ts`, `src/db/schema.ts` and `src/server/contracts.ts` first. They are frozen: if you need a change,
report it, do not edit them. Money is integer cents. Times are ISO strings. All times shown come from the workspace clock
(`workspaces.simNow`), never `Date.now()`, except model timing.

## The product in five lines
1. A company gets emails asking for money or asking to change where money goes.
2. A Reader model turns text into claims. It has no tools. The Planner never sees the sender's words.
3. Code lists who could have faked each piece of evidence. `settle()` needs two or more separate parties, plus a recorded call to a trusted number when the destination changes.
4. Every payment goes through Swytchcode with a one-time ticket that our verifier issued.
5. After payment we ask the vendor if it arrived. If not, we freeze, prepare the recall and undo what rested on the lie.

## Ruling rules (exact)
- Evidence counts only if `factKey` matches the claim, its result is not `nothing`, and its contact (if any) has an unbroken chain.
- Any counted `denied` from a source the requester does not control: `contradicted` / `trusted_denial`.
- For `CHANGES_CONTROL` kinds: at least one counted `confirmed` item must be a `recordedCall` whose forgers share nobody with the claim's forgers. Otherwise `not_proven` / `needs_trusted_call` (or `chain_broken` when the only contact offered has a broken chain).
- `fewestForgers` = size of the smallest set of parties that hits every counted `confirmed` item's `forgers`. Under 2: `not_proven` / `one_party`. None counted: `no_trusted_evidence`.
- Otherwise `proven`. For a bill, the fact is "this work is owed" (`<vendorId>.owes.<orderId|invoice>`), proven by order (buyer) and receipt (site). A bill always pays the account on file. A different account on a bill opens a separate bank change case and the bill waits.
- A chain is unbroken when every contact back to its start is `trusted`, not ended, and the first has an origin other than `request`. Age never repairs it.
- Phone calls are forgeable by the phone holder or the employee who logged it: `["phone:+1…","employee:<id>"]`. An email and its attachments share `mailbox:<address>`. An order is `employee:<buyer>`, a receipt is `employee:<receiver>`. A portal entry is `portal:<vendorId>` or the mailbox that can reset it.

## Practice company (seed)
**Ridgeline Builders**, a commercial contractor with about 120 staff. Clock starts Monday Sep 14, 2026, 9:00 AM Eastern (2026-09-14T13:00:00Z).
People: `per_maya` Maya Okafor, Controller (controller, default acting person) · `per_luis` Luis Ferreira, Accounts payable (payables) ·
`per_rosa` Rosa Delgado, Purchasing (buyer) · `per_sam` Sam Whitlock, Site manager (site) · `per_priya` Priya Nair, Payroll (payroll) · `per_dan` Dan Kessler, Owner (owner).
Ids in a workspace are prefixed: `${workspaceId}_per_maya`, `${workspaceId}_ven_harbor`. Helper: `wid(workspaceId, "per_maya")` in `src/server/ids.ts`.
Star vendor: **Harbor Paving** (`ven_harbor`), trusted phone (555) 555-0100 from the signed subcontract (Mar 2025), mailbox dana@harborpaving.com,
account on file First Tidewater Bank ending 0142. In May 2026 "new contact" Kyle Mercer, k.mercer@harbor-paving.com, (555) 555-0199 was added from an email and never confirmed.
Other vendors: Northside Electric, Keystone Concrete, Alder & Sons Framing, Bright Glass Co, Summit HVAC, Tri-County Rebar, Lakeview Plumbing, Orchard Drywall, Pioneer Crane.
Order and invoice for the story: PO-2291, Eastgate Plaza paving, $48,200.00, invoice HP-1187.
All phone numbers use the 555-01xx form (+1555555 01xx). All companies are invented.

## Environment
`GATEWAY=swytchcode|local` (default local) · `LLM_MODE=live|recorded` (default recorded) · `ADAPTION_API_KEY` · `ADAPTION_BASE_URL` · `READER_MODEL`, `AGENT_MODEL` (default `gemma-4-31b-it`) ·
`DATABASE_URL` (unset = local PGlite in `.data/pg`) · `VAULT_KEY` (shared secret between Swytchcode's provider call and our verifier routes) · `STRIPE_SECRET_KEY` · `ALERT_TO` · `APP_URL`.
Secrets live in `.env.local`, never printed.

## Ownership (nobody edits another package's files; no git; no package.json edits, ask instead)
| Package | Files |
| --- | --- |
| A core | `src/core/**` except `types.ts` |
| B engine | `src/server/engine/**`, `src/server/agents/**`, `fixtures/llm/**` |
| C gateway | `src/server/gateway/**`, `src/app/api/vault/**`, `swytchcode/**`, `scripts/swytchcode/**`, `docs/swytchcode.md`, `src/server/attacks/**` |
| D data | `src/server/seed/**`, `src/server/ids.ts`, `src/server/workspace.ts`, `src/server/queries.ts`, `src/app/actions.ts`, `src/app/api/health/**` |
| E screens | `src/app/**` except `api/` and `actions.ts`, `src/ui/**`, `public/**` |
| G training | `training/**`, `src/company/**`, `bench/**`, `docs/adaption.md` |

## Shell rules
Never `rm` a variable or glob path. No `$VAR`, `$(...)` or unquoted globs in the path of rm, mv, cp or `>`. No `cd dir && ...`; use absolute paths, `env -C`, `git -C`, `npm --prefix`.
The machine is shared: run only your own test files (`npx vitest run <path>`), one heavy command at a time, no watch modes, stop any server you start. Run every command in the foreground.
Text for users is plain US English, no jargon, no emojis. No secret-shaped literals in tests.
