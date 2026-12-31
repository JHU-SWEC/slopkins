"use server";

// Plate presets: save your plate under a name, rename or delete it. The
// writes are shared with the iPhone app (packages/core/src/presets/presets.ts);
// these check who's signed in and refresh the page.
import { refresh } from "next/cache";
import * as presets from "@slopkins/core/presets/presets";
import { createClient, getSignedInUser } from "@/lib/supabase/server";

async function asUser(write: (caller: { supabase: Awaited<ReturnType<typeof createClient>>; userId: string }) => Promise<presets.PresetResult>) {
  const supabase = await createClient();
  const { data: { user } } = await getSignedInUser(supabase);
  if (!user) return { error: "Log in to save presets." };
  const result = await write({ supabase, userId: user.id });
  if (!result.error) refresh();
  return result;
}

/** Saves these dishes (your plate) as a new preset. */
export async function createPresetAction(
  name: string,
  dishes: { id: number; name: string }[],
  hallSlug: string | null,
): Promise<presets.PresetResult> {
  return asUser((caller) => presets.createPreset(caller, name, dishes, hallSlug));
}

export async function renamePresetAction(presetId: number, name: string): Promise<presets.PresetResult> {
  return asUser((caller) => presets.renamePreset(caller, presetId, name));
}

export async function deletePresetAction(presetId: number): Promise<presets.PresetResult> {
  return asUser((caller) => presets.deletePreset(caller, presetId));
}
