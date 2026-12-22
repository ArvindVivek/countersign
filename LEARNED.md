# What I learned building Countersign

These are my notes for the Swytchcode and Adaption teams, and for anyone who wants to put an AI agent near a payment. Everything here comes from running the tools in December 2026 (Swytchcode CLI 2.28.5 with runtime 1.2.1, and the Adaption Python package 0.21.0). The longer versions are in [docs/swytchcode.md](docs/swytchcode.md) and [docs/adaption.md](docs/adaption.md).

The Swytchcode track had two rules. It asked for an agent framework, so every request runs through a LangGraph graph, and it asked for at least three tool calls through Swytchcode, which one approved Stripe payment already passes with five.

## Swytchcode

### What worked

The rule I leaned on most is `returned_by`, which lets a payment through only if its ticket number is one that our own verifier really handed out. It is a few lines in a rules file. An invented ticket is stopped before it ever reaches our code, and a rule that counts repeats stops the same ticket from being used twice. Together with daily, weekly and hourly limits, that covers most of what a hijacked agent would try first.

Adding our own server as a provider also worked well. The verifier sits behind Swytchcode like Stripe does, so the agent asks for a payment through the same gate it would use for any other tool, and the verifier then uses a second Swytchcode project to reach the bank. The rules live in one JSON file per project, which meant I could write a small evaluator that reads the same file and run the whole app offline with the same rules.

### What surprised me

The biggest surprise was that rules belong to a workspace and not to a project. My two projects named the same workspace at first, so on a hosted server the vault ran under the agent's rules and refused every bank call. On my own Mac I couldn't see the problem, because the logged-in CLI saved the rules again each time it switched projects, and it had quietly made 82 versions in one day. Each project has its own workspace now.

The second one is a safety point. A project's tool list does not keep a tool out. When I tried one shared set of rules, the agent's project called `stripe.transfer.create`, which was not on its list, and the CLI downloaded Stripe and added it by itself. Only the rules decide what is allowed, so the agent's workspace has no rule for any bank or mail tool and holds no key for one, and the server runs the CLI from a temporary copy so that it can't change the project files. In the same spirit, a project with no rules file and no saved copy allows every call, so our code refuses to start when that file is missing.

A few smaller things cost me real time:

- The runtime pipes the arguments to the CLI but leaves out the `--stdin` flag, so every call failed with "missing required field" until I put a two-line wrapper around it.
- The runtime waits for the CLI in a way that blocks Node. Since our own server has to answer the CLI during that wait, a payment would have waited for itself until the timeout, so the call now runs in a worker thread.
- The public guide for adding your own provider shows an older file format. The CLI accepts it and silently drops the inputs, so rules on those fields never match. Copying the format of a downloaded provider fixed it.
- `--dry-run` prints a custom key header in clear text once the key is connected, so I don't use it anywhere the output is kept.

### What I would change

I'd like the CLI to refuse a tool that is not in the project's list, or at least ask before adding it, because the list looks like a safety boundary and people will treat it as one. I'd also make a missing rules file block every call by default. An approval recorded in one workspace is unknown in another, so I had to put that check where the money moves, and a way for two workspaces to share just one kind of record would make the split between agent and vault much cleaner. Lastly, blocked calls are not counted, so "stop everything after ten blocked tries" had to be my own code.

## Adaption

### What worked

Raw uploads were exactly what I needed. My training answers are picked by code before the email is written, so I couldn't risk anything rewriting an amount or an account number, and `processing_mode="raw"` took all 5,000 rows without touching them or charging a credit. The hosted models speak the same format as OpenAI's, so LangChain's standard client worked by changing one address. Estimates are also free and create nothing, which made it easy to look at a price before deciding.

### What surprised me

Before paying 20 credits for 2,000 "similar rows", I bought 100 for 1 credit, and my checker found that none of them were usable as they came. Each row had a newly written instruction with its own field names, 76 of them used empty text where I need null, and some answers were wrong, such as an ordinary payment term marked as a planted order. The emails were nicely varied, so they could still help if code or a person labeled them, but I'm glad I spent 1 credit to find out.

The other surprise was how good the hosted baseline already was. On my small sample, Gemma named the right kind of request on all 60 test emails, got 95.2% of the fields right, and raised no false alarm on 30 harmless ones. All eight of its account number mistakes were the same slip, copying three or five digits where I wanted four, and a few lines of code now fix that from the quote. So the case for a small trained model is that a company could run it on its own machine, and I never expected it to read better.

It didn't, but training helped far more than I thought it would. On 700 emails the 4B model went from getting 30.9% of requests fully right to 69.4%, mostly because it learned to back every value with an exact quote, and my app throws away a value that has none. It also got worse at telling a bank change from a contact change (8 of 70 wrong, up from 1), which Adaption's own 80.2% win rate gave no hint of, so I'm glad I kept a locked test set.

The mistake that would have cost me the most is a quiet one. A raw upload has one prompt column, so the model learned its instructions at the top of the user's turn. When I called it the usual way, with a system message, fully right requests fell from 66.7% to 54.2% on the same 90 emails and nothing looked broken.

I also threw away my first score. Six calls at once hit the request limit and 65 of 90 were refused, so I went down to three at a time with waits.

### What I would change

A price for a training run from the API would help the most, since the web app shows it on the last screen and a script can't read it. A simple call for the credit balance would be welcome too (I read mine from an estimate I never run). And for similar rows, an option to keep my instruction and answer format fixed would have made the feature useful for me.

## LangGraph

LangGraph made it easy to say what may follow what, and a loop that runs one check at a time reads much better as a graph than as nested code. What I decided against was keeping the state inside the graph. A person might take a day to make a phone call, so the case lives in Postgres, each run reads it fresh, and every step has to be safe to run twice. That took more care up front, but it means a run that dies after the money left can start again and find the payment that was already made.

## What I would tell someone starting today

Keep the model's opinion away from the decision. A model is good at turning a messy email into fields, and useful for suggesting what to check next, but whether something is proven comes down to about a hundred lines of plain code here, and they give the same answer every time. The gate in front of the bank gets simpler as well, because it only has to ask whether a ticket is real and whether it matches.

I'd also write the attacks early. The most useful one in our lab is the pessimistic one, where we assume the AI obeys a thief's email completely and then check that the money still stays put.
