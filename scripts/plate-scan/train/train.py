"""Step 2 of the retraining pipeline (README.md here): fine-tunes CLIP's text
half on JHU meal photos, tests it on the newest photos, and promotes it only
if it beats the live model.

    python scripts/plate-scan/train/train.py [--data DIR] [--dry-run] [--force]

--dry-run  trains and reports but writes nothing to Supabase (saves the
           weights to DIR/tuned.pt). Without Supabase credentials it also
           can't compare with the live model, only with the original one.
--force    trains even below the data thresholds (for learning and testing;
           with few photos, the test scores are mostly noise).

Each photo's training task is the phone's: pick the logged dishes out of
that day's tab (dish candidates plus build-your-own stations, scored the way
features/plate-scan/score.ts does). The image half stays frozen, so phones
download nothing new; only the dish-name embeddings change.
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

MIN_PHOTOS = 150  # don't train at all below this
MIN_NEW_PHOTOS = 25  # since the last run, so a run has something new to learn
TEST_FRACTION = 0.2  # the newest photos: train on the past, test on the future
VAL_FRACTION = 0.15  # the newest training photos, to pick the epoch
MIN_GAIN = 0.02  # recall@8 a new model must add over the live one
TOP = 8  # chips the app shows


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--data", default=str(DATA))
    parser.add_argument("--dry-run", action="store_true")
    parser.add_argument("--force", action="store_true")
    parser.add_argument("--epochs", type=int, default=10)
    parser.add_argument("--lr", type=float, default=1e-5)
    parser.add_argument("--batch", type=int, default=16)
    parser.add_argument("--seed", type=int, default=0)
    parser.add_argument("--device", default="cpu", help="cpu, cuda, or mps (Apple GPU)")
    args = parser.parse_args()
    data = Path(args.data)
    random.seed(args.seed)
    torch.manual_seed(args.seed)

    config = load_config(data)
    photos = json.loads((data / "manifest.json").read_text())["photos"]
    sb = Supabase.from_env(required=not args.dry_run)
    runs, live = previous_runs(sb, config, args.dry_run)

    # ---- enough new data? ----
    n = len(photos)
    if not args.force:
        if n < MIN_PHOTOS:
            return report(data, f"Skipped: {n} labeled photos, training starts at {MIN_PHOTOS}.")
        if runs and n - runs[0]["photos"] < MIN_NEW_PHOTOS:
            return report(data, f"Skipped: {n - runs[0]['photos']} new photos since the last run, needs {MIN_NEW_PHOTOS}.")
    if n < 3:
        return report(data, f"Skipped: {n} labeled photos is too few even with --force.")

    # ---- split by time ----
    n_test = max(1, round(n * TEST_FRACTION))
    train, test = photos[:-n_test], photos[-n_test:]
    n_val = max(1, round(len(train) * VAL_FRACTION)) if len(train) >= 10 else 0
    fit, val = (train[:-n_val], train[-n_val:]) if n_val else (train, [])
    print(f"{n} photos: {len(fit)} train, {len(val)} validation, {len(test)} test (newest)")

    base, tokenizer = load_clip(args.device)
    feats = {p["mealId"]: F.normalize(torch.tensor(p["features"]), dim=-1).to(args.device) for p in photos}
    stations = {k: F.normalize(torch.tensor(v), dim=-1).to(args.device) for k, v in config["stations"].items()}
    scorer = Scorer(config, tokenizer, stations, feats)

    # ---- baselines ----
    metrics = {"base": scorer.evaluate(base, test)}
    live_model = None
    if live:
        live_model = with_weights(base, sb.download("plate-scan-models", live["weights_path"]), config["model"])
        metrics["live"] = scorer.evaluate(live_model, test)

    # ---- train ----
    model = trainable_copy(base)
    params = [p for p in model.parameters() if p.requires_grad]
    print(f"Training {sum(p.numel() for p in params) / 1e6:.1f}M of {sum(p.numel() for p in model.parameters()) / 1e6:.0f}M weights "
          f"({len(trainable_names(model))} tensors)")
    optimizer = torch.optim.AdamW(params, lr=args.lr, weight_decay=0.01)
    best = {"epoch": 0, "score": scorer.evaluate(model, val)["recall8"] if val else None, "state": None}
    for epoch in range(1, args.epochs + 1):
        loss = scorer.train_epoch(model, optimizer, fit, args.batch)
        line = f"epoch {epoch}: loss {loss:.3f}"
        if val:
            score = scorer.evaluate(model, val)["recall8"]
            line += f", validation recall@{TOP} {score:.3f}"
            if score > best["score"]:
                best = {"epoch": epoch, "score": score, "state": snapshot(model)}
        print(line)
    if val:
        if best["state"] is None:
            print("No epoch beat the untrained model on validation; keeping the original weights.")
            model = base
        else:
            model.load_state_dict(best["state"], strict=False)
            print(f"Keeping epoch {best['epoch']}")
    metrics["tuned"] = scorer.evaluate(model, test)
    metrics["tuned"]["epoch"] = best["epoch"] if val else args.epochs

    # ---- promote? ----
    reference = metrics.get("live", metrics["base"])
    gain = metrics["tuned"]["recall8"] - reference["recall8"]
    promote = (
        model is not base
        and gain >= MIN_GAIN
        and metrics["tuned"]["recall8"] - metrics["base"]["recall8"] >= MIN_GAIN
        and metrics["tuned"]["top1"] >= reference["top1"]
    )
    against = "live model" if live else "original model"
    verdict = (
        f"Promoted: recall@{TOP} +{gain:.3f} over the {against}."
        if promote
        else f"Not promoted: recall@{TOP} {gain:+.3f} over the {against} (needs +{MIN_GAIN}, and top-1 no worse)."
    )

    weights = save_weights(model, config["model"]) if model is not base else None
    if weights:
        (data / "tuned.pt").write_bytes(weights)
    if args.dry_run or not sb:
        return report(data, verdict + " (dry run: nothing saved to Supabase)", metrics, len(fit) + len(val), len(test), n)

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
                "photos": n,
                "train_photos": len(fit) + len(val),
                "test_photos": len(test),
                "metrics": metrics,
                "weights_path": path,
                "promoted_at": now if promote else None,
            }
        ],
    )
    if promote:
        count = embed(sb, config, model, tokenizer, since=now, everything=True)
        verdict += f" Upserted {count} tuned dish embeddings."
    report(data, verdict, metrics, len(fit) + len(val), len(test), n)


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


def snapshot(model) -> dict[str, torch.Tensor]:
    names = set(trainable_names(model))
    return {k: v.detach().clone() for k, v in model.named_parameters() if k in names}


class Scorer:
    """Scores a photo's candidates like features/plate-scan/score.ts: softmax
    over the tab per crop (logit scale 100), averaged over crops, plus a small
    boost for mains. Lookalike grouping is left out, so recall here runs a bit
    under the app's; it's the same for every model compared."""

    def __init__(self, config: dict, tokenizer, stations: dict, feats: dict):
        self.templates = config["templates"]
        self.scale = config["logitScale"]
        self.prior_main = config["priorMain"]
        self.tokenizer = tokenizer
        self.stations = stations
        self.feats = feats

    def vectors(self, model, photos: list[dict]) -> dict[str, torch.Tensor]:
        """Dish vectors for every dish candidate in these photos (with gradients when training)."""
        labels = sorted({c["label"] for p in photos for c in p["candidates"] if c["kind"] == "dish"})
        if not labels:
            return {}
        return dict(zip(labels, encode_dishes(model, self.tokenizer, labels, self.templates)))

    def logits(self, photo: dict, dish_vectors: dict) -> torch.Tensor:
        """[crops, candidates]."""
        rows = [self.stations[c["label"]] if c["kind"] == "station" else dish_vectors[c["label"]] for c in photo["candidates"]]
        return self.scale * self.feats[photo["mealId"]] @ torch.stack(rows).T

    def evaluate(self, model, photos: list[dict]) -> dict:
        if not photos:
            return {"top1": 0.0, "recall8": 0.0, "photos": 0}
        top1 = recall = 0.0
        with torch.no_grad():
            vectors = self.vectors(model, photos)
            for photo in photos:
                probs = self.logits(photo, vectors).softmax(dim=-1).mean(dim=0)
                mains = torch.tensor([self.prior_main if c["isMain"] else 0.0 for c in photo["candidates"]], device=probs.device)
                order = (probs.log() + mains).argsort(descending=True).tolist()
                keys = [photo["candidates"][i]["key"] for i in order]
                positives = set(photo["positives"])
                top1 += keys[0] in positives
                recall += len(positives & set(keys[:TOP])) / len(positives)
        return {"top1": round(top1 / len(photos), 4), "recall8": round(recall / len(photos), 4), "photos": len(photos)}

    def train_epoch(self, model, optimizer, photos: list[dict], batch: int) -> float:
        """One pass. Each logged dish is a right answer against the tab's
        other candidates; other logged dishes on the plate aren't counted as wrong."""
        order = photos[:]
        random.shuffle(order)
        total, steps = 0.0, 0
        for i in range(0, len(order), batch):
            chunk = order[i : i + batch]
            vectors = self.vectors(model, chunk)
            losses = []
            for photo in chunk:
                if not any(c["kind"] == "dish" for c in photo["candidates"]):
                    continue  # stations only: nothing trainable to learn from
                logits = self.logits(photo, vectors)
                keys = [c["key"] for c in photo["candidates"]]
                positives = [keys.index(k) for k in photo["positives"]]
                for p in positives:
                    masked = logits.clone()
                    others = [q for q in positives if q != p]
                    if others:
                        masked[:, others] = float("-inf")
                    target = torch.full((logits.shape[0],), p, device=logits.device)
                    losses.append(F.cross_entropy(masked, target))
            if not losses:
                continue
            loss = torch.stack(losses).mean()
            optimizer.zero_grad()
            loss.backward()
            optimizer.step()
            total += loss.item()
            steps += 1
        return total / max(steps, 1)


def report(data: Path, verdict: str, metrics: dict | None = None, train: int = 0, test: int = 0, n: int = 0) -> None:
    lines = ["## Plate-scan retraining", "", verdict, ""]
    if metrics:
        lines += [
            f"{n} labeled photos: trained on the oldest {train}, tested on the newest {test}.",
            "",
            f"| Model | Top-1 | Recall@{TOP} |",
            "|---|---|---|",
        ]
        names = {"base": "Original CLIP", "live": "Live fine-tuned", "tuned": "This run"}
        for key, m in metrics.items():
            lines.append(f"| {names[key]} | {m['top1']:.1%} | {m['recall8']:.1%} |")
        lines.append("")
        if test < 50:
            lines.append(f"With {test} test photos, differences of a few points are noise.")
    text = "\n".join(lines)
    print(text)
    (data / "report.md").write_text(text + "\n")
    summary = os.environ.get("GITHUB_STEP_SUMMARY")
    if summary:
        with open(summary, "a") as f:
            f.write(text + "\n")


if __name__ == "__main__":
    main()
