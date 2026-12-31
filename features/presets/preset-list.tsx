"use client";

import { useState, useTransition } from "react";
import { Dialog } from "@/lib/dialog";
import { MoreMenu } from "@/lib/more-menu";
import { plateSentence } from "@slopkins/core/dining/sections";
import { getHall } from "@slopkins/core/halls";
import { MAX_PRESET_NAME, type PlatePreset } from "@slopkins/core/presets/presets";
import { deletePresetAction, renamePresetAction } from "./actions";

/** Your presets on your profile, each with a ⋯ menu to rename or delete it. */
export function PresetList({ presets }: { presets: PlatePreset[] }) {
  const [renaming, setRenaming] = useState<PlatePreset | null>(null);
  return (
    <>
      <ul className="divide-y divide-gray-200 border-t border-gray-200">
        {presets.map((preset) => (
          <li key={preset.id} className="flex items-center gap-3 py-3">
            <div className="min-w-0 flex-1">
              <p className="font-serif text-[1.09rem] leading-tight">{preset.name}</p>
              <p className="mt-0.5 text-[13px] text-gray-500 text-pretty">
                {plateSentence(preset.items.map((item) => item.name))}
                {preset.hallSlug && ` · ${getHall(preset.hallSlug)?.name ?? ""}`}
              </p>
            </div>
            <MoreMenu
              label={`Options for ${preset.name}`}
              menuClassName="right-0 w-56"
              actions={[
                { label: "Rename", onSelect: () => setRenaming(preset) },
                {
                  label: "Delete preset",
                  danger: true,
                  confirm: { title: `Delete ${preset.name}?`, text: "Your posts and rankings stay. Only the preset goes.", button: "Delete preset" },
                  run: () => deletePresetAction(preset.id),
                  working: "Deleting…",
                },
              ]}
            />
          </li>
        ))}
      </ul>
      {renaming && <RenameDialog key={renaming.id} preset={renaming} onClose={() => setRenaming(null)} />}
    </>
  );
}

function RenameDialog({ preset, onClose }: { preset: PlatePreset; onClose: () => void }) {
  const [name, setName] = useState(preset.name);
  const [error, setError] = useState<string | null>(null);
  const [saving, startSaving] = useTransition();
  return (
    <Dialog title="Rename preset" onClose={() => !saving && onClose()}>
      <form
        className="p-5"
        onSubmit={(event) => {
          event.preventDefault();
          if (saving) return;
          setError(null);
          startSaving(async () => {
            const result = await renamePresetAction(preset.id, name).catch(() => ({
              error: "Couldn't reach Slopkins. Check your connection and try again.",
            }));
            if (result.error) setError(result.error);
            else onClose();
          });
        }}
      >
        <input
          aria-label="Preset name"
          value={name}
          onChange={(event) => setName(event.target.value)}
          maxLength={MAX_PRESET_NAME}
          autoFocus
          className="w-full rounded-full border border-gray-300 bg-background px-4 py-2.5 text-[15px] focus:border-foreground focus:outline-none"
        />
        {error && <p role="alert" className="mt-2 text-[13px] text-disliked">{error}</p>}
        <button
          type="submit"
          disabled={saving || !name.trim()}
          className="mt-4 h-11 w-full rounded-full bg-foreground text-[15px] text-background transition hover:opacity-85 disabled:cursor-not-allowed disabled:opacity-30"
        >
          {saving ? "Saving…" : "Save"}
        </button>
      </form>
    </Dialog>
  );
}
