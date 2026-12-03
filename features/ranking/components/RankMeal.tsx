"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { startTransition, useMemo, useRef, useState, useSyncExternalStore, useTransition } from "react";
import { logAndRankMealAction, rankPlateAction, rerankPlateAction, type ActionResult } from "../actions";
import { clearDraft, draftAsMeal, parseDraft, readDraftRaw } from "../draft";
import { mealTitle } from "../format";
import type { MealWithDishes, RankedPlate } from "../types";
import { Confetti } from "./Confetti";
import { useMealPhoto, type MealPhoto } from "./meal-photo-picker";
import { MyPlateName, RankPlate, type RankResult } from "./RankPlate";
import { RARITIES, rarityOf } from "../rarity";
import { formatScore } from "../score";
import { button } from "@/lib/ui";
import { SENTIMENT_STYLES } from "./styles";

/**
 * Ranking for one logged meal: the plate as a whole, then a summary.
 * `meal` and `list` come from the server; each action re-renders the page with fresh data.
 */
export default function RankMeal({ meal, list }: { meal: MealWithDishes; list: RankedPlate[] }) {
  const [saving, startSaving] = useTransition();
  const [error, setError] = useState<string | null>(null);
  // Ranked on this visit (not an old link to a ranked plate), so it's worth celebrating.
  const [justRanked, setJustRanked] = useState(false);

  function run(action: () => Promise<ActionResult>, onDone?: () => void) {
    setError(null);
    startSaving(async () => {
      const result = await action();
      if (result.error) setError(result.error);
      else onDone?.();
    });
  }

  // The plate waits in the queue while any of its dishes is pending.
  const waiting = meal.dishes.some((row) => row.rank_status === "pending");
  const errorLine = error && (
    <p role="alert" className="mt-4 text-center text-sm text-disliked">
      {error}
    </p>
  );

  if (!waiting) {
    return (
      <>
        <Summary
          meal={meal}
          list={list}
          celebrate={justRanked}
          onRank={() => run(() => rerankPlateAction(meal.id))}
        />
        {errorLine}
      </>
    );
  }

  return (
    // Ignore taps while a save is on its way, so a plate isn't saved twice.
    <div aria-busy={saving} className={saving ? "pointer-events-none" : undefined}>
      <RankPlate
        key={meal.id}
        meal={meal}
        list={list}
        onRank={(result) =>
          run(
            () => rankPlateAction({ ...result, mealId: meal.id }),
            () => setJustRanked(true),
          )
        }
        failed={error !== null}
      />
      {errorLine}
    </div>
  );
}

/**
 * Ranking for a meal picked on the menu but not saved yet (see draft.ts). The
 * first step also takes an optional photo and caption. The meal and its
 * ranking are saved together on the last answer, so it's never posted
 * unranked; leaving before then saves nothing.
 */
export function RankDraft({ list }: { list: RankedPlate[] }) {
  // sessionStorage only exists in the browser; the server renders "loading".
  const raw = useSyncExternalStore(noSubscribe, readDraftRaw, () => undefined);
  const draft = useMemo(() => (raw === undefined ? undefined : parseDraft(raw)), [raw]);
  const router = useRouter();

  const [saving, startSaving] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<{ meal: MealWithDishes; list: RankedPlate[] } | null>(null);
  // A photo picked here (the menu's scanner may have added one already).
  const photo = useMealPhoto();
  const [caption, setCaption] = useState("");
  const [writing, setWriting] = useState(false);

  if (saved) {
    return <Summary meal={saved.meal} list={saved.list} celebrate onRank={() => {}} />;
  }
  if (draft === undefined) {
    return <div className="mt-16 h-40 animate-pulse rounded-3xl bg-gray-100" />;
  }
  if (draft === null) {
    return (
      <div className="mt-16">
        <p className="font-serif text-[1.76rem] leading-tight text-gray-500">There&apos;s no plate to rank.</p>
        <p className="mt-2 text-gray-500">Tap what you had on today&apos;s menu first.</p>
        <Link href="/dining" className={`mt-8 ${button("primary")}`}>
          Go to the menu
        </Link>
      </div>
    );
  }

  const photoPath = photo.preview ? photo.path : draft.photoPath;
  const meal = { ...draftAsMeal(draft), photo_path: photoPath };

  function save(result: RankResult) {
    if (!draft) return;
    setError(null);
    startSaving(async () => {
      const response = await logAndRankMealAction({
        hallSlug: draft.hallSlug,
        menuTypeSlug: draft.menuTypeSlug,
        foodIds: draft.foodIds,
        dishSources: draft.dishSources,
        serviceDate: draft.serviceDate,
        photoPath,
        scan: draft.scan,
        caption,
        sentiment: result.sentiment,
        position: result.position,
      });
      if (response.error || !response.mealId || !response.list) {
        setError(response.error ?? "Couldn't save your meal. Please try again.");
        return;
      }
      clearDraft();
      // Updates after an await need their own transition, so the plate glides to the summary.
      const done = { meal: { ...draftAsMeal(draft, response.mealId), photo_path: photoPath }, list: response.list };
      startTransition(() => setSaved(done));
    });
  }

  const link = "py-2 text-[15px] text-foreground underline decoration-gray-300 underline-offset-4 transition hover:decoration-foreground";
  const extras = (
    <div className="mt-3">
      <div className="flex flex-wrap gap-x-5">
        <PhotoButton photo={photo} hasPhoto={Boolean(photo.preview || draft.photoPath)} className={link} />
        {!writing && (
          <button type="button" onClick={() => setWriting(true)} className={link}>
            {caption ? "Edit caption" : "Say something"}
          </button>
        )}
      </div>
      {photo.error && <p className="mt-1 text-sm text-disliked">{photo.error}</p>}
      {writing && (
        <textarea
          value={caption}
          onChange={(event) => setCaption(event.target.value)}
          onBlur={() => setWriting(false)}
          maxLength={500}
          rows={2}
          autoFocus
          placeholder="What made it good (or not)?"
          aria-label="Caption"
          className="mt-3 w-full resize-none border-b border-gray-300 bg-transparent py-2 text-[17px] placeholder:text-gray-400 focus:border-foreground focus:outline-none"
        />
      )}
      {!writing && caption && <p className="mt-1 text-[15px] italic text-gray-600">&ldquo;{caption}&rdquo;</p>}
    </div>
  );

  return (
    // Ignore taps while a save is on its way, so a meal isn't saved twice.
    <div aria-busy={saving} className={saving ? "pointer-events-none" : undefined}>
      <RankPlate
        meal={meal}
        list={list}
        onRank={save}
        failed={error !== null}
        extras={extras}
        photoPreview={photo.preview}
        holdVerdict={photo.uploading}
        onBack={() => router.back()}
      />
      {error && (
        <p role="alert" className="mt-4 text-center text-sm text-disliked">
          {error}
        </p>
      )}
    </div>
  );
}

/** "Add a photo" (camera or library on phones), or change and remove it. */
function PhotoButton({ photo, hasPhoto, className }: { photo: MealPhoto; hasPhoto: boolean; className: string }) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <input
        ref={input}
        type="file"
        accept="image/*"
        className="sr-only"
        tabIndex={-1}
        aria-hidden
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (file) photo.pick(file);
        }}
      />
      <button type="button" onClick={() => input.current?.click()} disabled={photo.uploading} className={className}>
        {photo.uploading ? "Uploading photo…" : hasPhoto ? "Change photo" : "Add a photo"}
      </button>
      {photo.preview && !photo.uploading && (
        <button type="button" onClick={photo.remove} className={className}>
          Remove photo
        </button>
      )}
    </>
  );
}

// The draft only changes from this tab's own code, never under us.
function noSubscribe() {
  return () => {};
}

/**
 * A headline for a big moment, or null for an ordinary plate. Top spots only
 * count for liked plates (a "#1" of all disliked plates isn't a win).
 */
function milestone(ranking: RankedPlate, total: number): string | null {
  if (total === 1) return "Your first ranked plate";
  if (ranking.sentiment !== "liked") return null;
  if (ranking.rank === 1) return "Your new #1";
  if (ranking.rank <= 3) return "Top 3";
  return null;
}

function Summary({
  meal,
  list,
  celebrate,
  onRank,
}: {
  meal: MealWithDishes;
  list: RankedPlate[];
  /** Ranked just now, so a big moment gets confetti. */
  celebrate: boolean;
  onRank: () => void;
}) {
  const ranking = list.find((item) => item.meal_id === meal.id);
  const headline = ranking && celebrate ? milestone(ranking, list.length) : null;
  const names = meal.dishes.map((row) => row.dish.name);

  return (
    <div className="flex min-h-[calc(100dvh-10rem)] flex-col md:min-h-[34rem]">
      {headline && <Confetti />}
      <div className="flex flex-1 flex-col items-center justify-center px-4 text-center">
        {ranking ? (
          <>
            <p className="text-sm text-gray-500">{headline ?? mealTitle(meal)}</p>
            {/* The reveal: the score, big, in its verdict's color. */}
            <p
              className={`mt-2 font-serif text-[6.6rem] leading-none tabular-nums transition duration-500 ease-out starting:scale-90 starting:opacity-0 motion-reduce:transition-none ${SENTIMENT_STYLES[ranking.sentiment].number}`}
            >
              <span className="rarity:hidden">{formatScore(ranking.score)}</span>
              <span className="hidden text-[4rem] rarity:inline">{RARITIES[rarityOf(ranking.score)].name}</span>
            </p>
            <p className="mt-5 text-[17px]">
              #{ranking.rank} of {list.length} on your list
            </p>
            <MyPlateName names={names} className="mt-6 max-w-md text-[1.19rem] leading-[1.2] text-gray-500" />
          </>
        ) : (
          <>
            <p className="text-sm text-gray-500">{mealTitle(meal)}</p>
            <MyPlateName names={names} className="mt-3 max-w-md text-[1.76rem] leading-[1.1]" />
            <p className="mt-4 text-gray-500">Logged, not ranked yet.</p>
            <button type="button" onClick={onRank} className={`mt-6 ${button("primary")}`}>
              Rank it
            </button>
          </>
        )}
      </div>

      <div className="mx-auto flex w-full max-w-sm flex-col items-center gap-1.5 pb-2">
        <Link href="/feed" className={button("primary", { full: true })}>
          Done
        </Link>
        <Link href="/profile#rankings" className="px-3 py-3 text-[15px] text-gray-500 transition hover:text-foreground">
          See your list
        </Link>
      </div>
    </div>
  );
}
