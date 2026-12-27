"use client";

import { useTransition } from "react";
import { removeSavedPlate } from "@/features/feed/actions";
import { CloseIcon } from "@/lib/icons";
import type { ActionResult } from "../actions";
import { removeWantToTryAction } from "../actions";

type Removed = (total?: number) => void;

/** A quiet × at the end of a Want to Try row; dims while removing. */
function RemoveButton({ label, remove, onRemoved }: {
  label: string;
  remove: () => Promise<ActionResult & { total?: number }>;
  onRemoved: Removed;
}) {
  const [pending, startTransition] = useTransition();
  return (
    <button
      type="button"
      disabled={pending}
      onClick={() => startTransition(async () => {
        const result = await remove();
        if (!result.error) onRemoved(result.total);
      })}
      aria-label={label}
      title="Remove"
      className="grid size-8 shrink-0 place-items-center rounded-full text-gray-400 transition hover:bg-gray-100 hover:text-gray-700 disabled:opacity-40"
    >
      <CloseIcon strokeWidth={2.6} />
    </button>
  );
}

/** On a dish saved from a menu. */
export function RemoveWantToTry({ dishId, name, onRemoved }: { dishId: number; name: string; onRemoved: Removed }) {
  return <RemoveButton label={`Remove ${name} from want to try`} remove={() => removeWantToTryAction(dishId)} onRemoved={onRemoved} />;
}

/** On a plate saved from someone's post. */
export function RemoveSavedPlate({ plateId, onRemoved }: { plateId: number; onRemoved: Removed }) {
  return <RemoveButton label="Remove this plate from want to try" remove={() => removeSavedPlate(plateId)} onRemoved={onRemoved} />;
}
