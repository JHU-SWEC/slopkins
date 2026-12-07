// Ranks candidate groups against a photo's crop embeddings. Shared by the
// worker and the eval script, so offline results match phones.
import { dot, type Group } from "./candidates";
import { OVERVIEW_CROPS } from "./crops";

export type Chip = {
  kind: "dish" | "station";
  ids: number[];
  label: string;
  station?: string;
  /** Other independently selectable dishes in the same suggestion. */
  alternates: { ids: number[]; label: string }[];
};

export type ScoreOptions = { priorMain: number; top?: number };
export const DEFAULT_PRIOR_MAIN = Math.log(1.5);
/** OpenAI CLIP's logit scale. */
const LOGIT_SCALE = 100;

/**
 * Combine overview evidence with the strongest local evidence per dish.
 * Each group uses its best member's score and takes one suggestion slot.
 * Vectors must be L2-normalized.
 */
export function suggest(groups: Group[], crops: Float32Array[], { priorMain, top = 8 }: ScoreOptions): Chip[] {
  const members = groups.flat();
  if (members.length === 0 || crops.length === 0) return [];
  const overview = new Float64Array(members.length);
  const local = new Float64Array(members.length);
  const overviewCount = Math.min(crops.length, OVERVIEW_CROPS);
  for (const [index, crop] of crops.entries()) {
    const logits = members.map((member) => {
      let similarity = dot(crop, member.vector);
      // An item can support its station on this crop without taking a chip slot
      // or giving the station extra entries in the softmax.
      if (member.kind === "station" && member.itemVectors) {
        for (const vector of member.itemVectors) similarity = Math.max(similarity, dot(crop, vector));
      }
      return LOGIT_SCALE * similarity;
    });
    const max = Math.max(...logits);
    const exps = logits.map((l) => Math.exp(l - max));
    const total = exps.reduce((a, b) => a + b, 0);
    exps.forEach((e, i) => {
      const probability = e / total;
      if (index < overviewCount) overview[i] += probability / overviewCount;
      else local[i] = Math.max(local[i], probability);
    });
  }
  const score = new Map(members.map((m, i) => {
    const evidence = Math.max(overview[i], local[i] * 0.5);
    return [m, Math.log(evidence) + (m.isMain ? priorMain : 0)];
  }));

  return groups
    .map((group) => {
      const ranked = [...group].sort((a, b) => score.get(b)! - score.get(a)!);
      return { best: ranked[0], rest: ranked.slice(1), score: score.get(ranked[0])! };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, top)
    .map(({ best, rest }) => toChip(best, rest));
}

export function toChip(best: Group[number], rest: Group): Chip {
  return {
    kind: best.kind,
    ids: best.ids,
    label: best.label,
    ...(best.kind === "station" ? { station: best.station } : {}),
    alternates: rest.map(({ ids, label }) => ({ ids, label })),
  };
}
