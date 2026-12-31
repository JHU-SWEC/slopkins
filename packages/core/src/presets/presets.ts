// Plate presets: a named set of dishes you eat often, saved from your plate
// and added back to a later plate in one tap. Private to their owner
// (plate_presets RLS). The website's Server Actions and the app share these.
import type { SupabaseClient } from "@supabase/supabase-js";
import { dishNameKey } from "../dining/dish-names";
import { getHall, type HallSlug } from "../halls";
import { one } from "../joined";
import type { MenuDish } from "../menu-types";

/** Same limits as the plate_presets table. */
export const MAX_PRESET_NAME = 40;
export const MAX_PRESET_DISHES = 20;
export const MAX_PRESETS = 50;
const MAX_DISH_NAME = 120;

/** One dish in a preset: the food id it was saved with, and its name. */
export type PresetItem = { foodId: number; name: string };

export type PlatePreset = {
  id: number;
  name: string;
  /** Where it was saved, or null if unknown. */
  hallSlug: HallSlug | null;
  items: PresetItem[];
};

type Caller = { supabase: SupabaseClient; userId: string };
export type PresetResult = { error?: string; id?: number };

/** The name as it would be saved, or an error to show. */
export function presetName(raw: unknown): { name: string } | { error: string } {
  const name = typeof raw === "string" ? raw.replace(/\s+/g, " ").trim() : "";
  if (!name) return { error: "Give your preset a name." };
  if (name.length > MAX_PRESET_NAME) return { error: `Names can be up to ${MAX_PRESET_NAME} characters.` };
  return { name };
}

/** A plate's dishes as preset items: each food id once, in plate order. Null if none can be saved. */
export function presetItems(dishes: readonly { id: number; name: string }[]): PresetItem[] | null {
  const seen = new Set<number>();
  const items: PresetItem[] = [];
  for (const dish of dishes) {
    if (!Number.isSafeInteger(dish.id) || seen.has(dish.id)) continue;
    const name = typeof dish.name === "string" ? dish.name.trim().slice(0, MAX_DISH_NAME) : "";
    if (!name) continue;
    seen.add(dish.id);
    items.push({ foodId: dish.id, name });
  }
  return items.length > 0 && items.length <= MAX_PRESET_DISHES ? items : null;
}

/** Reads a stored items column, skipping anything malformed. */
function parseItems(raw: unknown): PresetItem[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((item) => {
    const foodId = (item as { food_id?: unknown })?.food_id;
    const name = (item as { name?: unknown })?.name;
    return Number.isSafeInteger(foodId) && typeof name === "string" && name ? [{ foodId: foodId as number, name }] : [];
  });
}

/**
 * Which of a preset's dishes are on a menu: by the food id it was saved with,
 * else by name (Nutrislice gives a dish new ids over time; dishNameKey).
 * `found` keeps the preset's order; `missing` names the ones not there.
 */
export function matchPreset(items: readonly PresetItem[], menu: readonly MenuDish[]): { found: MenuDish[]; missing: string[] } {
  const byId = new Map<number, MenuDish>();
  const byName = new Map<string, MenuDish>();
  for (const dish of menu) {
    if (!byId.has(dish.id)) byId.set(dish.id, dish);
    const key = dishNameKey(dish.name);
    if (key && !byName.has(key)) byName.set(key, dish);
  }
  const found: MenuDish[] = [];
  const missing: string[] = [];
  const taken = new Set<number>();
  for (const item of items) {
    const dish = byId.get(item.foodId) ?? byName.get(dishNameKey(item.name));
    if (dish && !taken.has(dish.id)) {
      taken.add(dish.id);
      found.push(dish);
    } else if (!dish) {
      missing.push(item.name);
    }
  }
  return { found, missing };
}

/** Your presets, oldest first (the order you made them). */
export async function getMyPresets(supabase: SupabaseClient, userId: string): Promise<PlatePreset[]> {
  const { data, error } = await supabase
    .from("plate_presets")
    .select("id, name, items, hall:dining_halls(slug)")
    .eq("user_id", userId)
    .order("created_at")
    .order("id")
    .limit(MAX_PRESETS);
  if (error) {
    console.error("getMyPresets failed", error);
    return [];
  }
  return (data ?? []).flatMap((row) => {
    const items = parseItems(row.items);
    if (items.length === 0) return [];
    const slug = one<{ slug: string }>(row.hall)?.slug;
    return [{ id: row.id, name: row.name, hallSlug: slug ? (getHall(slug)?.slug ?? null) : null, items }];
  });
}

/** Saves a plate as a new preset. `hallSlug` is where it's being saved from. */
export async function createPreset(
  { supabase }: Caller,
  rawName: unknown,
  dishes: readonly { id: number; name: string }[],
  hallSlug: string | null,
): Promise<PresetResult> {
  const named = presetName(rawName);
  if ("error" in named) return named;
  if (!Array.isArray(dishes)) return { error: "Add a dish to your plate first." };
  const items = presetItems(dishes);
  if (!items) {
    return { error: dishes.length > MAX_PRESET_DISHES ? `A preset can have up to ${MAX_PRESET_DISHES} dishes.` : "Add a dish to your plate first." };
  }

  let diningHallId: number | null = null;
  if (hallSlug && getHall(hallSlug)) {
    const { data: hall } = await supabase.from("dining_halls").select("id").eq("slug", hallSlug).maybeSingle();
    diningHallId = hall?.id ?? null;
  }
  const { data, error } = await supabase
    .from("plate_presets")
    // No user_id: it defaults to the signed-in user, and users may only
    // insert name, dining_hall_id and items (column grants).
    .insert({
      name: named.name,
      dining_hall_id: diningHallId,
      items: items.map((item) => ({ food_id: item.foodId, name: item.name })),
    })
    .select("id")
    .single();
  if (error?.code === "54000") return { error: `You can save up to ${MAX_PRESETS} presets. Delete one to make room.` };
  if (error || !data) return { error: "Couldn't save your preset. Please try again." };
  return { id: data.id };
}

export async function renamePreset({ supabase, userId }: Caller, presetId: number, rawName: unknown): Promise<PresetResult> {
  if (!Number.isSafeInteger(presetId) || presetId <= 0) return { error: "Couldn't rename that." };
  const named = presetName(rawName);
  if ("error" in named) return named;
  const { data, error } = await supabase
    .from("plate_presets")
    .update({ name: named.name })
    .eq("user_id", userId)
    .eq("id", presetId)
    .select("id");
  if (error) return { error: "Couldn't rename that. Please try again." };
  if (!data?.length) return { error: "That preset is gone. Refresh to see your presets." };
  return { id: presetId };
}

export async function deletePreset({ supabase, userId }: Caller, presetId: number): Promise<PresetResult> {
  if (!Number.isSafeInteger(presetId) || presetId <= 0) return { error: "Couldn't delete that." };
  const { error } = await supabase.from("plate_presets").delete().eq("user_id", userId).eq("id", presetId);
  if (error) return { error: "Couldn't delete that. Please try again." };
  return {};
}
