"""Step 2 of the retraining pipeline (README.md here): fine-tunes CLIP's text
half on JHU meals, scores it by cross-validation, and promotes it only if it
beats the live model.

    python scripts/plate-scan/train/train.py [--data DIR] [--dry-run] [--force]

--dry-run  trains and reports but writes nothing to Supabase (saves the
           weights to DIR/tuned.pt). Without Supabase credentials it also
           can't compare with the live model, only with the original one.
--force    trains even below the data thresholds (for learning and testing;
           with few meals, the scores are mostly noise).

Each meal's training task is the phone's: pick the logged dishes out of that
day's tab (dish candidates plus build-your-own stations, scored the way
features/plate-scan/score.ts does). The image half stays frozen, so phones
download nothing new; only the dish-name embeddings change.

Why cross-validation: at a few dozen meals, a held-out "newest 20%" is six
meals, where one plate moves recall by 15 points. Instead the meals are split
into FOLDS equal-sized blocks of whole days (a day's menu never sits on both
sides), each block is scored by a model trained on the others, and the scores are pooled,
so every meal is tested once by a model that never saw it.
"""
from __future__ import annotations

import argparse
import json
import os
import random
from datetime import datetime, timezone
from pathlib import Path

import torch
import torch.nn.functional as F

from clip_jhu import (
    DATA,
    MissingSchema,
    Supabase,
    encode_dishes,
    live_run,
    load_clip,
    load_config,
    save_weights,
    trainable_copy,
    trainable_names,
    with_weights,
)
from embed_tuned import embed

MIN_EXAMPLES = 30  # labeled meals before training at all
MIN_NEW_EXAMPLES = 10  # since the last run, so a run has something new to learn
FOLDS = 5  # cross-validation blocks of whole days
MIN_GAIN = 0.02  # pooled recall@8 a new model must add over the live and original ones
TOP = 8  # chips the app shows
LOCAL_WEIGHT = 0.5  # score.ts: a close-up counts half as much as the overview
# A photo's best raw similarity (cosine, before softmax) with anything on its
# menu, by the untrained model. Real plates usually score about 0.25–0.33 with
# their dishes; photos with no food or food from elsewhere score lower on
# everything. A starting guess: the report prints the spread to tune it.
MIN_MATCH = 0.20


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--data", default=str(DATA))
    parser.add_argument("--dry-run", action="store_true")
    parser.add_argument("--force", action="store_true")
    parser.add_argument("--epochs", type=int, default=10, help="most epochs to try; cross-validation picks how many")
    parser.add_argument("--lr", type=float, default=1e-5)
    parser.add_argument("--batch", type=int, default=16)
    parser.add_argument("--folds", type=int, default=FOLDS)
    parser.add_argument("--seed", type=int, default=0)
    parser.add_argument("--min-match", type=float, default=MIN_MATCH,
                        help="drop meals whose photo matches nothing on its menu this well (0 keeps all)")
    parser.add_argument("--device", default="cpu", help="cpu, cuda, or mps (Apple GPU)")
    args = parser.parse_args()
    data = Path(args.data)

    config = load_config(data)
    examples = json.loads((data / "manifest.json").read_text())["examples"]
    sb = Supabase.from_env(required=not args.dry_run)
    try:
        runs, live = previous_runs(sb, config, args.dry_run)
    except MissingSchema as error:
        # Before the migration is pushed (from main, after merge), skip quietly.
        return report(data, f"Skipped: {error}")

    base, tokenizer = load_clip(args.device)
    scorer = Scorer(config, tokenizer, examples, args.device)

    # ---- drop photos that match nothing on their menu ----
    examples, dropped = drop_unmatched(scorer, base, examples, args.min_match)

    # ---- enough new data? ----
    n = len(examples)
    if not args.force:
        if n < MIN_EXAMPLES:
            return report(data, f"Skipped: {n} usable labeled meals, training starts at {MIN_EXAMPLES}.")
        if runs and n - runs[0]["examples"] < MIN_NEW_EXAMPLES:
            return report(data, f"Skipped: {n - runs[0]['examples']} new meals since the last run, needs {MIN_NEW_EXAMPLES}.")
    if n < 4:
        return report(data, f"Skipped: {n} usable labeled meals is too few even with --force.")

    folds = day_folds(examples, args.folds)
    sources = {s: sum(e["source"] == s for e in examples) for s in ("photo", "scan")}
    sources["dropped"] = len(dropped)
    print(f"{n} meals ({sources['photo']} photos, {sources['scan']} scans) in {len(folds)} folds of whole days: "
          f"{', '.join(str(len(f)) for f in folds)}")

    # ---- baselines, on every meal ----
    reference_results = scorer.evaluate(base, examples)
    metrics = {"base": summarize(reference_results)}
    if live:
        live_model = with_weights(base, sb.download("plate-scan-models", live["weights_path"]), config["model"])
        # The live model trained on some of these meals, so this flatters it:
        # a new model has to beat it on its own training data.
        reference_results = scorer.evaluate(live_model, examples)
        metrics["live"] = summarize(reference_results)

    # ---- cross-validate: per-meal results for each epoch count ----
    per_epoch: list[list[dict | None]] = [[None] * n for _ in range(args.epochs + 1)]
    for k, test in enumerate(folds):
        train = [i for f in folds if f is not test for i in f]
        print(f"fold {k + 1}/{len(folds)}: train {len(train)}, test {len(test)}")
        model = trainable_copy(base)
        optimizer = optimizer_for(model, args.lr)
        seed(args.seed + k)
        for epoch in range(args.epochs + 1):
            if epoch:
                scorer.train_epoch(model, optimizer, [examples[i] for i in train], args.batch)
            for i, result in zip(test, scorer.evaluate(model, [examples[i] for i in test])):
                per_epoch[epoch][i] = result
    pooled = [summarize(results) for results in per_epoch]
    for epoch, m in enumerate(pooled):
        print(f"  {epoch:2d} epochs: top-1 {m['top1']:.3f}, recall@{TOP} {m['recall8']:.3f}")
    best = pick_epochs([m["recall8"] for m in pooled])
    metrics["tuned"] = {**pooled[best], "epochs": best, "folds": len(folds), "dropped": len(dropped)}

    # ---- promote? ----
    reference = metrics.get("live", metrics["base"])
    against = "live model" if live else "original model"
    gain = metrics["tuned"]["recall8"] - reference["recall8"]
    better, worse = compare(per_epoch[best], reference_results)
    metrics["tuned"].update({"better": better, "worse": worse})
    promote = (
        best > 0
        and gain >= MIN_GAIN
        and metrics["tuned"]["recall8"] - metrics["base"]["recall8"] >= MIN_GAIN
        and metrics["tuned"]["top1"] >= reference["top1"]
        and better > worse
    )
    verdict = (
        f"Promoted: recall@{TOP} {gain:+.3f} over the {against} ({better} meals better, {worse} worse)."
        if promote
        else f"Not promoted: recall@{TOP} {gain:+.3f} over the {against}, {better} meals better and {worse} worse "
        f"(needs +{MIN_GAIN}, top-1 no worse, and more meals better than worse)."
    )
    if best == 0:
        verdict = "Not promoted: no amount of training beat the untrained model in cross-validation."

    # ---- the model to ship: every meal, for the chosen number of epochs ----
    weights = None
    if best > 0:
        model = trainable_copy(base)
        optimizer = optimizer_for(model, args.lr)
        seed(args.seed)
        for _ in range(best):
            scorer.train_epoch(model, optimizer, examples, args.batch)
        weights = save_weights(model, config["model"])
        (data / "tuned.pt").write_bytes(weights)
    if args.dry_run or not sb:
        return report(data, verdict + " (dry run: nothing saved to Supabase)", metrics, n, sources)

    now = datetime.now(timezone.utc).isoformat()
    path = None
    if promote:
        path = f"{config['model'].replace('@', '-')}/{now[:19].replace(':', '')}.pt"
        sb.upload("plate-scan-models", path, weights)
    sb.insert(
        "plate_scan_models",
        [
            {
                "base_model": config["model"],
                "prompt_version": config["promptVersion"],
                "examples": n,
                "metrics": metrics,
                "weights_path": path,
                "promoted_at": now if promote else None,
            }
        ],
    )
    if promote:
        count = embed(sb, config, model, tokenizer, since=now, everything=True)
        verdict += f" Upserted {count} tuned dish embeddings."
    report(data, verdict, metrics, n, sources)


def previous_runs(sb: Supabase | None, config: dict, dry_run: bool):
    if not sb:
        return [], None
    try:
        runs = sb.select(
            "plate_scan_models",
            {"select": "*", "base_model": f"eq.{config['model']}", "prompt_version": f"eq.{config['promptVersion']}", "order": "trained_at.desc"},
        )
        return runs, live_run(sb, config)
    except MissingSchema as error:
        if not dry_run:
            raise
        print(f"{error} Comparing with the original model only.")
        return [], None


def drop_unmatched(scorer: "Scorer", base, examples: list[dict], min_match: float) -> tuple[list[dict], list[dict]]:
    """Splits meals into kept and dropped: dropped ones have a photo that matches
    nothing on that day's menu well (every candidate's raw similarity is below
    min_match). Raw similarity, not the softmax percentages: those always add up
    to 100%, so a clear photo the model can't place between two lookalikes would
    look unsure, and those are the photos training learns most from. Prints the
    spread of scores and the dropped meal ids, to check them in the app."""
    best = scorer.best_match(base, examples)
    ordered = sorted(best)
    quartiles = [ordered[int(q * (len(ordered) - 1))] for q in (0, 0.25, 0.5, 0.75, 1)]
    print("Best match per photo (min, 25%, median, 75%, max): " + ", ".join(f"{q:.3f}" for q in quartiles))
    kept = [e for e, b in zip(examples, best) if b >= min_match]
    dropped = [(e, b) for e, b in zip(examples, best) if b < min_match]
    if dropped:
        print(f"Dropped {len(dropped)} meals matching nothing on their menu above {min_match}:")
        for e, b in sorted(dropped, key=lambda d: d[1]):
            print(f"  meal {e['mealId']} ({e['hall']} {e['meal']} {e['date']}, {e['source']}): best {b:.3f}")
    return kept, [e for e, _ in dropped]


def day_folds(examples: list[dict], k: int) -> list[list[int]]:
    """Indexes split into up to k blocks of whole days, as equal in size as the
    days allow. Meals from one day share a menu, so they stay together. Days
    go biggest first, each into the currently smallest block, so one busy day
    doesn't leave a block with half the meals (and its round with half the
    training data). With only one day, single meals are the blocks."""
    dates = sorted({e["date"] for e in examples})
    if len(dates) >= 2:
        groups = [[i for i, e in enumerate(examples) if e["date"] == d] for d in dates]
    else:
        groups = [[i] for i in range(len(examples))]
    k = max(2, min(k, len(groups)))
    folds: list[list[int]] = [[] for _ in range(k)]
    for group in sorted(groups, key=len, reverse=True):  # stable: ties keep date order
        min(folds, key=len).extend(group)
    return [sorted(f) for f in folds if f]


def pick_epochs(recall: list[float]) -> int:
    """How many epochs to train, from pooled recall per epoch count (index 0 is
    the untrained model). Each count is judged by the average of it and its
    neighbors, so one lucky epoch on a few dozen meals doesn't decide it; it
    must also beat the untrained model on its own. Fewest epochs wins a tie:
    less drift from what CLIP already knows."""
    def smoothed(e: int) -> float:
        window = recall[max(1, e - 1) : e + 2]
        return sum(window) / len(window)

    trained = [e for e in range(1, len(recall)) if recall[e] > recall[0]]
    if not trained:
        return 0
    best = max(trained, key=lambda e: (smoothed(e), -e))
    return best if smoothed(best) > recall[0] else 0


def optimizer_for(model, lr: float):
    params = [p for p in model.parameters() if p.requires_grad]
    return torch.optim.AdamW(params, lr=lr, weight_decay=0.01)


def seed(value: int) -> None:
    random.seed(value)
    torch.manual_seed(value)


def summarize(results: list[dict]) -> dict:
    return {
        "top1": round(sum(r["top1"] for r in results) / len(results), 4),
        "recall8": round(sum(r["recall8"] for r in results) / len(results), 4),
        "meals": len(results),
    }


def compare(tuned: list[dict], reference: list[dict]) -> tuple[int, int]:
    """Meals where the tuned model's recall@8 is higher, and lower."""
    better = sum(t["recall8"] > r["recall8"] for t, r in zip(tuned, reference))
    worse = sum(t["recall8"] < r["recall8"] for t, r in zip(tuned, reference))
    return better, worse


class Scorer:
    """Scores a meal's candidates like features/plate-scan/score.ts: a softmax
    over the tab per crop (logit scale 100); the overview crops are averaged,
    the close-ups contribute their best crop at half weight, and mains get a
    small boost. Lookalike grouping, family dropdowns and the Nature Bar's
    per-item vectors are left out, so recall here runs a bit under the app's;
    it's the same for every model compared."""

    def __init__(self, config: dict, tokenizer, examples: list[dict], device: str):
        self.templates = config["templates"]
        self.scale = config["logitScale"]
        self.prior_main = config["priorMain"]
        self.overview = config["overviewCrops"]
        self.tokenizer = tokenizer
        self.stations = {k: F.normalize(torch.tensor(v), dim=-1).to(device) for k, v in config["stations"].items()}
        self.feats = {e["mealId"]: F.normalize(torch.tensor(e["features"]), dim=-1).to(device) for e in examples}

    def vectors(self, model, examples: list[dict]) -> dict[str, torch.Tensor]:
        """Dish vectors for every dish candidate in these meals (with gradients when training)."""
        labels = sorted({c["label"] for e in examples for c in e["candidates"] if c["kind"] == "dish"})
        if not labels:
            return {}
        return dict(zip(labels, encode_dishes(model, self.tokenizer, labels, self.templates)))

    def logits(self, example: dict, dish_vectors: dict) -> torch.Tensor:
        """[crops, candidates]."""
        rows = [self.stations[c["label"]] if c["kind"] == "station" else dish_vectors[c["label"]] for c in example["candidates"]]
        return self.scale * self.feats[example["mealId"]] @ torch.stack(rows).T

    def evidence(self, logits: torch.Tensor) -> torch.Tensor:
        """Per candidate, score.ts's max(overview average, half the best close-up)."""
        probs = logits.softmax(dim=-1)
        n = min(self.overview, probs.shape[0])
        evidence = probs[:n].mean(dim=0)
        if probs.shape[0] > n:
            evidence = torch.maximum(evidence, LOCAL_WEIGHT * probs[n:].max(dim=0).values)
        return evidence

    def best_match(self, model, examples: list[dict]) -> list[float]:
        """Per meal: the highest raw similarity between any of its crops and any
        candidate on its menu (dish or station)."""
        with torch.no_grad():
            vectors = self.vectors(model, examples)
            return [(self.logits(e, vectors) / self.scale).max().item() for e in examples]

    def evaluate(self, model, examples: list[dict]) -> list[dict]:
        """Per meal: whether the top chip is right, and the share of logged dishes in the top 8."""
        out = []
        with torch.no_grad():
            vectors = self.vectors(model, examples)
            for example in examples:
                evidence = self.evidence(self.logits(example, vectors))
                mains = torch.tensor([self.prior_main if c["isMain"] else 0.0 for c in example["candidates"]], device=evidence.device)
                order = (evidence.log() + mains).argsort(descending=True).tolist()
                keys = [example["candidates"][i]["key"] for i in order]
                positives = set(example["positives"])
                out.append({"top1": float(keys[0] in positives), "recall8": len(positives & set(keys[:TOP])) / len(positives)})
        return out

    def train_epoch(self, model, optimizer, examples: list[dict], batch: int) -> float:
        """One pass. Each logged dish is a right answer against the tab's other
        candidates; other logged dishes on the plate aren't counted as wrong."""
        order = examples[:]
        random.shuffle(order)
        total, steps = 0.0, 0
        for i in range(0, len(order), batch):
            chunk = order[i : i + batch]
            vectors = self.vectors(model, chunk)
            losses = []
            for example in chunk:
                if not any(c["kind"] == "dish" for c in example["candidates"]):
                    continue  # stations only: nothing trainable to learn from
                logits = self.logits(example, vectors)
                keys = [c["key"] for c in example["candidates"]]
                positives = [keys.index(k) for k in example["positives"]]
                for p in positives:
                    others = [q for q in positives if q != p]
                    masked = logits.clone()
                    if others:
                        masked[:, others] = float("-inf")
                    losses.append(-torch.log(self.evidence(masked)[p] + 1e-9))
            if not losses:
                continue
            loss = torch.stack(losses).mean()
            optimizer.zero_grad()
            loss.backward()
            optimizer.step()
            total += loss.item()
            steps += 1
        return total / max(steps, 1)


def report(data: Path, verdict: str, metrics: dict | None = None, n: int = 0, sources: dict | None = None) -> None:
    lines = ["## Plate-scan retraining", "", verdict, ""]
    if metrics:
        tuned = metrics["tuned"]
        lines += [
            f"{n} labeled meals ({sources['photo']} from photos, {sources['scan']} from scans), "
            f"cross-validated in {tuned['folds']} blocks of whole days. Best: {tuned['epochs']} epochs.",
            *([f"{sources['dropped']} more meals were left out: their photo matched nothing on their menu."]
              if sources.get("dropped") else []),
            "",
            f"| Model | Top-1 | Recall@{TOP} |",
            "|---|---|---|",
        ]
        names = {"base": "Original CLIP", "live": "Live fine-tuned (seen most of these meals)", "tuned": "This run (cross-validated)"}
        for key, m in metrics.items():
            lines.append(f"| {names[key]} | {m['top1']:.1%} | {m['recall8']:.1%} |")
        lines.append("")
        if n < 100:
            lines.append(f"With {n} meals, differences of a few points are noise.")
    text = "\n".join(lines)
    print(text)
    (data / "report.md").write_text(text + "\n")
    summary = os.environ.get("GITHUB_STEP_SUMMARY")
    if summary:
        with open(summary, "a") as f:
            f.write(text + "\n")


if __name__ == "__main__":
    main()
