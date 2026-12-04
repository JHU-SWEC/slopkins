"""Step 3 of the retraining pipeline (README.md here): dish embeddings from the
live fine-tuned text encoder, stored in dish_embeddings under the '+jhu'
model tag, which the app prefers when every dish on a tab has one.

    python scripts/plate-scan/train/embed_tuned.py [--data DIR] [--all]

Runs after scripts/embed-dishes.ts every 3 hours, and right after a
promotion (train.py calls embed()). It re-embeds only dishes whose tuned row
is missing, renamed, or older than the live model; --all redoes every dish.
Reads the dish names from the original model's rows, so the menus are fetched
in one place. Needs config.json (export-dataset.ts --config-only) and the
same environment variables as the other jobs.
"""
from __future__ import annotations

import argparse
from datetime import datetime, timezone
from pathlib import Path

import torch

from clip_jhu import DATA, MissingSchema, Supabase, encode_dishes, encode_int8, live_run, load_clip, load_config, with_weights


def embed(sb: Supabase, config: dict, model, tokenizer, since: str, everything: bool = False) -> int:
    """Upserts tuned embeddings for every dish that needs one. Returns how many."""
    version = config["promptVersion"]
    base = sb.select(
        "dish_embeddings",
        {"select": "nutrislice_food_id,name", "model": f"eq.{config['model']}", "prompt_version": f"eq.{version}"},
    )
    fresh = (
        {}
        if everything
        else {
            r["nutrislice_food_id"]: r["name"]
            for r in sb.select(
                "dish_embeddings",
                {
                    "select": "nutrislice_food_id,name",
                    "model": f"eq.{config['tunedModel']}",
                    "prompt_version": f"eq.{version}",
                    "updated_at": f"gte.{since}",
                },
            )
        }
    )
    todo = [r for r in base if fresh.get(r["nutrislice_food_id"]) != r["name"]]
    if not todo:
        return 0

    now = datetime.now(timezone.utc).isoformat()
    rows = []
    for i in range(0, len(todo), 512):
        chunk = todo[i : i + 512]
        with torch.no_grad():
            vectors = encode_dishes(model, tokenizer, [r["name"] for r in chunk], config["templates"]).cpu().numpy()
        for row, vector in zip(chunk, vectors):
            embedding, scale = encode_int8(vector)
            rows.append(
                {
                    "nutrislice_food_id": row["nutrislice_food_id"],
                    "model": config["tunedModel"],
                    "prompt_version": version,
                    "name": row["name"],
                    "embedding": embedding,
                    "scale": scale,
                    "updated_at": now,
                }
            )
    sb.insert("dish_embeddings", rows, on_conflict="nutrislice_food_id,model,prompt_version")
    return len(rows)


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--data", default=str(DATA), help="folder with config.json")
    parser.add_argument("--all", action="store_true", help="re-embed every dish")
    args = parser.parse_args()

    config = load_config(Path(args.data))
    sb = Supabase.from_env()
    try:
        live = live_run(sb, config)
    except MissingSchema as error:
        print(error, "Nothing to do.")
        return
    if not live:
        print("No fine-tuned model has been promoted yet; the app uses the original embeddings.")
        return

    base, tokenizer = load_clip()
    model = with_weights(base, sb.download("plate-scan-models", live["weights_path"]), config["model"])
    n = embed(sb, config, model, tokenizer, since=live["promoted_at"], everything=args.all)
    print(f"Upserted {n} tuned embeddings (run {live['id']}, {config['tunedModel']}).")


if __name__ == "__main__":
    main()
