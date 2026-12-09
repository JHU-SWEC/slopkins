// Ranks candidate groups against a photo's crop embeddings. Shared by the
// worker and the eval script, so offline results match phones.
import { dot, type Group } from "./candidates";
import { OVERVIEW_CROPS } from "./crops";
import { dishFamily } from "./names";

export type Chip = {
  kind: "dish" | "station";
  ids: number[];
  label: string;
  station?: string;
  /** Other independently selectable dishes in the same suggestion. */
  alternates: { ids: number[]; label: string }[];
  /** Set when same-family dishes were merged ("chicken"), for the dropdown's label. */
  family?: string;
};

/**
 * `mergeFamilies`: fold dishes of one family (see dishFamily) into a single
 * dropdown when their scores are close. Off for station items, which show as
 * plain buttons.
 */
export type ScoreOptions = { priorMain: number; top?: number; mergeFamilies?: boolean };
export const DEFAULT_PRIOR_MAIN = Math.log(1.5);
/**
 * How close counts as "the photo can't tell them apart": the runner-up is at
 * least a third as likely as the family's best dish.
 */
const FAMILY_MERGE_WITHIN = Math.log(3);
/** OpenAI CLIP's logit scale. */
export const LOGIT_SCALE = 100;

/**
 * Combine overview evidence with the strongest local evidence per dish.
 * Each group uses its best member's score and takes one suggestion slot.
 * Vectors must be L2-normalized.
 */
export function suggest(groups: Group[], crops: Float32Array[], { priorMain, top = 8, mergeFamilies = false }: ScoreOptions): Chip[] {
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

  const byScore = (a: Group[number], b: Group[number]) => score.get(b)! - score.get(a)!;
  const ranked = groups
    .map((group) => ({ members: [...group].sort(byScore), family: undefined as string | undefined }))
    .sort((a, b) => byScore(a.members[0], b.members[0]));

  // A close runner-up of the same family joins the leader's dropdown instead of
  // taking its own slot. Only the family's leading row takes others in.
  const kept: typeof ranked = [];
  const leaders = new Map<string, (typeof ranked)[number]>();
  for (const entry of ranked) {
    const best = entry.members[0];
    const family = mergeFamilies && best.kind === "dish" ? dishFamily(best.label) : null;
    const leader = family ? leaders.get(family) : undefined;
    if (family && leader && score.get(leader.members[0])! - score.get(best)! <= FAMILY_MERGE_WITHIN) {
      leader.members = [...leader.members, ...entry.members].sort(byScore);
      leader.family = family;
      continue;
    }
    if (family && !leader) leaders.set(family, entry);
    kept.push(entry);
  }

  return kept.slice(0, top).map(({ members, family }) => ({
    ...toChip(members[0], members.slice(1)),
    ...(family ? { family } : {}),
  }));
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
