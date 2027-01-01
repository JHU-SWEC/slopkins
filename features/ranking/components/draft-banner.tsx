"use client";

import Link from "next/link";
import { useMemo, useSyncExternalStore } from "react";
import { mealTitle, plateName } from "@slopkins/core/ranking/format";
import { CloseIcon } from "@/lib/icons";
import { clearDraft, draftAsMeal, parseDraft, readDraftRaw, subscribeToDraft } from "../draft";

/** The way back to a plate you picked but haven't finished ranking. Nothing without one. */
export function DraftBanner({ className = "" }: { className?: string }) {
  const raw = useSyncExternalStore(subscribeToDraft, readDraftRaw, () => null);
  const draft = useMemo(() => parseDraft(raw), [raw]);
  if (!draft) return null;
  return (
    <section aria-label="Unfinished plate" className={`flex items-center gap-2 border-y border-gray-200 ${className}`}>
      <Link href="/rank" className="min-w-0 flex-1 py-3.5 transition hover:opacity-70">
        <span className="block font-serif text-[1.09rem] leading-tight">Finish ranking your plate</span>
        <span className="mt-0.5 block truncate text-[13px] text-gray-500">
          {draft.customTitle?.trim() || plateName(draft.dishNames)} · {mealTitle(draftAsMeal(draft))}
        </span>
      </Link>
      <button
        type="button"
        onClick={clearDraft}
        aria-label="Discard this plate"
        title="Discard this plate"
        className="-mr-2 grid size-11 shrink-0 place-items-center rounded-full text-gray-400 transition hover:bg-gray-100 hover:text-foreground"
      >
        <CloseIcon />
      </button>
    </section>
  );
}
