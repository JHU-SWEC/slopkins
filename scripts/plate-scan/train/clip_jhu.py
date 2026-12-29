"""Shared code for train.py and embed_tuned.py (see README.md here).

OpenAI CLIP ViT-B/32 through open_clip: the same weights as the ONNX model
phones run (Xenova/clip-vit-base-patch32), so a model whose image half is
left alone stays compatible with the app. Only the last few layers of the
text half are fine-tuned, and only those are saved.
"""
from __future__ import annotations

import base64
import copy
import io
import json
import os
import sys
from pathlib import Path

import numpy as np
import open_clip
import requests
import torch
import torch.nn.functional as F

# The -quickgelu config matches OpenAI's activation; plain "ViT-B-32" silently
# builds a slightly different network (embeddings ~0.95 cosine from the app's).
ARCH = "ViT-B-32-quickgelu"
PRETRAINED = "openai"
# The text half's last 2 of 12 blocks, its final norm and projection: about
# 6.6M of 63M weights. Enough to adapt to JHU photos, little enough not to
# forget what CLIP knows from a few dozen meals, and small to store.
TRAINABLE_BLOCKS = 2

DATA = Path("scripts/plate-scan-data/train")


def load_config(data: Path) -> dict:
    path = data / "config.json"
    if not path.exists():
        sys.exit(f"{path} is missing; run export-dataset.ts first (--config-only is enough for embedding).")
    return json.loads(path.read_text())


# ---------- the model ----------


def load_clip(device: str = "cpu"):
    """The base model (eval mode, nothing trainable) and its tokenizer. Only
    the text half is used: photo vectors come from the phone's own encoder
    (export-dataset.ts)."""
    model = open_clip.create_model(ARCH, pretrained=PRETRAINED, device=device)
    model.eval().requires_grad_(False)
    return model, open_clip.get_tokenizer(ARCH)


def trainable_names(model) -> list[str]:
    blocks = len(model.transformer.resblocks)
    prefixes = [f"transformer.resblocks.{i}." for i in range(blocks - TRAINABLE_BLOCKS, blocks)]
    prefixes += ["ln_final.", "text_projection"]
    return [name for name, _ in model.named_parameters() if name.startswith(tuple(prefixes))]


def trainable_copy(base):
    """A copy of the base model with only the trainable layers unfrozen."""
    model = copy.deepcopy(base)
    names = set(trainable_names(model))
    for name, param in model.named_parameters():
        param.requires_grad_(name in names)
    return model


def save_weights(model, base_model: str) -> bytes:
    """Just the trained layers, as fp16 (about 13 MB)."""
    names = set(trainable_names(model))
    state = {name: p.detach().cpu().half() for name, p in model.named_parameters() if name in names}
    buffer = io.BytesIO()
    torch.save({"arch": ARCH, "pretrained": PRETRAINED, "base_model": base_model, "blocks": TRAINABLE_BLOCKS, "state": state}, buffer)
    return buffer.getvalue()


def with_weights(base, data: bytes, base_model: str):
    """A copy of the base model with saved trained layers put back."""
    saved = torch.load(io.BytesIO(data), map_location="cpu", weights_only=True)
    if saved["base_model"] != base_model or saved["arch"] != ARCH:
        raise ValueError(f"weights were trained on {saved['base_model']} ({saved['arch']}), not {base_model}")
    model = copy.deepcopy(base)
    device = next(model.parameters()).device
    missing, unexpected = model.load_state_dict({k: v.float().to(device) for k, v in saved["state"].items()}, strict=False)
    if unexpected or len(saved["state"]) != len(trainable_names(model)):
        raise ValueError(f"weights don't fit the model (unexpected: {unexpected[:3]})")
    return model.eval().requires_grad_(False)


def encode_dishes(model, tokenizer, names: list[str], templates: list[str], batch: int = 256) -> torch.Tensor:
    """One unit vector per dish name: the average of its prompts' embeddings,
    re-normalized, like scripts/embed-dishes.ts. Keeps gradients if the model
    has trainable layers and grad is enabled."""
    device = next(model.parameters()).device
    texts = [t.replace("{name}", n) for n in names for t in templates]
    parts = [
        model.encode_text(tokenizer(texts[i : i + batch]).to(device), normalize=True) for i in range(0, len(texts), batch)
    ]
    vectors = torch.cat(parts).view(len(names), len(templates), -1).mean(dim=1)
    return F.normalize(vectors, dim=-1)


# ---------- dish_embeddings' storage format (features/plate-scan/codec.ts) ----------


def encode_int8(vector: np.ndarray) -> tuple[str, float]:
    scale = float(np.abs(vector).max()) / 127 or 1.0
    q = np.clip(np.round(vector / scale), -127, 127).astype(np.int8)
    return base64.b64encode(q.tobytes()).decode(), scale


# ---------- Supabase (REST, with the secret key) ----------


class Supabase:
    def __init__(self, url: str, key: str):
        self.url = url.rstrip("/")
        # Works for both new sb_secret_ keys and legacy service_role JWTs.
        self.headers = {"apikey": key, "Authorization": f"Bearer {key}"}

    @classmethod
    def from_env(cls, required: bool = True) -> "Supabase | None":
        url, key = os.environ.get("NEXT_PUBLIC_SUPABASE_URL"), os.environ.get("SUPABASE_SECRET_KEY")
        if url and key:
            return cls(url, key)
        if required:
            sys.exit("Set NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SECRET_KEY.")
        return None

    def select(self, table: str, params: dict) -> list[dict]:
        """Every matching row, 1000 at a time. Give an "order" that is unique, or pages can skip or repeat rows."""
        rows: list[dict] = []
        while True:
            res = requests.get(
                f"{self.url}/rest/v1/{table}",
                params={**params, "limit": 1000, "offset": len(rows)},
                headers=self.headers,
                timeout=60,
            )
            self._check(res, table)
            page = res.json()
            rows += page
            if len(page) < 1000:
                return rows

    def insert(self, table: str, rows: list[dict], on_conflict: str | None = None) -> None:
        headers = {**self.headers, "Prefer": "return=minimal"}
        params = {}
        if on_conflict:
            headers["Prefer"] += ",resolution=merge-duplicates"
            params["on_conflict"] = on_conflict
        for i in range(0, len(rows), 200):
            res = requests.post(f"{self.url}/rest/v1/{table}", params=params, json=rows[i : i + 200], headers=headers, timeout=60)
            self._check(res, table)

    def rpc(self, function: str, args: dict):
        res = requests.post(f"{self.url}/rest/v1/rpc/{function}", json=args, headers=self.headers, timeout=120)
        self._check(res, function)
        return res.json()

    def upload(self, bucket: str, path: str, data: bytes) -> None:
        res = requests.post(
            f"{self.url}/storage/v1/object/{bucket}/{path}",
            data=data,
            headers={**self.headers, "Content-Type": "application/octet-stream", "x-upsert": "true"},
            timeout=300,
        )
        self._check(res, bucket)

    def download(self, bucket: str, path: str) -> bytes:
        res = requests.get(f"{self.url}/storage/v1/object/{bucket}/{path}", headers=self.headers, timeout=300)
        self._check(res, bucket)
        return res.content

    @staticmethod
    def _check(res: requests.Response, what: str) -> None:
        if res.ok:
            return
        if "PGRST205" in res.text or "PGRST202" in res.text or "Bucket not found" in res.text:
            raise MissingSchema(f"{what} doesn't exist yet; push supabase/migrations/20261208120000_plate_scan_training.sql first.")
        raise RuntimeError(f"Supabase {res.status_code} for {what}: {res.text[:300]}")


class MissingSchema(RuntimeError):
    pass


def live_run(sb: Supabase, config: dict) -> dict | None:
    """The newest promoted training run for the app's current base model and prompts."""
    rows = sb.select(
        "plate_scan_models",
        {
            "select": "*",
            "base_model": f"eq.{config['model']}",
            "prompt_version": f"eq.{config['promptVersion']}",
            "promoted_at": "not.is.null",
            "order": "promoted_at.desc",
        },
    )
    return rows[0] if rows else None
