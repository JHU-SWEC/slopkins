import { appendFile } from "node:fs/promises";
import { encodeEmbedding } from "@/features/plate-scan/codec";
import { MODEL } from "@/features/plate-scan/model";
import { dishPrompts, PROMPT_VERSION } from "@/features/plate-scan/prompts";
import { average, textEncoder } from "./clip";
import { snapshotClient } from "./snapshot-client";
import { dishVectorKey } from "./vector-key";

export async function embedSnapshots() {
  const client = snapshotClient();
  const start = Date.now();
  const reconciled = await client.rpc("reconcile_menu_snapshots");
  if (reconciled.error) throw new Error(reconciled.error.message);
  console.log(`${reconciled.data} food IDs blocked or pending verification before encoding.`);
  const targets: { food_id: number; name: string; vector_key: string }[] = [];
  const pageSize = 500;
  // Read all pages before updating anything. The RPC returns pending targets only.
  let after: number | undefined;
  for (;;) {
    const { data, error } = await client.rpc("menu_embedding_targets_page", {
      p_model: MODEL, p_prompt_version: PROMPT_VERSION,
      p_after: after, p_limit: pageSize,
    });
    if (error) throw new Error(error.message);
    targets.push(...data);
    if (data.length < pageSize) break;
    after = data[data.length - 1].food_id;
  }
  const valid = targets.filter((row) => row.vector_key === dishVectorKey(row.name));
  if (valid.length !== targets.length) console.warn("Some target keys no longer match this encoder configuration");
  const namesByKey = new Map(valid.map(({ vector_key, name }) => [vector_key, name]));
  const keys = [...namesByKey.keys()];
  const cached = new Set<string>();
  for (let i = 0; i < keys.length; i += 80) {
    const { data, error } = await client.from("dish_embedding_vectors").select("vector_key").in("vector_key", keys.slice(i, i + 80));
    if (error) throw new Error(error.message);
    for (const row of data) cached.add(row.vector_key);
  }

  const missing = keys.filter((key) => !cached.has(key));
  const lookupRows = new Map<string, typeof valid>();
  for (const target of valid) {
    const group = lookupRows.get(target.vector_key) ?? [];
    group.push(target);
    lookupRows.set(target.vector_key, group);
  }
  const encode = missing.length ? await textEncoder() : null;
  let written = 0;
  let encoderMs = 0;
  for (let i = 0; i < keys.length; i += 64) {
    const batch = keys.slice(i, i + 64);
    const newKeys = batch.filter((key) => !cached.has(key));
    const started = Date.now();
    const promptSets = newKeys.map((key) => dishPrompts(namesByKey.get(key)!));
    const result = newKeys.length ? await encode!(promptSets.flat()) : [];
    encoderMs += Date.now() - started;
    let first = 0;
    const vectors = newKeys.map((key, index) => {
      const end = first + promptSets[index].length;
      const vector = encodeEmbedding(average(result.slice(first, end)));
      first = end;
      return { vector_key: key, ...vector };
    });
    const lookups = batch.flatMap((key) => lookupRows.get(key) ?? []).map((row) => ({
      ...row, model: MODEL, prompt_version: PROMPT_VERSION,
    }));
    const { data, error } = await client.rpc("write_menu_embeddings", { p_vectors: vectors, p_lookups: lookups });
    if (error) throw new Error(error.message);
    written += data;
  }
  const stats = `Encoded ${missing.length} prompt sets; reused ${cached.size}; updated ${written} lookups (${encoderMs} ms inference, ${Date.now() - start} ms total).`;
  console.log(stats);
  if (process.env.GITHUB_STEP_SUMMARY) await appendFile(process.env.GITHUB_STEP_SUMMARY, stats + "\n");
}
