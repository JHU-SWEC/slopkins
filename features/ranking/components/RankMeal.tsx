"use client";

import Link from "next/link";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { startTransition, useMemo, useRef, useState, useSyncExternalStore, useTransition } from "react";
import { logAndRankMealAction, rankPlateAction, rerankPlateAction, type ActionResult } from "../actions";
import { clearDraft, draftAsMeal, parseDraft, readDraftRaw, type MealDraft } from "../draft";
import { mealTitle } from "../format";
import type { MealWithDishes, RankedPlate } from "../types";
import { Confetti } from "./Confetti";
import { useMealPhoto, type MealPhoto } from "./meal-photo-picker";
import { MyPlateName, RankPlate, type RankResult } from "./RankPlate";
import { RARITIES, rarityOf } from "../rarity";
import { formatScore } from "../score";
import { button } from "@/lib/ui";
import type { TaggedPerson } from "@/features/feed/queries";
import { TagFriends } from "@/features/feed/tag-friends";
import { SENTIMENT_STYLES } from "./styles";
import { plateTitle } from "@/features/feed/plate-title";
import { mealPhotoSrc } from "../photo";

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
  // /rank stays mounted, hidden, between visits (cacheComponents), so a new
  // plate would open on the last one's summary, verdict or photo. Key the
  // steps by the draft so each plate starts fresh. Saving clears the draft but
  // keeps the key, so the summary stays up.
  const [plateKey, setPlateKey] = useState(draft?.createdAt);
  if (draft && draft.createdAt !== plateKey) setPlateKey(draft.createdAt);
  return <DraftSteps key={plateKey ?? "none"} draft={draft} list={list} />;
}

function DraftSteps({ draft, list }: { draft: MealDraft | null | undefined; list: RankedPlate[] }) {
  const router = useRouter();

  const [saving, startSaving] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<{ meal: MealWithDishes; list: RankedPlate[] } | null>(null);
  // A photo picked here (the menu's scanner may have added one already).
  const photo = useMealPhoto();
  const [caption, setCaption] = useState("");
  const [customTitle, setCustomTitle] = useState("");
  const [tagged, setTagged] = useState<TaggedPerson[]>([]);
  const [draftPhotoRemoved, setDraftPhotoRemoved] = useState(false);

  if (saved) {
    return <Summary meal={saved.meal} list={saved.list} celebrate onRank={() => {}} />;
  }
  if (draft === undefined) {
    return <div className="mt-16 h-40 animate-pulse rounded-3xl bg-gray-100" />;
  }
  if (draft === null) {
    return (
      <div className="mt-16">
        <p className="font-serif text-[1.5rem] leading-tight text-gray-500">There&apos;s no plate to rank.</p>
        <p className="mt-2 text-gray-500">Tap what you had on today&apos;s menu first.</p>
        <Link href="/dining" className={`mt-8 ${button("primary")}`}>
          Go to the menu
        </Link>
      </div>
    );
  }

  const photoPath = photo.preview ? photo.path : draftPhotoRemoved ? null : draft.photoPath;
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
        customTitle,
        tagged: tagged.map((person) => person.id),
        sentiment: result.sentiment,
        position: result.position,
      });
      if (response.error || !response.mealId || !response.list) {
        setError(response.error ?? "Couldn't save your meal. Please try again.");
        return;
      }
      clearDraft();
      // Updates after an await need their own transition, so the plate glides to the summary.
      const done = { meal: { ...draftAsMeal(draft, response.mealId), photo_path: photoPath, custom_title: customTitle.trim() || null }, list: response.list };
      startTransition(() => setSaved(done));
    });
  }

  const link = "py-2 text-[15px] text-foreground underline decoration-gray-300 underline-offset-4 transition hover:decoration-foreground";
  const generatedTitle = plateTitle(draft.foodIds.map((id, index) => ({
    id,
    name: draft.dishNames[index] ?? "",
    source: draft.dishSources?.[id] ?? null,
  })), draft.meal);
  const extras = (
    <div className="mt-3">
      {/* Always there, one line that grows as you type; no autofocus, so the keyboard waits until you tap it. */}
      <textarea
        value={caption}
        onChange={(event) => setCaption(event.target.value)}
        maxLength={500}
        rows={1}
        placeholder="Add a caption…"
        aria-label="Caption"
        className="mt-2 max-h-40 w-full resize-none border-b border-gray-300 bg-transparent py-2 text-[17px] [field-sizing:content] placeholder:text-gray-400 focus:border-foreground focus:outline-none"
      />
      <div className="mt-2 flex flex-col items-start gap-1">
        <span className="text-xs font-bold">Tag Friends</span>
        <TagFriends tagged={tagged} onChange={setTagged} />
      </div>
      <div className="mt-2 flex flex-col items-start gap-1">
        <span className="text-xs font-bold">Upload photos</span>
        {(photo.preview || photoPath) && (
          <div aria-label="Meal photos" className="mt-2 flex w-full min-w-0 items-center gap-2 overflow-x-auto overscroll-x-contain pb-2">
            <div role="group" aria-label="Photos attached to this post" className="flex w-max min-w-0 flex-nowrap snap-x snap-mandatory gap-3">
              <div className="relative size-24 shrink-0 snap-start overflow-hidden rounded-xl bg-gray-100">
                {photo.preview ? (
                  // A local blob: URL, so a plain img rather than next/image.
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={photo.preview} alt="" className="size-full object-cover" />
                ) : photoPath ? (
                  <Image src={mealPhotoSrc(photoPath)} alt="" fill sizes="96px" className="object-cover" />
                ) : null}
              </div>
            </div>
            {photoPath && !photo.uploading && (
              <button
                type="button"
                onClick={() => {
                  photo.remove();
                  setDraftPhotoRemoved(true);
                }}
                aria-label="Remove photo"
                title="Remove photo"
                className="grid size-10 shrink-0 place-items-center rounded-full border border-gray-300 text-gray-500 transition hover:border-red-300 hover:bg-red-50 hover:text-red-600"
              >
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="size-[18px]">
                  <path d="M4 7h16M10 11v6M14 11v6M5.5 7l1 13h11l1-13M9 7V4h6v3" />
                </svg>
              </button>
            )}
          </div>
        )}
        {photo.error && <p className="mt-1 text-sm text-disliked">{photo.error}</p>}
        {!photoPath && <PhotoButton photo={photo} hasPhoto={Boolean(photo.preview)} />}
      </div>
    </div>
  );

  return (
    // Ignore taps while a save is on its way, so a meal isn't saved twice.
    <div aria-busy={saving} className={saving ? "pointer-events-none" : undefined}>
      <RankPlate
        meal={meal}
        list={list}
        onRank={save}
        customTitle={customTitle}
        titleEditor={
          <input
            type="text"
            value={customTitle}
            onChange={(event) => setCustomTitle(event.target.value)}
            maxLength={80}
            placeholder={generatedTitle}
            aria-label="Custom post title"
            className="min-w-0 flex-1 border-b border-gray-200 bg-transparent py-1 font-serif text-[1.2rem] leading-[1.15] text-foreground placeholder:text-gray-400 focus:border-slopkins-blue focus:outline-none"
          />
        }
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
function PhotoButton({ photo, hasPhoto }: { photo: MealPhoto; hasPhoto: boolean }) {
  const input = useRef<HTMLInputElement>(null);
  const label = photo.uploading ? "Uploading photo" : hasPhoto ? "Change photo" : "Add a photo";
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
      <button
        type="button"
        onClick={() => input.current?.click()}
        disabled={photo.uploading}
        aria-label={label}
        title={label}
        className="grid h-10 w-14 place-items-center rounded-full border border-gray-300 text-gray-500 transition hover:bg-gray-100 hover:text-foreground disabled:opacity-50"
      >
        <PhotoPlusIcon />
      </button>
    </>
  );
}

function PhotoPlusIcon() {
  return (
    <svg viewBox="0 0 36 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="size-7">
      <rect x="17.5" y="2.5" width="15" height="13" rx="2" />
      <rect x="20.5" y="6.5" width="15" height="13" rx="2" fill="var(--background)" />
      <circle cx="24.5" cy="10.5" r="1.25" />
      <path d="m22.5 17 3.5-3.5 2.5 2 2.5-3 3.5 4.5" />
      <path d="M5 7v10M0 12h10" />
    </svg>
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
              className={`mt-2 font-serif text-[5.61rem] leading-none tabular-nums transition duration-500 ease-out starting:scale-90 starting:opacity-0 motion-reduce:transition-none ${SENTIMENT_STYLES[ranking.sentiment].number}`}
            >
              <span className="rarity:hidden">{formatScore(ranking.score)}</span>
              <span className="hidden text-[4rem] rarity:inline">{RARITIES[rarityOf(ranking.score)].name}</span>
            </p>
            <p className="mt-5 text-[17px]">
              #{ranking.rank} of {list.length} on your list
            </p>
            {meal.custom_title ? (
              <p className="mt-6 max-w-md font-serif text-[1.09rem] leading-[1.2] text-gray-500">{meal.custom_title}</p>
            ) : (
              <MyPlateName names={names} className="mt-6 max-w-md text-[1.09rem] leading-[1.2] text-gray-500" />
            )}
          </>
        ) : (
          <>
            <p className="text-sm text-gray-500">{mealTitle(meal)}</p>
            {meal.custom_title ? (
              <p className="mt-3 max-w-md font-serif text-[1.5rem] leading-[1.1]">{meal.custom_title}</p>
            ) : (
              <MyPlateName names={names} className="mt-3 max-w-md text-[1.5rem] leading-[1.1]" />
            )}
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
