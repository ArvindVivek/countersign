# Running the demo with everything real

`npm run demo` runs the app on one machine with nothing saved or stood in for. It is what we record the demo on.

| Part | In `npm run demo` | On the public site |
| --- | --- | --- |
| Reader (email into claims) | Our own Qwen3.5-4B, trained with Adaption, on our own computers | Gemma 4 31B on Adaption, saved answers for the guide |
| Investigator, Planner, Reporter | Gemma 4 31B on Adaption, live every time | The same, saved answers for the guide |
| Payment rules | Swytchcode, both projects | The same |
| Bank | Stripe test mode. The practice bank for vendors with no test account, which includes the thief's $61,900 | The same |
| Incoming email | The project's Gmail inbox, plus the emails the guide writes | Only the guide and the Attack lab |
| Alerts | Mailed to the project's Gmail | Kept in the app |
| Phone calls | Simulated, and labeled so | The same |

## Before the first run
1. `.env.local` has `STRIPE_SECRET_KEY` (test), `ADAPTION_API_KEY`, `VAULT_KEY`, `APP_SECRET` and `ALERT_TO`.
2. This machine is logged in with `swy login`, and the vault project is connected to Gmail and Stripe (`docs/swytchcode.md`).
3. `llama-server` is installed (`brew install llama.cpp`).
4. The trained model is at `~/models/countersign-reader/tuned-q8.gguf` (4.6 GB), or `READER_GGUF` says where.
5. Better: a second computer with a graphics card runs the model, and `READER_SSH`, `READER_SSH_START` and `READER_SSH_STOP` say how
   to reach it. If it does not answer, the model runs here instead.

## Each time
```bash
npm run demo:check   # tests all four connections in a few seconds and says which one is not ready
npm run demo         # the same checks, then builds and serves http://localhost:3210
```
Open http://localhost:3210/start and press "Open the practice company". Each press starts a new company at step 1.

## A real email
1. Open the company first. It only takes mail that arrives after that, so an earlier try never shows up.
2. Send an email to the address in `ALERT_TO`. The subject must start with `Countersign:`.
3. Press "Check the inbox" on the dashboard. This button shows only here, never on the public site.

This text was read and filed correctly on December 22, 2026:
```
Subject: Countersign: Harbor Paving, new bank account

Hello,

This is Kyle Mercer with Harbor Paving. We changed banks this month. Please send all future payments to our new account at
Quickline Bank, routing 021000021, account number 4400987731, starting with the next invoice.

You can call me at (555) 555-0199 to confirm.

Thank you,
Kyle Mercer
Harbor Paving
```
The request shows the sender's name from the mail account, so set that name to fit the story. Try any new wording before you
record it: the trained Reader got 69% of our 320 test requests fully right, so some wordings are read wrong.

## Good to know
- Times on December 22, 2026 with every call live:

  | | Model on an RTX 4060 | Model on a 16 GB M5 MacBook |
  | --- | ---: | ---: |
  | "Receive the morning mail" (three emails) | 34 s | 79 s |
  | Slowest other step | 16 s | 27 s |
  | A real email, from the button to the ruling | 8 s | 17 s |

  On the MacBook the model also leaves only 20% of the memory free, so close other apps before recording that way.
- One run of the guide makes three alert emails. The vault rules allow 30 emails an hour for everything together. Past that, alerts stay in the app.
- Closing `npm run demo` throws its database away.
