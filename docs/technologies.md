# Technologies

Licenses come from each package's own `package.json` in `node_modules`, read on December 22, 2026. Countersign itself is under
the [MIT license](../LICENSE).

## Services

| Service | What we use it for | Without it |
| --- | --- | --- |
| [Swytchcode](https://swytchcode.com) | Checks every payment, approval and email call against our rules before it goes out | `GATEWAY=local` judges the same rules in our own code |
| [Adaption](https://adaptionlabs.ai) | Hosts the model behind the four AI agents, and trained our Reader model | Saved answers, then plain code |
| [Stripe](https://stripe.com), test mode only | Transfers and payouts of test money | A practice bank inside the app |
| Gmail | Alerts, and reading new mail for a live company | Alerts stay in the app's outbox |
| [Vercel](https://vercel.com) | Hosts the public site | Any Node server |
| [Supabase](https://supabase.com) | Hosted Postgres for the public site | PGlite, a Postgres that runs inside the app |

## Models

| Model | Used for | License |
| --- | --- | --- |
| `gemma-4-31b-it`, called on Adaption's servers | Reader, Investigator, Planner and Reporter by default | Google's terms for Gemma. We do not ship the model |
| Qwen3.5-4B | The base of our trained Reader, see [adaption.md](adaption.md) | Apache-2.0 |

## Libraries the app runs on

| Package | Version | What for | License |
| --- | --- | --- | --- |
| `next` | 16.5.3 | Pages, server actions and the `/api/vault` routes | MIT |
| `react`, `react-dom` | 19.3.1 | Screens | MIT |
| `@langchain/langgraph` | 1.8.1 | The graph each request runs through | MIT |
| `@langchain/core` | 1.5.6 | Needed by LangGraph and the model client | MIT |
| `@langchain/openai` | 1.9.0 | Client for Adaption's OpenAI-compatible address | MIT |
| `swytchcode` | 2.28.5 | The Swytchcode command line program | MIT |
| `@swytchcode/runtime` | 1.2.1 | Calls that program from Node | MIT |
| `drizzle-orm` | 0.45.4 | Database queries and table definitions | Apache-2.0 |
| `postgres` | 4.3.0 | Connection to hosted Postgres | Unlicense |
| `@electric-sql/pglite` | 0.6.4 | Postgres inside the app, for local work and tests | Apache-2.0 |
| `zod` | 4.6.7 | Checks the shape of model answers, forms and route calls | MIT |
| `nanoid` | 6.0.2 | Random ids | MIT |
| `tailwind-merge`, `clsx` | 3.7.3, 2.1.1 | Combining style names | MIT |
| `radix-ui` | 1.9.1 | Dialogs, menus and tooltips that work with a keyboard | MIT |
| `cmdk` | 1.1.1 | The command menu | MIT |
| `motion` | 15.0.3 | Animation | MIT |
| `lucide-react` | 1.95.0 | Icons | ISC |
| `geist` | 1.10.0 | The Geist and Geist Mono fonts | OFL-1.1 |

## Tools for building and testing

| Package | Version | What for | License |
| --- | --- | --- | --- |
| `typescript` | 5.9.3 | Type checks | Apache-2.0 |
| `tailwindcss`, `@tailwindcss/turbopack` | 4.3.3 | Styles | MIT |
| `vitest` | 5.1.2 | Unit tests | MIT |
| `@playwright/test` | 1.66.1 | Browser tests | Apache-2.0 |
| `eslint` | 10.17.0 | Code checks | MIT |
| `eslint-config-next` | 16.5.3 | Code checks for Next.js | MIT |
| `drizzle-kit` | 0.31.11 | Writes database migrations | MIT |
| `tsx` | 4.23.16 | Runs the TypeScript scripts | MIT |
| `@types/node`, `@types/react`, `@types/react-dom` | 26.6.12, 19.3.4, 19.3.0 | Type definitions | MIT |
| `adaption` (Python, only for training) | 0.21.0 | Uploads data and starts training | Not checked, it is not in `node_modules` |

## Worth knowing

- Most packages these bring in are MIT, Apache-2.0, ISC or BSD. The others are `lightningcss` and `axe-core` (MPL-2.0),
  `caniuse-lite` (CC-BY-4.0), `language-subtag-registry` (CC0-1.0) and the image library behind `sharp` (LGPL-3.0-or-later).
- `swytchcode` is MIT, but the package with its compiled program for each system (`swytchcode-cli-…`) names no license in its
  `package.json`. Ask Swytchcode before shipping that file yourself.
- The training emails, companies and phone numbers are made up by our own code. No outside dataset is used.
