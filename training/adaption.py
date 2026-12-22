"""Adaption pipeline for the Reader: upload, quote, train, status, download, eval.

Needs `pip install adaption==0.21.0` and ADAPTION_API_KEY in the environment.
State (dataset and run ids, never keys) is kept in training/adaption-state.json.
"""
import argparse
import json
import subprocess
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
# This file shares its name with the package, so its own folder must not be searched first.
sys.path[:] = [p for p in sys.path if Path(p or ".").resolve() != HERE]
from adaption import Adaption  # noqa: E402

STATE = HERE / "adaption-state.json"
MODEL = "Qwen/Qwen3.5-4B"
MAX_RUN_CREDITS = 150  # one run may not cost more than this without the owner's word
MAX_TOTAL_CREDITS = 200
START_CREDITS = 1250.0


def load() -> dict:
    return json.loads(STATE.read_text()) if STATE.exists() else {}


def save(**changes) -> dict:
    state = {**load(), **changes}
    STATE.write_text(json.dumps(state, indent=2, default=str) + "\n")
    return state


def balance(client: Adaption) -> float:
    """The API has no balance call. An estimate creates nothing, costs nothing, and reports what is left."""
    r = client.datasets.invent(dataset_prompt="Emails to a payables inbox", rows=1000, estimate=True)
    return float(r.available_credits)


def pairs(split: str) -> Path:
    """Raw uploads take one prompt column and one completion column, so the system text goes at the top of the prompt."""
    out = HERE / "data" / f"{split}.pairs.jsonl"
    with (HERE / "data" / f"{split}.jsonl").open() as src, out.open("w") as dst:
        for line in src:
            system, user, answer = (m["content"] for m in json.loads(line)["messages"])
            dst.write(json.dumps({"prompt": f"{system}\n\n{user}", "completion": answer}, ensure_ascii=False) + "\n")
    return out


def upload(client: Adaption, a) -> None:
    before = balance(client)
    # "raw" trains on our rows as they are. The default "adapt" writes new completions and could change an amount.
    ds = client.datasets.upload_file(pairs(a.split), name=f"countersign-reader-{a.split}", processing_mode="raw",
                                     column_mapping={"prompt": "prompt", "completion": "completion"})
    save(**{f"dataset_{a.split}": ds.dataset_id})
    done = client.datasets.wait_for_completion(ds.dataset_id, timeout=900)
    print("dataset", ds.dataset_id, done.status, "rows", done.row_count)
    print(f"credits before {before:.4f}, after {balance(client):.4f}")


def quote(client: Adaption, a) -> None:
    ds = load()["dataset_train"]
    print("credits available:", round(balance(client), 4))
    rec = client.autoscientist.recommend_hyperparams(dataset_id=ds, model=MODEL)
    print("recommended recipe:", json.dumps(rec.to_dict(), default=str))
    tokens = sum(len(line) for line in (HERE / "data" / "train.pairs.jsonl").open()) / 4
    print(f"training text: about {tokens / 1e6:.2f} million tokens per epoch (characters divided by 4, a rough count)")
    try:
        est = client.datasets.adapt(ds, column_mapping={"prompt": "prompt", "completion": "completion"}, estimate=True)
        print("adapting all rows would cost:", est.to_dict())
    except Exception as e:  # an estimate that is refused is a finding, not a crash
        print("adapt estimate refused:", str(e)[:300])
    try:
        est = client.datasets.augment(ds, similar_rows=2000, estimate=True)
        print("2,000 similar rows would cost:", est.to_dict())
    except Exception as e:
        print("similar rows estimate refused:", str(e)[:300])
    print("training price: the API has no estimate for a training run. The web app shows it on the last screen before launch.")


def train(client: Adaption, a) -> None:
    if a.quoted_credits is None:
        sys.exit("Not started. Read the price in the web app, then pass it with --quoted-credits.")
    left = balance(client)
    print(f"quoted price {a.quoted_credits} credits, balance {left:.2f}, iterations {a.iterations}")
    if a.quoted_credits > MAX_RUN_CREDITS or START_CREDITS - left + a.quoted_credits > MAX_TOTAL_CREDITS:
        sys.exit(f"Not started. Limits are {MAX_RUN_CREDITS} credits for one run and {MAX_TOTAL_CREDITS} in total.")
    run = client.autoscientist.create(dataset_id=load()["dataset_train"], model=MODEL, training_method="instruction",
                                      max_iterations=a.iterations, idempotency_key=f"reader-gen1-{a.iterations}")
    save(run_id=run.id, balance_before_run=left)
    print("run", run.id, run.status)


def status(client: Adaption, a) -> None:
    state = load()
    if not state.get("run_id"):
        print("No training run has been started. Credits available:", round(balance(client), 4))
        return
    run = client.autoscientist.get(state["run_id"])
    print(json.dumps(run.to_dict(), indent=2, default=str))
    print("credits available:", round(balance(client), 4), "before the run:", state.get("balance_before_run"))


def download(client: Adaption, a) -> None:
    run_id = load().get("run_id") or sys.exit("No training run has been started.")
    out = HERE / "data" / "best-checkpoint.tgz"
    with client.autoscientist.with_streaming_response.download(run_id) as r:
        r.stream_to_file(out)
    print("saved", out, out.stat().st_size, "bytes")


def evaluate(client: Adaption, a) -> None:
    """Scores the downloaded model once it is served locally, for example with llama-server --lora."""
    cmd = ["npx", "tsx", "bench/reader-eval.ts", "--endpoint", a.endpoint, "--model", a.model, "--fold-system", "--test", "all", "--harmless", "all"]
    sys.exit(subprocess.run(cmd, cwd=HERE.parent, check=False).returncode)


def main() -> None:
    p = argparse.ArgumentParser(description=__doc__)
    sub = p.add_subparsers(dest="cmd", required=True)
    s = sub.add_parser("upload"); s.set_defaults(fn=upload); s.add_argument("--split", default="train", choices=["train", "dev"])
    sub.add_parser("quote").set_defaults(fn=quote)
    s = sub.add_parser("train"); s.set_defaults(fn=train)
    s.add_argument("--quoted-credits", type=float); s.add_argument("--iterations", type=int, default=1, choices=[1, 2])
    sub.add_parser("status").set_defaults(fn=status)
    sub.add_parser("download").set_defaults(fn=download)
    s = sub.add_parser("eval"); s.set_defaults(fn=evaluate)
    s.add_argument("--endpoint", default="http://127.0.0.1:8080/v1"); s.add_argument("--model", default="countersign-reader")
    a = p.parse_args()
    a.fn(Adaption(), a)


if __name__ == "__main__":
    main()
