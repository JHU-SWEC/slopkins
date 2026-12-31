// Your plate presets: named sets of dishes you eat often, added to a plate in
// one tap. Private to you (plate_presets RLS); the rules are shared with the
// website in packages/core/src/presets/presets.ts.
import { createPreset, deletePreset, getMyPresets, renamePreset, type PlatePreset } from "@slopkins/core/presets/presets";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useViewerId } from "./session";
import { supabase } from "./supabase";

const presetsKey = (viewer: string | null) => ["presets", viewer];

/** Your presets, oldest first. Nothing while signed out. */
export function usePresets() {
  const viewer = useViewerId();
  return useQuery({
    queryKey: presetsKey(viewer),
    queryFn: () => getMyPresets(supabase, viewer!),
    enabled: viewer !== null,
  });
}

type Change =
  | { kind: "create"; name: string; dishes: { id: number; name: string }[]; hallSlug: string }
  | { kind: "rename"; preset: PlatePreset; name: string }
  | { kind: "delete"; preset: PlatePreset };

/** Saves, renames or deletes a preset. Resolves to an error message, or null when it worked. */
export function useChangePreset() {
  const viewer = useViewerId();
  const queries = useQueryClient();
  return useMutation({
    mutationFn: async (change: Change): Promise<string | null> => {
      if (!viewer) return "Log in to save presets.";
      const caller = { supabase, userId: viewer };
      const result = change.kind === "create" ? await createPreset(caller, change.name, change.dishes, change.hallSlug)
        : change.kind === "rename" ? await renamePreset(caller, change.preset.id, change.name)
        : await deletePreset(caller, change.preset.id);
      return result.error ?? null;
    },
    onSettled: () => queries.invalidateQueries({ queryKey: presetsKey(viewer) }),
  });
}
