"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { useModal } from "@/lib/dialog";
import { CloseIcon } from "@/lib/icons";
import { plateSentence } from "@slopkins/core/dining/sections";
import { getHall } from "@slopkins/core/halls";
import type { MenuDish } from "@slopkins/core/menu-types";
import { MAX_PRESET_NAME, MAX_PRESETS, matchPreset, type PlatePreset } from "@slopkins/core/presets/presets";
import { createPresetAction } from "./actions";

/**
 * Your presets, from the plate bar while logging: tap one to add its dishes
 * that are on this menu to your plate. With dishes on your plate, it also
 * saves them as a new preset. A sheet from the bottom on phones.
 */
export function PresetsSheet({
  open,
  presets,
  menu,
  picks,
  hallSlug,
  onAdd,
  onClose,
}: {
  open: boolean;
  presets: PlatePreset[];
  /** This tab's dishes, to match presets against. */
  menu: MenuDish[];
  /** What's on your plate now (saved by "Save this plate"). */
  picks: MenuDish[];
  hallSlug: string;
  onAdd: (preset: PlatePreset, found: MenuDish[], missing: string[]) => void;
  onClose: () => void;
}) {
  const ref = useModal(open);
  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onClick={(event) => event.target === ref.current && onClose()}
      aria-labelledby="presets-title"
      className="mx-auto mb-0 mt-auto max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-t-[26px] bg-background p-0 text-foreground backdrop:bg-black/30 md:m-auto md:rounded-[26px]"
    >
      {open && <Presets presets={presets} menu={menu} picks={picks} hallSlug={hallSlug} onAdd={onAdd} onClose={onClose} />}
    </dialog>
  );
}

/** Mounted fresh each time the sheet opens. */
function Presets({ presets, menu, picks, hallSlug, onAdd, onClose }: Omit<Parameters<typeof PresetsSheet>[0], "open">) {
  return (
    <div className="p-6 pb-8">
      <div className="flex items-start gap-4">
        <div className="min-w-0 flex-1">
          <h2 id="presets-title" className="font-serif text-[1.5rem] leading-[1.05]">Presets</h2>
          <p className="mt-1.5 text-sm text-gray-500">Plates you eat often, added in one tap.</p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close"
          className="-mr-2 -mt-1 grid size-10 place-items-center text-gray-400 hover:text-foreground"
        >
          <CloseIcon />
        </button>
      </div>

      {presets.length === 0 ? (
        <p className="mt-5 text-[15px] text-gray-600">
          No presets yet. Put a plate you eat often together from the menu, then save it here.
        </p>
      ) : (
        <ul className="mt-4 divide-y divide-gray-200 border-y border-gray-200">
          {presets.map((preset) => {
            const { found, missing } = matchPreset(preset.items, menu);
            const total = preset.items.length;
            const status = found.length === 0 ? "Not on this menu" : missing.length === 0 ? (total === 1 ? "On this menu" : `All ${total} here`) : `${found.length} of ${total} here`;
            const hall = preset.hallSlug && preset.hallSlug !== hallSlug ? getHall(preset.hallSlug)?.name : null;
            return (
              <li key={preset.id}>
                <button
                  type="button"
                  disabled={found.length === 0}
                  onClick={() => onAdd(preset, found, missing)}
                  className="flex w-full items-center gap-3 py-3 text-left transition enabled:hover:bg-gray-50 disabled:opacity-45"
                >
                  <span className="min-w-0 flex-1">
                    <span className="block font-serif text-[1.09rem] leading-tight">{preset.name}</span>
                    <span className="mt-0.5 block text-[13px] text-gray-500 text-pretty">
                      {plateSentence(preset.items.map((item) => item.name))}
                    </span>
                  </span>
                  <span className="shrink-0 text-right text-[13px]">
                    <span className={found.length > 0 ? "font-medium text-slopkins-blue" : "text-gray-500"}>
                      {found.length > 0 ? "Add" : ""}
                    </span>
                    <span className="block text-gray-500">{status}</span>
                    {hall && <span className="block text-gray-400">{hall}</span>}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}

      {picks.length > 0 && <SavePlate key={picks.map((d) => d.id).join(",")} picks={picks} hallSlug={hallSlug} full={presets.length >= MAX_PRESETS} />}

      {presets.length > 0 && (
        <Link href="/profile#presets" className="mt-5 inline-block text-sm text-gray-500 underline decoration-gray-300 underline-offset-4 hover:text-foreground">
          Rename or delete presets on your profile
        </Link>
      )}
    </div>
  );
}

/** "Save this plate as a preset": a name, then Save. */
function SavePlate({ picks, hallSlug, full }: { picks: MenuDish[]; hallSlug: string; full: boolean }) {
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  const [saving, startSaving] = useTransition();

  if (saved) {
    return (
      <p role="status" className="mt-5 text-[15px]">
        Saved <span className="font-medium">{saved}</span>. It&apos;s in your presets now.
      </p>
    );
  }
  return (
    <form
      className="mt-5"
      onSubmit={(event) => {
        event.preventDefault();
        if (saving) return;
        setError(null);
        startSaving(async () => {
          const result = await createPresetAction(name, picks.map((dish) => ({ id: dish.id, name: dish.name })), hallSlug).catch(() => ({
            error: "Couldn't reach Slopkins. Check your connection and try again.",
          }));
          if (result.error) setError(result.error);
          else setSaved(name.replace(/\s+/g, " ").trim());
        });
      }}
    >
      <label htmlFor="preset-name" className="text-[15px]">
        Save this plate as a preset
        <span className="mt-0.5 block text-[13px] text-gray-500">{plateSentence(picks.map((dish) => dish.name))}</span>
      </label>
      <div className="mt-2 flex gap-2">
        <input
          id="preset-name"
          value={name}
          onChange={(event) => setName(event.target.value)}
          maxLength={MAX_PRESET_NAME}
          placeholder="Name it, like “Usual lunch”"
          disabled={full}
          className="min-w-0 flex-1 rounded-full border border-gray-300 bg-background px-4 py-2.5 text-[15px] placeholder:text-gray-400 focus:border-foreground focus:outline-none disabled:opacity-50"
        />
        <button
          type="submit"
          disabled={saving || full || !name.trim()}
          className="h-[44px] shrink-0 rounded-full bg-foreground px-5 text-[15px] text-background transition hover:opacity-85 disabled:cursor-not-allowed disabled:opacity-30"
        >
          {saving ? "Saving…" : "Save"}
        </button>
      </div>
      {full && <p className="mt-2 text-[13px] text-gray-500">You have {MAX_PRESETS} presets. Delete one on your profile to save another.</p>}
      {error && <p role="alert" className="mt-2 text-[13px] text-disliked">{error}</p>}
    </form>
  );
}
