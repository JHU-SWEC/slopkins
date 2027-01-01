"use client";

import Link from "next/link";
import Image from "next/image";
import { unstable_rethrow, useRouter } from "next/navigation";
import { startTransition, useLayoutEffect, useMemo, useState, useSyncExternalStore, useTransition } from "react";
import { logAndRankMealAction, rankPlateAction, rerankPlateAction, type ActionResult } from "../actions";
import { clearDraft, draftAsMeal, parseDraft, readDraftRaw, updateDraft, type MealDraft } from "../draft";
import { mealTitle } from "@slopkins/core/ranking/format";
import type { MealWithDishes, RankedPlate } from "@slopkins/core/ranking/types";
import { Confetti } from "./Confetti";
import { PhotoButton } from "./photo-button";
import { useMealPhoto } from "./use-meal-photo";
import { MyPlateName, RankPlate, type RankResult } from "./RankPlate";
import { RARITIES, rarityOf } from "../rarity";
import { formatScore } from "@slopkins/core/ranking/score";
import { button } from "@/lib/ui";
import type { TaggedPerson } from "@slopkins/core/feed/queries";
import { TagFriends } from "@/features/feed/tag-friends";
import { SENTIMENT_STYLES } from "./styles";
import { mealPhotoSrc } from "../photo";

/**
 * Ranking for one logged meal: the plate as a whole, then a summary.
 * `meal` and `list` come from the server; each action re-renders the page with fresh data.
 * `change`: open on the questions even if it's ranked, to change the answers.
 * The plate keeps its old spot until the new one is saved.
 */
export default function RankMeal({ meal, list, change = false }: { meal: MealWithDishes; list: RankedPlate[]; change?: boolean }) {
  const [saving, startSaving] = useTransition();
  const [error, setError] = useState<string | null>(null);
  // Ranked on this visit (not an old link to a ranked plate), so it's worth celebrating.
  const [justRanked, setJustRanked] = useState(false);
  const [changing, setChanging] = useState(change);
  // This page stays mounted, hidden, after you leave. Opening it again from
  // Re-rank should ask again, not show the last result.
  useLayoutEffect(() => () => {
    setChanging(change);
    setJustRanked(false);
  }, [change]);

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

  if (!waiting && !changing) {
    return (
      <>
        <Summary
          meal={meal}
          list={list}
          celebrate={justRanked}
          onRank={() => run(() => rerankPlateAction(meal.id))}
          change={
            <button type="button" onClick={() => setChanging(true)} className={QUIET_LINK}>
              Change ranking
            </button>
          }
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
        customTitle={meal.custom_title ?? undefined}
        onRank={(result) =>
          run(
            () => rankPlateAction({ ...result, mealId: meal.id }),
            () => {
              setJustRanked(true);
              setChanging(false);
            },
          )
        }
        onBack={waiting ? undefined : () => {
          setError(null);
          setChanging(false);
        }}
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
  const photo = useMealPhoto((photoPath) => keep({ photoPath }));
  // Kept in the draft as they change, so they start from what it has.
  const [caption, setCaption] = useState(draft?.caption ?? "");
  const [customTitle, setCustomTitle] = useState(draft?.customTitle ?? "");
  const [tagged, setTagged] = useState<TaggedPerson[]>(draft?.tagged ?? []);
  const [draftPhotoRemoved, setDraftPhotoRemoved] = useState(false);
  function keep(changes: Parameters<typeof updateDraft>[1]) {
    if (draft) updateDraft(draft.createdAt, changes);
  }
  // One id per draft (DraftSteps is keyed by it), so a retry or double tap
  // after a lost reply saves one meal, not two. Needs a secure context.
  const [clientId] = useState(() => globalThis.crypto?.randomUUID?.());

  if (saved) {
    return (
      <Summary
        meal={saved.meal}
        list={saved.list}
        celebrate
        onRank={() => {}}
        change={
          // In place of this page, so Back doesn't return to the old score.
          <Link href={`/rank?meal=${saved.meal.id}&change=1`} replace className={QUIET_LINK}>
            Change ranking
          </Link>
        }
      />
    );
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
      // A dropped connection rejects instead of answering. Show it here, where
      // the plate can be saved again (the client id keeps that to one meal),
      // rather than throwing away the answers on an error page. A redirect
      // (signed out) also rejects, and must still go through.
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
        clientId,
      }).catch((caught): Awaited<ReturnType<typeof logAndRankMealAction>> => {
        unstable_rethrow(caught);
        return { error: "Couldn't reach Slopkins. Check your connection and try again." };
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

  const extras = (
    <div className="mt-3">
      {/* Always there, one line that grows as you type; no autofocus, so the keyboard waits until you tap it. */}
      <textarea
        value={caption}
        onChange={(event) => {
          setCaption(event.target.value);
          keep({ caption: event.target.value });
        }}
        maxLength={500}
        rows={1}
        placeholder="Add a caption…"
        aria-label="Caption"
        className="mt-2 max-h-40 w-full resize-none border-b border-gray-300 bg-transparent py-2 text-[17px] [field-sizing:content] placeholder:text-gray-400 focus:border-foreground focus:outline-none"
      />
      <div className="mt-2 flex flex-col items-start gap-1">
        <span className="text-xs font-bold">Tag friends</span>
        <TagFriends
          tagged={tagged}
          onChange={(people) => {
            setTagged(people);
            keep({ tagged: people });
          }}
        />
      </div>
      <div className="mt-2 flex flex-col items-start gap-1">
        <span className="text-xs font-bold">Add a photo</span>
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
                  keep({ photoPath: null });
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
        {!photoPath && <PhotoButton photo={photo} />}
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
            onChange={(event) => {
              setCustomTitle(event.target.value);
              keep({ customTitle: event.target.value });
            }}
            maxLength={80}
            placeholder="Title"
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

const QUIET_LINK = "px-3 py-3 text-[15px] text-gray-500 transition hover:text-foreground";

function Summary({
  meal,
  list,
  celebrate,
  onRank,
  change,
}: {
  meal: MealWithDishes;
  list: RankedPlate[];
  /** Ranked just now, so a big moment gets confetti. */
  celebrate: boolean;
  onRank: () => void;
  /** "Change ranking", for a plate that's ranked. */
  change: React.ReactNode;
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
              className={`mt-2 font-serif text-[5.61rem] leading-none tabular-nums transition duration-500 ease-out starting:scale-90 starting:opacity-0 motion-reduce:transition-none ${SENTIMENT_STYLES[ranking.sentiment].number} ${RARITIES[rarityOf(ranking.score)].number}`}
            >
              <span className="rarity:hidden">{formatScore(ranking.score)}</span>
              {/* Same size as the number, down to what fits a phone ("Legendary" is 9 letters). */}
              <span className="hidden text-[length:min(1em,16vw)] rarity:inline">{RARITIES[rarityOf(ranking.score)].name}</span>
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
        <div className="flex flex-wrap justify-center">
          <Link href="/profile#rankings" className={QUIET_LINK}>
            See your list
          </Link>
          {ranking && change}
        </div>
      </div>
    </div>
  );
}
