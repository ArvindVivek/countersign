# Contributing

Thanks for looking at Countersign. Bug reports, new attacks and corrections to the docs are all useful, and a fraud that gets
past the rule is the most useful thing you can send.

## Set up

You need Node 22.13 or newer on version 22, or Node 24 or 26. No keys are needed.

```bash
npm install
npm run dev
```

Before you open a pull request, run every check:

```bash
npx playwright install chromium
npm run gate
```

It runs the unit tests, the type check, lint, the build and the browser tests, and all of them have to pass.

## What to know before changing code

- Read [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) first, then [docs/CONTRACTS.md](docs/CONTRACTS.md) for the exact rules.
- A model may read and suggest. It may never decide what is proven, choose an account, approve a payment or reach the bank.
- `src/core` has no database, network or clock, so anyone can check a ruling again from the same evidence.
- A change to the rule needs a test that shows what it stops and one that shows an honest request still gets through.
- A change to `swytchcode/*/.swytchcode/integrations/policies.json` needs tests inside that file as well.
- If a change affects who gets paid, run `npx tsx bench/run.ts` and include the numbers before and after, including honest
  requests that are no longer paid.
- Words people see are plain English. Say "one party could have faked everything", not "insufficient forger cardinality".

## Adding an attack

Attacks live in `src/server/attacks/index.ts`. Add an entry to `ATTACKS` that says what is tried and what should stop it, then
the matching steps in `PLAY`. Each attack gets its own small company, so it cannot touch the visitor's data.

## Data and secrets

Use made-up companies and phone numbers of the form (555) 555-01xx. Never add a real invoice, a real person or a key. By
contributing you agree that your work is shared under the [MIT license](LICENSE).

For security problems, see [SECURITY.md](SECURITY.md).
