@AGENTS.md

# Countersign: operating manual

Countersign rules on requests to pay money or to change where money goes. Read `docs/ARCHITECTURE.md` for how it works and
`docs/CONTRACTS.md` for the frozen contracts, the seed company and the environment list.

## Commands
```bash
npm run dev                   # http://localhost:3000, no keys needed
npm run gate                  # unit tests, types, lint, build, browser tests. Run before you say something works
npx vitest run src/core       # one folder of tests
npm run e2e                   # needs a build first. Port 3333, throwaway database, saved answers
npm run demo:check            # are the trained Reader, Adaption, Swytchcode, Gmail and Stripe ready? See docs/demo-setup.md
npm run demo                  # everything real on port 3210, for recording
npx tsx bench/run.ts          # money benchmark, rewrites bench/results/*.json
npx playwright test -c e2e-hosted.config.ts   # the same browser tests on the public site: real calls, real quota
```
Swytchcode setup and live checks are in `docs/swytchcode.md`, training is in `docs/adaption.md`.

## Folders
| Path | What |
| --- | --- |
| `src/core` | Pure rules: `settle.ts`, `chain.ts`, `thief.ts`, `unwind.ts`, `policy.ts`. No database, network or clock |
| `src/server/engine` | The LangGraph graph (`graph.ts`), intake, checks, changes, recovery |
| `src/server/agents` | Reader, Investigator, Planner, Reporter, `llm.ts` (every model call), `wall.ts` |
| `src/server/gateway` | Swytchcode (`swy.ts`), local stand-in, `verifier.ts`, bank, mail, alerts |
| `src/server/attacks`, `src/server/seed` | Attack lab, practice company and the steps the guide runs |
| `src/app`, `src/ui` | Pages, server actions, screens. The public page is `src/ui/site` |
| `src/ui/live` | Live work: `work.tsx` runs an action and follows the journal (`src/server/live.ts`), system map, calls, and the landing page's player |
| `src/ui/kit` | Shared parts: cards, buttons, page frame, and the seal (`seal.tsx`) |
| `src/company`, `bench`, `training` | Email generator, benchmarks, training data and the Adaption script |
| `swytchcode/agent`, `swytchcode/vault` | The two Swytchcode projects. `policies.json` holds the rules |
| `fixtures/llm` | Saved model answers |
| `drizzle` | Migrations |

## Environment
`.env.example` explains every variable. Real values are in `.env.local`, the hosted ones in `.env.hosted`. Both are ignored by
git: never print, log or commit them.

## Rules that must stay true
- No model output can create proof, choose an account, approve a payment or reach the bank.
- `src/core` stays pure. Money is whole cents. Times come from the workspace clock (`simNow`), never `Date.now()`.
- The verifier reads everything again from the database and trusts nothing the caller sends.
- Every rule in `policies.json` has its own tests, and the local evaluator must agree with Swytchcode.
- Stripe is test mode only. The code ignores any key that does not start with `sk_test_`.
- The design rules in `docs/design.md` hold: one picture (the seal), color only for statuses (the public page may use more), glass only for things
  that float, and as few words as possible.
- Text for users is plain US English. No customer claims: the companies are made up.

## Gotchas and their causes
- **Hosted queries hang forever.** The Postgres pooler shares connections between transactions and never answers a second
  query sent before the first is done. Keep `max_pipeline: 1` and `prepare: false` in `src/db/client.ts`.
- **The vault refuses every bank call.** Swytchcode rules belong to a workspace, not to a project. The two projects must name
  two different workspaces. A Mac that is logged in hides the mistake, because the CLI saves the rules again on each switch.
- **A tool appears that nobody added.** The CLI downloads and adds a tool that is missing from `tooling.json`. Only the rules
  keep a tool out, so `swy.ts` runs from a copy in the temp folder. Check `swytchcode/` for changes after using the CLI by hand.
- **Without a rules file the CLI allows everything.** `swy.ts` refuses to start then. Do not soften that check.
- **"missing required field" on every call.** Runtime 1.2.1 leaves out `--stdin`. The wrapper in `swy.ts` adds it.
- **A call waits for itself.** The runtime blocks Node, and our own server has to answer in the middle. Keep the worker thread.
- **`--dry-run` prints the vault key** in clear text. Do not use it on `countersign` tools where output is kept.
- **A changed prompt loses its saved answers.** The file name in `fixtures/llm` is a hash of the prompt, the input and the
  model. In `recorded` mode a missing answer falls back to plain code without an error. Record again with
  `LLM_MODE=auto LLM_RECORD=1`, then play the story once.
- **`LLM_MODE`:** `recorded` never calls the model. `auto` uses a saved answer first, so the story is free to replay, and
  asks the model for new text. `live` always asks. The public site uses `auto`.
- **The Reader prompt is part of the training data.** If `reader-prompt.ts` changes, the trained model no longer fits it.
  It also learned its instructions in the user turn, so `llm.ts` sends them there when `READER_BASE_URL` is set.
- **A new migration seems to empty the local database.** The local folder is named after the number of migrations
  (`.data/pg-2`), so a changed schema starts a new copy.
- **`npm run start` fails on the first page with "APP_SECRET is not set".** A production build needs it. `npm run dev` does not.
- **`.env.local` is read by `npm run dev` and `npm run start`.** If it sets `GATEWAY=swytchcode`, local clicks make real calls.
- **Mail.** Never connect or use the owner's personal Gmail. The connect page accepts whichever account is picked, so only the
  project's own mailbox goes in `ALERT_TO`, and the app makes no mail call when the connected address is a different one.
- **The run on the landing page is a real one.** `src/ui/site/run.json` is `/app/progress?case=1056` after the second call, with the
  email from case 1055 put first. Record it again when the events change. `seal.png` is the glass seal, used in the share image.
- **Hydration error only with reduced motion.** `useReducedMotion` is false on the server. Never return different markup from it:
  hide with `motion-reduce:hidden`. The browser tests run with reduced motion, so also look at the site without it.
- **A test finds two of something.** Next keeps the last page in the document, hidden. Look things up by role, which skips what is hidden.
- **The guide opens a page and nothing gets a frame.** Each stop in `src/ui/shell/stops.ts` looks for `data-tour="<target>"` on the page.
  Tabs live in the address (`?tab=`), so a stop can open one even after another was picked by hand.
- **Never write to a hosted journal from a script.** Entries are sealed with `APP_SECRET`, which only Vercel has. `record()` run from a
  Mac uses another key, so the site reports that journal as changed. For the same reason a journal check run from here always fails.
- **A visitor's company outlives a deploy.** If the steps in `story.ts` change, companies left halfway have the old numbering. Opening
  the demo starts a new one, but "Continue where you left off" does not.
- **Next.js 16** differs from older versions. Read the guide in `node_modules/next/dist/docs/` before changing pages.

## Deploy
The site is deployed by hand from a clean clone, so files that are not committed can never go out.
1. `npm run gate` passes and the work is pushed.
2. If `drizzle/` has a new file, apply it to the hosted database by hand first. The app runs migrations only on the local one.
3. Make a fresh clone, link it to the Vercel project, and in it run `vercel deploy --prod --scope arvindviveks-projects`.
4. Open `/api/health` on the site. It should say `"ok":true`, `"gateway":"swytchcode"` and `"reader":"auto"`.
5. Click through the guide once, or run the hosted browser tests.

Files the server reads by path (`swytchcode/`, `fixtures/llm/`, `drizzle/`, `bench/results/`) must be listed in
`outputFileTracingIncludes` in `next.config.ts`, or they are missing on Vercel.
