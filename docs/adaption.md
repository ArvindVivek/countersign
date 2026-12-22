# How we use Adaption

The Reader turns one email into typed claims. The plan is a small open model, Qwen3.5-4B (Apache-2.0), trained on emails
whose facts were picked by code, so no answer in the training set was written by a model.

**Status, December 22, 2026: the data is uploaded and ready. No training run has been started.** The rule we set was to see
a price of 150 credits or less before starting. The API cannot give that price, so a person has to read it in the web app.

## What each feature did for us

| Feature | What we did | Result |
| --- | --- | --- |
| Raw upload | Sent 5,000 of our own rows with `processing_mode="raw"`, so no label could be changed | Accepted. The balance did not move |
| Recommended recipe | Asked for the settings for Qwen3.5-4B on this dataset | LoRA rank 16, alpha 32, 1 epoch, learning rate 0.00001, cosine schedule |
| Estimates | Priced adapting all rows, and growing them | 50 credits and about 73 minutes for all 5,000 rows; 20 credits for 2,000 similar rows. Neither was run |
| Similar rows | Bought a small test: 100 rows for 1 credit | 0 of 100 usable as they are, see the end of this page |
| Hosted models | Ran the same Reader prompt on `gemma-4-31b-it` as the bar a trained model has to meet | 100% kinds, 95.2% fields on 60 test emails; 0 false alarms on 30 harmless ones |
| AutoScientist training | Script ready, with the price as a required input | Not started |
| Adapt | Not used. By default it writes new completions, which could change an amount or an account number | |
| Invent, Blueprint, Translate, warm start, download | Not used yet | |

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
would pass 200. `upload`, `quote` and `status` have been run against the live API, and `train` only as far as its two refusals.
A real `train`, `download` and `eval` have not been run.

## The price of training
- Adaption's documentation says it plainly: "`create_autoscientist_run` has no estimate mode." The SDK's `create` call has no
  estimate option either. The web app shows the cost on the last screen before launch.
- **To start:** open AutoScientist in the web app, choose dataset `countersign-reader-train`
  (`cfe585f6-3f95-432d-bb16-e6df759e27a3`), model Qwen3.5-4B, no added rows, 1 iteration, and read the order summary. If it
  is 150 credits or less, launch it there or pass the number to `train`.
- For scale, the training text is about 3.8 million tokens for one pass, counted as characters divided by four.

## Prices and limits we saw
- 1 credit for 100 similar rows, 20 for 2,000; 50 for adapting 5,000 rows; 100 to invent 1,000 rows.
- Hosted Gemma: 57,774 tokens in and 17,084 out for 90 emails. At the listed 0.09 and 0.34 credits per million, about 0.011 credits.
- The API has no balance call. An `invent` estimate creates nothing and reports the credits left, so the script uses that.
- The key has a request limit. With six calls at once, 65 of 90 were refused, and that first score was thrown away. Three at
  once with waits took about five minutes for 90 emails.

## What the baseline says
Gemma already reads these emails well, so training has little room to improve on it. The case for a trained 4B model is that
it can run on the company's own machine and costs less, not that it reads better. All eight of Gemma's account mistakes
were the wrong number of digits copied from the right account, which code can fix without training. Its sample had only
two planted instructions, too few to judge that skill. The rules version, our fallback, is weak on layouts it has not seen:
40.0% kinds, 44.3% fields, 0 of 38 planted instructions, and 10.7% false alarms on all 700 emails.

## Watch out for
- **The prompt shape changes with raw training.** A raw row has one prompt column, so the instructions sit at the top of the
  user turn instead of in a system message. A trained model must be called the same way: `reader-eval.ts` has `--fold-system`
  for that, and the app's call would need the same change.
- **The Reader prompt is part of the training data.** If `reader-prompt.ts` changes, build and upload again.
- The recommended recipe is one pass at a low learning rate. It may turn out too gentle, and only our own test set will tell.
- Win rate is judged by Adaption in a way it does not document. We will report our own test scores beside it.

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
