# Architecture

Countersign handles requests to pay money or to change where money goes. Models read and suggest, plain code decides what is
proven, Swytchcode checks every call that leaves, and a person makes the phone calls and approves large or first payments.

Contents: [components](#components) · [data model](#data-model) · [the graph](#the-graph) · [the rule](#the-rule) ·
[paying](#paying) · [trust boundaries](#trust-boundaries) · [when a part fails](#when-a-part-fails) · [hosting](#hosting) ·
[known gaps](#known-gaps)

## Components

```mermaid
flowchart LR
  subgraph browser["Browser"]
    ui["Screens"]
  end
  subgraph app["Next.js server"]
    actions["Server actions"]
    engine["Engine (LangGraph)"]
    agents["Four AI agents"]
    core["Core rules, pure code"]
    gw["Gateway"]
    routes["/api/vault routes"]
    ver["Verifier"]
  end
  subgraph swy["Swytchcode"]
    agentp["Agent project"]
    vaultp["Vault project"]
  end
  db[("Postgres")]
  model["Model on Adaption"]
  stripe["Stripe test mode"]
  gmail["Gmail"]
  ui --> actions --> engine
  engine --> agents --> model
  engine --> core
  engine --> db
  engine --> gw --> agentp --> routes --> ver
  ver --> core
  ver --> db
  ver --> vaultp
  vaultp --> stripe
  vaultp --> gmail
```

| Part | Folder | Job |
| --- | --- | --- |
| Core | `src/core` | The rule, contact chains, warning signs, tickets, undoing a lie. No database, network or clock |
| Engine | `src/server/engine` | The graph that carries one request, plus calls, approvals and recovery |
| Agents | `src/server/agents` | Reader, Investigator, Planner, Reporter, and the wall between them |
| Gateway | `src/server/gateway` | Swytchcode, its local stand-in, the verifier, the bank and the alerts |
| Attack lab | `src/server/attacks` | Twelve attacks, each run in a small company of its own |
| Seed | `src/server/seed` | The practice company and the guided story |
| Company | `src/company` | The generator behind the training emails and the benchmark |
| Screens | `src/app`, `src/ui` | Pages and server actions |

With `GATEWAY=local` there is no Swytchcode account. `src/core/policy.ts` judges the same `policies.json` files, so the rules
are the same, but it runs in our own process and does not lock between two calls made at the same instant.

## Data model

All tables sit in one Postgres schema called `countersign` (`src/db/schema.ts`). Money is whole cents. Every row carries a
`workspace_id`, because each visitor gets a company of their own.

```mermaid
erDiagram
  VENDORS ||--o{ CONTACTS : "is reached at"
  VENDORS ||--o{ ACCOUNTS : "is paid at"
  VENDORS ||--o{ ORDERS : "works on"
  ORDERS ||--o{ RECEIPTS : "is confirmed by"
  MESSAGES ||--o{ CASES : "opens"
  VENDORS ||--o{ CASES : "is about"
  CASES ||--o{ EVIDENCE : "collects"
  CASES ||--o{ FACTS : "settles"
  CASES ||--o{ TICKETS : "is allowed by"
  TICKETS ||--o| PAYMENTS : "releases"
  CASES ||--o{ GATE_EVENTS : "tries"
  GATE_EVENTS ||--o{ ALERTS : "raises"
```

- **Evidence** stores its `forgers`: everyone who could have faked that item alone.
- **Contacts** store where they came from and the earlier contact they were confirmed through. That link is the chain.
- **Facts** store the evidence they rest on and the facts they depend on, so a false one can be followed forward. Old facts are
  closed with an end date and kept.
- **Accounts** keep the last four digits and a fingerprint. The table has no column for the full number. The original email
  is kept as it arrived, so a number typed there stays in the message.
- **Journal** entries are each sealed with the server's key together with the entry before, so an edited row shows up.
- `workspaces`, `people` and `model_calls` complete the 17 tables. Each workspace has its own clock (`sim_now`), so a story
  that takes months can be played in a minute.

## The graph

`src/server/engine/graph.ts` has eleven steps. State between runs is in Postgres, not in the graph, so a run can stop for a
person and start again later. Every step has to be safe to run twice.

```mermaid
flowchart TD
  S([Start]) --> read
  read -->|asks for nothing| E([End])
  read --> stamp --> connect
  connect --> investigate
  connect -->|money already left| release
  investigate -->|checks left| investigate
  investigate --> prove --> plan
  plan -->|proven change| apply
  apply -->|something changed, judge again| prove
  plan -->|proven bill| ticket
  plan -->|hold, reject, more proof| report
  apply --> report
  ticket -->|needs a person| report
  ticket --> release
  release -->|bank trouble| report
  release --> watch --> report --> E
```

| Step | Who | What happens |
| --- | --- | --- |
| read | AI, checked by code | The Reader returns typed claims with quotes. Code drops any value whose quote is not in the email |
| stamp | code | Opens the case and lists who could have faked the message. A bill naming a new account also opens a bank change |
| connect | code | Looks for six warning signs across all cases, such as one account used by two vendors |
| investigate | AI suggests, code picks | Matches order, receipt and payment history, one check per pass |
| prove | code | Applies the rule below |
| plan | AI picks from a list | Code lists the allowed steps. An answer outside the list is replaced by the first allowed one |
| apply | code | Makes a proven change real, judging it again under a database lock |
| ticket | code | Gets a one-time ticket. First payments, payments over $10,000 and cases with warning signs wait for a person |
| release | code | Pays with the ticket |
| watch | code | Sets a date to ask the vendor whether a first or large payment arrived |
| report | AI, checked by code | A plain summary. Each sentence must name evidence that exists, and code writes the sentence about the money |

## The rule

`settle()` in `src/core/settle.ts` is a pure function: the same evidence always gives the same answer.

### 1. Which evidence counts
An item counts only if it speaks to this exact fact, found something, and came through a contact with an unbroken chain. An
email asking for money does not count toward "this work is owed", because asking is not proof.

| Evidence | Who could have faked it alone |
| --- | --- |
| Email and its attachments | whoever holds that mailbox |
| An entry in the vendor portal | whoever holds that login, or the mailbox that can reset it |
| A phone call we made | whoever holds that phone, or our employee who logged it |
| Purchase order | the employee who placed it |
| Receipt for the work | the employee who signed for it |

### 2. The smallest group that could have faked it all
Think of each item as a list of suspects. We look for the smallest group of people that has at least one name on every list.
If one person is on all of them, that person could have made everything up, and it counts as one voice. In mathematics this is
a smallest hitting set.

| What agrees | Suspects | Smallest group |
| --- | --- | --- |
| Email, its attached invoice, a second email | mailbox · mailbox · mailbox | 1: the mailbox |
| Email, and a call logged by Luis | mailbox · Dana's phone or Luis | 2: the mailbox and one of the others |
| Order by Rosa, receipt by Sam | Rosa · Sam | 2: Rosa and Sam |
| Order and receipt both by Rosa | Rosa · Rosa | 1: Rosa |

The search is exact up to 20 parties. Above that, 0, 1 and 2 are still exact, which is all the ruling needs.

### 3. The ruling, in this order
1. A trusted source said no: **contradicted**. A "no" that only the person asking controls is ignored.
2. The request changes where money goes (bank account, contact, new vendor, pay account) and no counted call shares nobody
   with the asking side: **not proven**.
3. Nothing counts: **not proven**.
4. The smallest group has fewer than two parties: **not proven**.
5. Otherwise: **proven**.

A bill also needs both its order and its receipt, and always goes to the account on file.

### 4. Chains
A phone number is trusted if it came from a signed contract, was given in person, was found by our own staff somewhere
independent, or is in the hiring file. Any later number must be confirmed through the one before it. A number that came from a
request starts a broken chain, and age never repairs it.

If a vendor has no working trusted number, one employee can add one from another source, and a different employee has to look
it up again before calling. A number that also appears in the request is refused, unless it comes from paper or from a person.

### What the rule promises
No single party, whether a mailbox, a phone, a portal login or one employee, can send money somewhere new.
`src/core/thief.test.ts` checks this for each kind of change, against every mix of its sample evidence. It does not promise to
stop two parties together, and one employee can still get a real vendor paid too early by signing for work that was not done.

## Paying

```mermaid
sequenceDiagram
  participant E as Engine
  participant A as Swytchcode agent project
  participant V as Our verifier
  participant B as Swytchcode vault project
  participant S as Stripe test mode
  E->>A: ticket.create
  A->>V: /api/vault/ticket
  V-->>E: ticket number, if proven
  Note over E,B: A person approves. The server records it through the vault project.
  E->>A: payment.execute with the ticket
  A->>A: real ticket? unused? approved? under the limits?
  A->>V: /api/vault/execute
  V->>V: same fields? still proven? not paid before?
  V->>B: transfer, with the approval number
  B->>S: transfer, then payout
  S-->>E: paid
```

A ticket names one case, vendor, account and amount, and carries a fingerprint of them. The approver's card carries the same
fingerprint, so a payment that changed after they opened it cannot be approved. An approver must be the controller or the
owner, and cannot have ordered, received, or made a call for the same payment. The rules in each project are listed in
[swytchcode.md](swytchcode.md).

If a vendor says the money never arrived, code marks the payment as doubted, freezes that vendor and any waiting payments
linked by account, sender or vendor, and follows the facts forward to list and undo everything that rested on the lie.

## Trust boundaries

| | Can | Cannot |
| --- | --- | --- |
| **Reader** | See the sender's words, return typed fields | Use any tool, keep a value without a real quote |
| **Investigator, Planner** | See codes, numbers and yes/no values, suggest a check or pick an allowed step | See the sender's words, names or addresses |
| **Reporter** | See our own records and describe them | See the sender's words. Whether money moved is a sentence code adds |
| **Agent project** | Ask for a ticket, pay with one | Reach the bank, mail or approvals |
| **Vault project** | Reach the test bank and the mailbox, record approvals | Be called by the agent side |
| **Our server** | Everything above, through the gateway | Use a live Stripe key: it ignores any key that is not a test key |

- **No model calls a tool.** The graph makes the calls. The Attack lab makes the calls a hijacked agent would make instead.
- **The wall** (`src/server/agents/wall.ts`) is a strict schema. A sentence that slips in is an error, so the Planner cannot
  read a planted order. It learns only that there was one, which sends the case to a person.
- **The verifier trusts nobody.** It takes ids from the call and reads everything else from the database under a lock.
- **`/api/vault/*`** needs the shared `VAULT_KEY` and refuses every call when none is set.
- **Trusted without proof:** our server and its secrets, whoever runs the database, and the first contact in each chain.

## When a part fails

| What fails | What happens |
| --- | --- |
| The model is slow, down or answers nonsense | Two tries of 20 seconds, then plain code does that job, and the call is labeled "rules". The code version reads unusual emails poorly, so more cases wait |
| The public demo gets flooded | Live model calls stop at 60 an hour per company and 3,000 a day in total, then plain code takes over |
| Swytchcode does not answer | Nothing is sent and the case is held |
| The Swytchcode rules file is missing | The call is refused, because the CLI alone would allow everything |
| The bank clearly says no | A practice company is paid by our practice bank instead, and the journal says why. A live company's payment waits |
| The bank gives no clear answer | We say we do not know, the payment waits, and a retry uses the same key so it cannot pay twice |
| The run dies after the money left | The next run finds the payment and finishes the case |
| An alert cannot be sent | A live company gets no new ticket until one gets through. A practice company shows the alert in the app |
| Two servers send the same payment at once | One asks the bank, the other is told to wait. Both would use the same Stripe key, so it is paid once |
| A freeze lands while the bank is working | The payment is recorded as sent, because the money left, and a check with the vendor is planned |
| Ten calls are blocked in ten minutes | All payments freeze until the controller or the owner lifts it |
| Evidence changes after approval | The verifier rules again at the moment of payment, and the ticket dies if the proof no longer holds |
| Someone edits the journal in the database | The check names the first entry that does not fit, unless they also have the server's key |
| The database is down | `/api/health` answers 503 and pages show a plain error |

## Hosting

The public site runs on Vercel in one region, with Postgres on Supabase behind a connection pooler. The app opens at most five
connections per process and sends one query at a time on each (`max_pipeline: 1`), because the pooler never answers a second
query sent early. Migrations in `drizzle/` run by themselves only on the local database. On the hosted one they are applied by
hand before a deploy.

Swytchcode is a program that runs beside the app. On Vercel both project folders are copied to the temp folder, keys go in
through standard input, and each call runs in a worker thread so the server can answer the call that comes back to it.

Each browser gets its own practice company through a signed cookie that lasts a week. Companies older than eight days are
removed when someone starts a new one.

## Known gaps

- There is no sign-in. A visitor can act as any employee of their own practice company.
- PDFs and scans are not read. Only the email text and text attachments are.
- The numbers that order the checks (`src/core/checks.ts`) were set by hand and not measured. They can change the order of
  work but cannot skip the call or prove anything.
- An honest finance company that takes over a vendor's bills cannot be proven today, because only one party confirms it.
- The evidence rule can be switched off in a practice company, to show what happens without it. A live company cannot do so.
- The public demo creates practice companies only. Reading a real inbox needs a live company, and no screen creates one yet.
