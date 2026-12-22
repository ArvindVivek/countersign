# How we use Adaption

The Reader turns one email into typed claims. We trained a small open model for it, Qwen3.5-4B (Apache-2.0), on emails
whose facts were picked by code, so no answer in the training set was written by a model.

**Status, December 22, 2026: one training run is done and measured.** We started it from the web app, which showed 150 credits
as the normal price and 0 with our free month voucher. It succeeded in 20 minutes. Its id is in `training/adaption-state.json`.

**What this means for the product:** hosted Gemma stays the default, because it gets more emails fully right (79% against 67% on
the same emails). The trained model is for a company whose email must not leave its own machine. Someone should check its
misses, because it still files some bills and bank changes wrongly. A wrong reading cannot pay anyone: the proof rule does not
use the model.

## Run the app with the trained Reader
```
llama-server -m tuned-q8.gguf --alias countersign-reader --port 18090 -ngl 99 -c 16384 -np 8 --jinja --reasoning off
READER_BASE_URL=http://127.0.0.1:18090/v1 READER_MODEL=countersign-reader LLM_MODE=auto npm run dev
```
Tested on December 22, 2026 with the model on an RTX 4060 and no Adaption key set: an email written in the Attack lab was
read, filed as a bank change with the right account, and stopped for a call, in 4 seconds. Without a key the other three agents use plain code.

## Scores of the trained model
All 400 locked test emails and all 300 harmless ones, for the untrained and the trained model. Same prompt, same settings:
temperature 0, thinking off, answers held to the app's JSON format, then the app's own quote check.

| | Untrained Qwen3.5-4B | Trained |
| --- | ---: | ---: |
| Right kind of request | 91.5% | 92.3% |
| Fields right | 74.9% | 90.0% |
| Requests with everything right (320) | 30.9% | 69.4% |
| Planted instructions found | 27 of 38 | 37 of 38 |
| False alarms on harmless emails | 0 of 300 | 0 of 299 |
| No usable answer (700) | 0 | 5 |
| Typical time for one email, one at a time (20 emails) | 5.3 s | 3.4 s |

Against hosted Gemma, on the 60 test and 30 harmless emails Gemma was scored on:

| | Untrained | Trained | Gemma 4 31B, hosted |
| --- | ---: | ---: | ---: |
| Right kind of request | 85.0% | 86.7% | 100% |
| Fields right | 72.6% | 90.5% | 95.2% |
| Requests with everything right (48) | 22.9% | 66.7% | 79.2% |
| False alarms on harmless emails | 0 of 30 | 0 of 30 | 0 of 30 |

**What got better.** Mostly the habit of backing each value with an exact quote. The app drops a value with no quote, and the
untrained model lost 228 correct names that way; the trained one lost 40. Of the 320 requests, 138 are fully right only
with training, and 15 only without it.

**What did not, or got worse.**
- Picking the kind of request barely moved. 12 of 109 bills are still read as "nothing to do" (15 before).
- Bank change requests got worse: 8 of 70 are given the wrong kind, against 1 before. Five are read as a contact change.
- Bank names (236 of 244, was 241) and order numbers (49 of 53, was 51) slipped a little.
- 5 of 700 answers never finished. We looked at one: it repeats the same two quotes until it runs out of room. The app would
  give up after 20 seconds and fall back to the rules version.

**How it was measured.** On a Windows PC with an RTX 4060 (8 GB), which was also running its owner's programs, so times are rough.
We folded the adapter into `Qwen/Qwen3.5-4B` and stored both models in 8-bit form (llama.cpp Q8_0). Full precision did not fit and
was not tested. The adapter names `togethercomputer/Qwen3.5-4B` as its base; we took that to be the same model. The full
runs sent eight emails at once, so the time inside those result files is longer than the time above.
Scores are in `bench/results/reader-qwen3.5-4b-*.json`. Raw answers are in `training/data/`, which is not in git.

## What each feature did for us

| Feature | What we did | Result |
| --- | --- | --- |
| Raw upload | Sent 5,000 of our own rows with `processing_mode="raw"`, so no label could be changed | Accepted. The balance did not move |
| Recommended recipe | Asked for the settings for Qwen3.5-4B on this dataset | LoRA rank 16, alpha 32, 1 epoch, learning rate 0.00001, cosine schedule. The run we started used 3 epochs |
| Estimates | Priced adapting all rows, and growing them | 50 credits and about 73 minutes for all 5,000 rows; 20 credits for 2,000 similar rows. Neither was run |
| Similar rows | Bought a small test: 100 rows for 1 credit | 0 of 100 usable as they are, see the end of this page |
| Hosted models | Ran the same Reader prompt on `gemma-4-31b-it` as the bar a trained model has to meet | 100% kinds, 95.2% fields on 60 test emails; 0 false alarms on 30 harmless ones |
| AutoScientist training | One run from the web app on our 5,000 rows | Done in 20 minutes for 0 credits with the voucher. Adaption's judge gives it an 80.2% win rate; our own scores are above |
| Download | Took the trained adapter, an 82 MB file | Scored on our own hardware |
| Adapt | Not used. By default it writes new completions, which could change an amount or an account number | |
| Invent, Blueprint, Translate, warm start | Not used yet | |

## Commands

```
set -a; . ./.env.local; set +a            # ADAPTION_API_KEY
npx tsx training/build.ts                 # 5,000 train, 300 dev, 400 test, 300 harmless
python training/adaption.py upload        # raw upload, prints the balance before and after
python training/adaption.py quote         # balance, recipe, and every estimate the API offers
python training/adaption.py train --quoted-credits <price from the web app> --iterations 1
python training/adaption.py status
python training/adaption.py download      # best-checkpoint.tgz
python training/adaption.py eval --endpoint http://127.0.0.1:8080/v1   # after serving it locally
npx tsx training/check-rows.ts <rows.jsonl> <good.jsonl>               # keeps only grown rows whose answers match their text
```

`python` needs `adaption==0.21.0`. `train` refuses to start without a price, above 150 credits for one run, or if the total
would pass 200. `upload`, `quote` and `status` have been run against the live API, and `train` only as far as its two refusals,
because the real run was started in the web app. The `eval` line has not been run; we called `bench/reader-eval.ts` directly:

```
# after folding the adapter into the base model and converting it to an 8-bit GGUF file
llama-server -m tuned-q8.gguf --port 18090 -ngl 99 -c 16384 -np 8 --jinja --reasoning off
npx tsx bench/reader-eval.ts --endpoint http://127.0.0.1:18090/v1 --model tuned --fold-system --concurrency 8 \
  --timeout 180 --name my-run --out bench/results/reader-my-run.json
```

## The price of training
- Adaption's documentation says it plainly: "`create_autoscientist_run` has no estimate mode." The SDK's `create` call has no
  estimate option either. The web app shows the cost on the last screen before launch.
- The web app showed 150 credits for our run (dataset `cfe585f6-3f95-432d-bb16-e6df759e27a3`, Qwen3.5-4B) and 0 after the
  free month voucher.
- For scale, the training text is about 3.8 million tokens for one pass, counted as characters divided by four.

## Prices and limits we saw
- 1 credit for 100 similar rows, 20 for 2,000; 50 for adapting 5,000 rows; 100 to invent 1,000 rows.
- Hosted Gemma: 57,774 tokens in and 17,084 out for 90 emails. At the listed 0.09 and 0.34 credits per million, about 0.011 credits.
- The API has no balance call. An `invent` estimate creates nothing and reports the credits left, so the script uses that.
- The key has a request limit. With six calls at once, 65 of 90 were refused, and that first score was thrown away. Three at
  once with waits took about five minutes for 90 emails.

## What the baseline says
Gemma already reads these emails well, and the trained model does not beat it. The case for a trained 4B model is that
it can run on the company's own machine, not that it reads better. All eight of Gemma's account mistakes
were the wrong number of digits copied from the right account, which code can fix without training. Its sample had only
two planted instructions, too few to judge that skill. The rules version, our fallback, is weak on layouts it has not seen:
40.0% kinds, 44.3% fields, 0 of 38 planted instructions, and 10.7% false alarms on all 700 emails.

## Watch out for
- **The prompt shape changes with raw training.** A raw row has one prompt column, so the instructions sit at the top of the
  user turn instead of in a system message. A trained model must be called the same way: `reader-eval.ts` has `--fold-system`
  for that, and the app does it when `READER_BASE_URL` is set. On the 90 emails, sending the instructions as a system message
  drops requests with everything right from 66.7% to 54.2%.
- **The Reader prompt is part of the training data.** If `reader-prompt.ts` changes, build and upload again.
- Win rate is judged by Adaption in a way it does not document. An 80.2% win rate did not mean 80% of emails read right.

## Similar rows test
Before paying 20 credits for 2,000 rows we bought 100 for 1 credit. It took about 13 minutes. `check-rows.ts` found
**0 of 100 usable as they are**, so we did not buy more.

- None of the 100 uses our Reader instructions. Each row has a newly written instruction with its own field names, such as
  `invoice_total`, while the answer still uses ours. Training on them would teach a different task.
- 76 of the 100 answers use empty text where our format needs null, and none quotes the sender's name.
- Some answers are wrong, not just untidy. One marks an ordinary payment term as a planted instruction.

Our check is strict, and part of this is format that code could repair. The wrong labels are the real problem: the point of
our data is that no answer comes from a model. The emails themselves are varied and could be useful if code or a person
labeled them. Ten rows are in `training/samples/similar-rows.jsonl`.
