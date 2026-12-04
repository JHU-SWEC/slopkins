// Ranks candidate groups against a photo's crop embeddings. Shared by the
// worker and the eval script, so offline results match phones.
import { dot, type Group } from "./candidates";

export type Chip = {
  kind: "dish" | "station";
  ids: number[];
  label: string;
  station?: string;
  /** Lookalikes shown as a subtitle; never toggled or counted. */
  alternates: string[];
};

export type ScoreOptions = { priorMain: number; top?: number };
export const DEFAULT_PRIOR_MAIN = Math.log(1.5);
/** OpenAI CLIP's logit scale. */
export const LOGIT_SCALE = 100;

/**
 * Softmax over every member for each crop, averaged across crops, plus a
 * small boost for mains. Each group shows as its best-scoring member.
 * Vectors must be L2-normalized.
 */
export function suggest(groups: Group[], crops: Float32Array[], { priorMain, top = 8 }: ScoreOptions): Chip[] {
  const members = groups.flat();
  if (members.length === 0 || crops.length === 0) return [];
  const mean = new Float64Array(members.length);
  for (const crop of crops) {
    const logits = members.map((m) => LOGIT_SCALE * dot(crop, m.vector));
    const max = Math.max(...logits);
    const exps = logits.map((l) => Math.exp(l - max));
    const total = exps.reduce((a, b) => a + b, 0);
    exps.forEach((e, i) => (mean[i] += e / total / crops.length));
  }
  const score = new Map(members.map((m, i) => [m, Math.log(mean[i]) + (m.isMain ? priorMain : 0)]));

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
    alternates: rest.map((m) => m.label),
  };
}
