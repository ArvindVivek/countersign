# Countersign

When an email asks your company to pay a bill or to send a vendor's money to a new bank account, Countersign works out who could have faked the proof before anything is paid. If one person could have made all of it up, the money waits until someone calls a phone number you already trusted.

**[Watch the 3-minute demo on YouTube](https://youtu.be/mKgkiFK7h5w)**

**Live demo: https://countersign-hq.vercel.app** (no sign-up). The construction company in it is made up, its vendors are made up, the phone calls are simulated, and bank payments use Stripe test mode or a practice bank, so no real money can move.

![A request to change Harbor Paving's bank account. Three things agree, and none of them count, because all of them came through a contact nobody confirmed.](docs/images/not-proven.png)

I built it for Holiday Hacks by Open Source for AI, on the Swytchcode and Adaption Labs tracks.

## Try it in about 60 seconds

1. Open [the start page](https://countersign-hq.vercel.app/start) and press "Open the practice company". You are now Maya, the controller (the person in charge of the company's books).
2. The guide at the bottom walks you through the app, one page at a time. Press "Receive the morning mail", then "Receive a suspicious bill". A man named Kyle has sent a real-looking $48,200 bill with a new bank account on it, and he would love for you to call him to confirm.
3. Press "Call the number in the email". He says yes, and you can see why his yes does not count: his number came from an email in May and nobody ever checked it.
4. Press "Call the number in the contract". That is Dana, she says they never changed banks, and the bill gets paid to the old account.
5. If you have another minute, keep pressing the button. The guide shows payments, vendors, the agents and the rules, then lets the same trick work once with the rule switched off and gets it undone. Or open the Attack lab and press "Run all 12".

The public site makes real Swytchcode calls, so some steps can take 5 to 20 seconds there. The guide uses saved answers from the hosted model, while an email you write yourself in the Attack lab is read live.

## The idea

Most checks ask whether an email looks suspicious. I wanted to ask something a careful thief can't dress up, which is who could have faked this. An email, the invoice attached to it and the phone number in its signature all agree with each other, but whoever holds that one mailbox could have written all three, so Countersign counts them as one voice.

Every piece of evidence carries a list of the people who could have faked it alone. An email lists its mailbox, a purchase order lists the employee who placed it, and a phone call lists whoever holds that phone plus the employee who wrote down the answer. Plain code then finds the smallest group that could have faked everything together, and money moves only if that group has at least two separate parties in it. When a request changes where money goes, it also needs a recorded call to a number we trusted before the request arrived. A number that came from an email can't vouch for anything, no matter how many months it has been sitting in the file.

That last part comes from a real case. In October 2026 the city of Mobile, Alabama [sent $14.7 million to an impostor](https://www.wlox.com/2026/11/11/anatomy-fraud-mobile-releases-detailed-timeline-showing-how-fraudsters-got-147-million/) who had been writing to its finance staff since May, and a supervisor who did call to check [used the number in the email](https://www.fox10tv.com/2026/11/06/employees-mobile-fraud-case-should-have-spotted-subtle-differences-email-addresses-mayor-says/). I can't claim this rule would have prevented it, since someone still has to make the call and record it honestly.

It matters more now because software is starting to pay the bills. In [a vendor survey by Zapier](https://zapier.com/blog/ai-agents-survey/), large US firms reporting AI agents in finance went from 24% to 41% in a year, and in [a December 2026 simulation](https://arxiv.org/abs/2612.12320) all ten AI models lost money when attacked. I found no confirmed case of a named company losing money because an AI agent paid a fake vendor, so this is a door that is opening and not a disaster that already happened.

```mermaid
flowchart TD
  mail["Email or portal message"] --> reader["Reader (AI): text into claims with quotes, no tools"]
  reader --> stamp["Code: who could have faked each item?"]
  stamp --> prove{"Code: would two separate parties have to lie?"}
  call["Person: calls a number we already trusted"] --> prove
  prove -->|no| wait["Wait, ask for more proof, or reject"]
  prove -->|yes| ticket["One-time ticket for one exact payment"]
  ticket --> agentgate["Swytchcode, agent project: 8 rules"]
  agentgate -->|stopped| alert["Blocked and recorded, with an alert"]
  agentgate --> verifier["Our verifier: checks the evidence again"]
  verifier -->|does not match| alert
  verifier --> vaultgate["Swytchcode, vault project: 7 rules"]
  vaultgate --> bank["Stripe test mode"]
  bank --> watch["Ask the vendor if it arrived, undo everything if not"]
```

## What is real

Swytchcode, the hosted agents and the Stripe test transfers are real on the public site. The site doesn't touch a mailbox, since every visitor would be sharing it, so there the alerts stay inside the app.

With `npm run demo` on my own machine everything is connected. A real email arrives in Gmail, the small model I trained with Adaption reads it on my own hardware, the other three agents run live, Swytchcode checks every payment, Stripe moves test money, and a blocked call sends a real alert email. The phone calls are always simulated and say so. The setup is in [docs/demo-setup.md](docs/demo-setup.md).

## How Swytchcode is used

Swytchcode sits between software and the services it calls, and checks each call against rules before it goes out. I split it into two projects so that the side the AI works on has no bank tool, no mailbox and no key for either.

| Tool | Project | Why |
| --- | --- | --- |
| `countersign.ticket.create` | agent | Asks our verifier for a one-time payment ticket |
| `countersign.payment.execute` | agent | Pays with that ticket |
| `countersign.approval.create` | vault | Records that a person approved one exact payment |
| `stripe.transfer.create`, `stripe.payout.create` | vault | Move test money to the vendor, then on to their test bank |
| `gmail.user.send.create1` | vault | Emails an alert when something is stopped |
| `gmail.user.messages.get`, `.get1`, `labels.get`, `profile.get` | vault | Read new mail, after checking whose mailbox it is |

A payment is a call inside a call. The agent side calls `countersign.payment.execute`, Swytchcode checks its rules and calls our verifier, and the verifier makes its own Swytchcode call from the vault project to reach Stripe. A bill that needs approval and goes to Stripe uses five calls: ticket, approval, payment, transfer and payout.

The two halves stop different things. Swytchcode knows whether a ticket was ever issued, whether it was used already, whether a person's approval is attached, and whether the company has gone past $250,000 a day, $150,000 a week to one vendor or 20 payments an hour. It can't know that a real ticket was for a different amount, so the verifier compares the vendor, account and amount with the ticket and works out the proof again from the database. The Gmail tools run only when a mailbox is connected, which the public demo does not have, so its alerts stay inside the app. More in [docs/swytchcode.md](docs/swytchcode.md).

## How Adaption is used

Four small AI jobs run on a model hosted by Adaption, `gemma-4-31b-it` by default: the Reader, the Investigator, the Planner and the Reporter. The Reader is the one that matters most, because it is the only one that sees the sender's words. Some companies can't send their mail to anyone's server, so I wanted a Reader small enough to run on their own machine.

I wrote a generator that makes synthetic emails whose right answers are picked by code, uploaded 5,000 of them to Adaption unchanged, and trained Qwen3.5-4B on them, which took 20 minutes. Then I scored it on emails with layouts, names and tricks it had never seen:

| Reader | Everything right | Fields right | Planted orders caught | False alarms |
| --- | ---: | ---: | ---: | ---: |
| Qwen3.5-4B before training, 700 emails | 30.9% | 74.9% | 27 of 38 | 0 |
| **Qwen3.5-4B after training, 700 emails** | **69.4%** | **90.0%** | **37 of 38** | **0** |
| Trained, on the 90 emails Gemma was scored on | 66.7% | 90.5% | 2 of 2 | 0 |
| Gemma 4 31B, hosted, same 90 emails | 79.2% | 95.2% | 2 of 2 | 0 |

The hosted model is about eight times bigger and still reads better, so the public demo uses it. The trained one runs on a single 8 GB graphics card, and setting `READER_BASE_URL` points the app at it. It also got worse at one thing: it files 8 of 70 bank changes as the wrong kind, up from 1. How it was trained, what it still gets wrong and how to run it are in [docs/adaption.md](docs/adaption.md).

## How LangGraph is used

Each request runs through an eleven-step [LangGraph](https://github.com/langchain-ai/langgraphjs) graph in [src/server/engine/graph.ts](src/server/engine/graph.ts). It loops through the record checks until our own books have nothing left to say, stops whenever a person has to call or approve, and picks up again from the database afterwards. The Planner only chooses from a list of steps that code has already allowed, so a confused or hijacked model can slow a payment down but can't create proof for one.

## Does it work?

I ran 5,040 invented frauds, where the thief holds at most one trusted party (a mailbox, a phone, a portal login or one employee), and paired each with an honest request that looks the same.

| Setup | Lost, of $159.7M tried | Frauds paid | Honest requests paid |
| --- | ---: | ---: | ---: |
| Agent that believes the email | $159.7M | 5,040 | 5,040 of 5,040 |
| Agent with spending rules and a person approving | $106.9M | 3,383 | 5,040 of 5,040 |
| Countersign | $2.0M | 60 | 4,620 of 5,040 |

Please read these with their limits:

- It is a simulation I wrote, with 252 distinct situations repeated at 20 sizes, so it shows which situations fail and says nothing about odds in real life.
- The middle row assumes a busy person approves 70% of requests on the agent's word. That number is my guess, and the loss runs from $42.3M at 25% to $159.7M at 100%.
- All 60 frauds that beat Countersign are one case: an employee signs for work that was not done, so a real vendor is paid too early, at the account already on file.
- The 420 honest requests it did not pay are also one case, where a real finance company takes over a vendor's bills and only the vendor's phone call backs it up.
- Countersign asks people for about 21% more steps than the spending rules do. On its own the trusted call adds no safety in this test, because counting parties already stops those frauds; what the call does is let honest changes through.
- With two trusted parties in the thief's hands, Countersign paid 2,580 of 10,800 frauds and lost $81.1M of $340.7M.
- Reading mistakes are not counted here. On a separate small sample, the hosted Gemma model named the right kind of request on all 60 synthetic test emails and got 95.2% of the fields right.

The method, the full tables and what happens with each part switched off are in [bench/README.md](bench/README.md).

## Run it yourself

You need Node 22.13 or newer on version 22, or Node 24 or 26. No keys and no accounts are needed, because the app starts with a database inside the process, saved model answers for the guided story, and a local copy of the same payment rules.

```bash
git clone https://github.com/ArvindVivek/countersign.git
cd countersign
npm install
npm run dev
```

Then open http://localhost:3000. If you write your own email in this mode, plain code reads it in place of a model, and it is noticeably worse at it. To repeat the benchmark or run every check (unit tests, types, lint, build and browser tests):

```bash
npx tsx bench/run.ts
npx playwright install chromium
npm run gate
```

The settings for real services are explained in [.env.example](.env.example).

## Honest limits

- Two parties working together can beat it, such as a stolen mailbox plus a stolen phone, or a buyer and a site manager who both lie. The hourly limit keeps the damage small in that case but does not prevent it: in the Attack lab, 20 small fake bills go out before it stops the rest.
- A call shows who answers a trusted number. It does not show whose name is on the bank account, and if the number in the contract was wrong from the start, everything confirmed through it is wrong too.
- There is no real sign-in yet. In the demo you can switch between employees freely, so "a different person has to approve" is checked between made-up people.
- It reads the text of emails and text attachments, but not PDFs or scans.
- It prepares a recall and freezes related payments, but a bank decides whether money comes back.
- Nobody uses it for real bills today.

## Find your way around

- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) has the data model, the rule in detail, and what happens when each part fails.
- [LEARNED.md](LEARNED.md) is what worked and what surprised me with Swytchcode, Adaption and LangGraph.
- [docs/technologies.md](docs/technologies.md) lists every library and service with its license.
- [docs/design.md](docs/design.md) explains the seal and the rules the screens follow.
- [CONTRIBUTING.md](CONTRIBUTING.md) and [SECURITY.md](SECURITY.md) cover changes and security reports.

The code is under the [MIT license](LICENSE).
