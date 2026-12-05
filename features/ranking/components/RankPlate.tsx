"use client";

import Image, { getImageProps } from "next/image";
import { startTransition, useEffect, useState, ViewTransition } from "react";
import {
  SENTIMENT_ORDER,
  applyAnswer,
  beginSearch,
  getMaxComparisons,
  getNextComparison,
  getSentimentGroup,
} from "../insertion";
import { mealTitle, plateName } from "../format";
import { mealPhotoSrc } from "../photo";
import type { MealWithDishes, RankPlateInput, RankedPlate, Sentiment } from "../types";
import { formatDay, todayISO } from "@/lib/dates";
import { button } from "@/lib/ui";
import { SENTIMENT_LABELS } from "./styles";

/** newWon is null for "Too close to call", which places the plate right above the opponent. */
type Answer = { opponent: RankedPlate; newWon: boolean | null };

/** One image size for every plate thumbnail in the flow, so each photo is one cached file. */
const THUMB_SIZES = "96px";

/** Starts downloading a plate's photo now, so it shows instantly later. */
function preloadPhoto(path: string) {
  const { props } = getImageProps({ src: mealPhotoSrc(path), alt: "", fill: true, sizes: THUMB_SIZES });
  const img = new window.Image();
  if (props.sizes) img.sizes = props.sizes;
  if (props.srcSet) img.srcset = props.srcSet;
  img.src = props.src;
}

/** The verdict dots: a small circle in each band's color. */
const VERDICT_DOTS: Record<Sentiment, string> = {
  liked: "bg-liked",
  fine: "bg-fine",
  disliked: "bg-disliked",
};

export type RankResult = Omit<RankPlateInput, "mealId">;

/**
 * Ranks one plate as a whole: "How was it?", then "which was better?" against
 * your past plates in that verdict's group. It saves the moment the plate's
 * spot is found; there's no separate save step and no skip. `extras` (photo
 * and caption, for a plate being logged) sit under the plate on the first
 * step. Key by meal id so state resets per plate.
 */
export function RankPlate({
  meal,
  list,
  onRank,
  failed = false,
  extras,
  customTitle,
  titleEditor,
  photoPreview,
  holdVerdict = false,
  onBack,
}: {
  meal: MealWithDishes;
  /** The user's ranked plates, best first. */
  list: RankedPlate[];
  onRank: (result: RankResult) => void;
  /** The last save failed: show a retry instead of "Saving…". */
  failed?: boolean;
  /** Under the plate on the first step, e.g. Add a photo and a caption. */
  extras?: React.ReactNode;
  /** A title override for the plate while ranking. */
  customTitle?: string;
  /** Replaces the generated plate name with an editable title bar on draft posts. */
  titleEditor?: React.ReactNode;
  /** A local preview of a photo that's still uploading. */
  photoPreview?: string | null;
  /** Verdicts wait (e.g. while a photo uploads), so the save has everything. */
  holdVerdict?: boolean;
  /** The back arrow on the first step, e.g. back to the menu. */
  onBack?: () => void;
}) {
  const others = list.filter((item) => item.meal_id !== meal.id);

  const [sentiment, setSentiment] = useState<Sentiment | null>(null);
  const [answers, setAnswers] = useState<Answer[]>([]);

  /** Where the answers so far leave the search in this sentiment's group. */
  function searchState(s: Sentiment, given: Answer[]) {
    const group = getSentimentGroup(others, s);
    const range = given.reduce((current, a) => applyAnswer(current, a.newWon), beginSearch(group));
    return { group, range, opponent: getNextComparison(group, range) };
  }

  /** Saves as soon as the plate's spot is known. */
  function finishIfPlaced(s: Sentiment, given: Answer[]) {
    const { range, opponent } = searchState(s, given);
    if (!opponent) onRank({ sentiment: s, position: range.low, comment: null });
  }

  // Preload the photos that could show next: on the verdict step, each
  // verdict's first opponent; in comparisons, the next opponent for either answer.
  const upcoming: (RankedPlate | null)[] = !sentiment
    ? SENTIMENT_ORDER.map((s) => searchState(s, []).opponent)
    : (() => {
        const current = searchState(sentiment, answers).opponent;
        if (!current) return [];
        return [true, false].map(
          (newWon) => searchState(sentiment, [...answers, { opponent: current, newWon }]).opponent,
        );
      })();
  const upcomingKey = upcoming.flatMap((plate) => (plate?.photo_path ? [plate.photo_path] : [])).join("|");
  useEffect(() => {
    if (upcomingKey) upcomingKey.split("|").forEach(preloadPhoto);
  }, [upcomingKey]);

  const names = meal.dishes.map((row) => row.dish.name);
  const context = `${mealTitle(meal)} · ${eatenDay(meal.eaten_on)}`;

  // Step changes run in a transition, so the <ViewTransition>s animate them:
  // your plate's name glides between steps and the rest fades.
  function pickVerdict(s: Sentiment) {
    startTransition(() => setSentiment(s));
    // Nothing to compare against: saves right away.
    finishIfPlaced(s, []);
  }

  if (!sentiment) {
    return (
      <div className="flex min-h-[calc(100dvh-10rem)] flex-col md:min-h-0">
        <TopBar onBack={onBack} center={context} />
        <div className="mt-8 flex items-start gap-4">
          {titleEditor ?? (customTitle ? (
            <p className="min-w-0 flex-1 font-serif text-[1.2rem] leading-[1.15] text-gray-500">{customTitle}</p>
          ) : (
            <MyPlateName names={names} className="flex-1 text-[1.2rem] leading-[1.15] text-gray-500" />
          ))}
          <Thumb path={meal.photo_path} preview={photoPreview} size="lg" />
        </div>
        {extras}

        <ViewTransition exit="fade-out" default="none">
          <div className="mt-auto pt-12 md:mt-16">
            <h2 className="mb-4 font-serif text-[1.95rem] leading-none">How was it?</h2>
            <ul className="border-b border-gray-200">
              {SENTIMENT_ORDER.map((s) => (
                <li key={s}>
                  <button
                    type="button"
                    onClick={() => pickVerdict(s)}
                    disabled={holdVerdict}
                    className="group flex w-full items-center justify-between border-t border-gray-200 py-5 text-left transition disabled:cursor-wait disabled:opacity-40"
                  >
                    <span className="text-[1.35rem] transition group-hover:translate-x-1 motion-reduce:transform-none">
                      {SENTIMENT_LABELS[s].prompt}
                    </span>
                    <span aria-hidden="true" className={`size-3 rounded-full transition group-hover:scale-125 ${VERDICT_DOTS[s]}`} />
                  </button>
                </li>
              ))}
            </ul>
          </div>
        </ViewTransition>
      </div>
    );
  }

  // Replay the answers so far to find where the search stands.
  const { group, range, opponent } = searchState(sentiment, answers);

  function goBack() {
    // Undoing an answer just swaps the opponent back; changing the verdict
    // glides your plate back to the first step.
    if (answers.length > 0) setAnswers(answers.slice(0, -1));
    else startTransition(() => setSentiment(null));
  }

  if (opponent) {
    const answer = (newWon: boolean | null) => {
      const next = [...answers, { opponent, newWon }];
      if (searchState(sentiment, next).opponent) {
        // Another question: a plain update, so the next opponent shows the instant you tap.
        setAnswers(next);
      } else {
        // Last answer: glide your plate to the center while it saves.
        startTransition(() => setAnswers(next));
        finishIfPlaced(sentiment, next);
      }
    };
    // Binary search can finish early, so the count is an upper bound.
    const most = getMaxComparisons(group);
    const question = answers.length + 1;
    const half = "group flex w-full flex-1 flex-col gap-3 px-1 text-left transition active:scale-[0.99]";
    return (
      <div className="flex min-h-[calc(100dvh-10rem)] flex-col md:min-h-[34rem]">
        <TopBar
          onBack={goBack}
          backLabel={answers.length > 0 ? "Undo last answer" : "Change your verdict"}
          center="Which was better?"
          right={
            <span aria-label={`Question ${question} of up to ${most}`} className="tabular-nums">
              {question}/{most}
            </span>
          }
        />

        {/* Yours on top, theirs below, mirrored so the two names meet at "or"; tap the better one. */}
        <button type="button" onClick={() => answer(true)} className={`${half} justify-end pb-7 pt-6`}>
          <span className="text-[13px] text-gray-500">{context}</span>
          {/* The photo sits by the food, on the right so both names line up with or without one. */}
          <span className="flex items-center gap-4">
            {customTitle ? (
              <span className="min-w-0 flex-1 text-pretty font-serif text-[1.5rem] leading-[1.05] transition group-hover:opacity-70">{customTitle}</span>
            ) : (
              <MyPlateName names={names} className="min-w-0 flex-1 text-[1.5rem] leading-[1.05] transition group-hover:opacity-70" />
            )}
            <Thumb path={meal.photo_path} preview={photoPreview} />
          </span>
        </button>

        <div aria-hidden="true" className="flex items-center gap-3.5">
          <span className="h-px flex-1 bg-gray-200" />
          <span className="font-serif text-[0.98rem] italic text-gray-400">or</span>
          <span className="h-px flex-1 bg-gray-200" />
        </div>

        {/* Keyed by opponent: each new one slides in with plain CSS, which never waits. */}
        <button
          key={opponent.meal_id}
          type="button"
          onClick={() => answer(false)}
          className={`${half} justify-start pb-6 pt-7 duration-300 ease-out starting:translate-y-2 starting:opacity-0 motion-reduce:transition-none`}
        >
          <span className="flex items-center gap-4">
            <span className="min-w-0 flex-1 text-pretty font-serif text-[1.5rem] leading-[1.05] transition group-hover:opacity-70">
              {plateName(opponent.dish_names)}
            </span>
            <Thumb path={opponent.photo_path} />
          </span>
          <span className="text-[13px] text-gray-500">
            {mealTitle(opponent)} · {eatenDay(opponent.eaten_on)}
          </span>
        </button>
        {/* Can't pick? A tie ends the questions and puts your plate right above this one. */}
        <div className="flex flex-col items-center pb-2 text-sm">
          <p className="text-gray-400">Tap the better one</p>
          <button
            type="button"
            onClick={() => answer(null)}
            className="mt-1 min-h-11 px-3 text-[15px] text-foreground underline decoration-gray-300 underline-offset-4 transition hover:decoration-foreground"
          >
            Too close to call
          </button>
        </div>
      </div>
    );
  }

  // The spot is found and the save is on its way (finish already sent it).
  return (
    <div className="flex min-h-[calc(100dvh-10rem)] flex-col items-center justify-center text-center md:min-h-[30rem]">
      <MyPlateName names={names} className="max-w-md text-[1.2rem] leading-[1.15] text-gray-500" />
      {failed ? (
        <div className="mt-8 w-full max-w-xs">
          <button
            type="button"
            onClick={() => onRank({ sentiment, position: range.low, comment: null })}
            className={button("primary", { full: true })}
          >
            Try again
          </button>
          <button type="button" onClick={goBack} className="mt-3 text-sm text-gray-500 hover:text-foreground">
            Change your answers
          </button>
        </div>
      ) : (
        <p role="status" className="mt-6 animate-pulse text-sm text-gray-500">
          Placing it on your list…
        </p>
      )}
    </div>
  );
}

/** "Today", or the day a plate was eaten: "Dec 1". */
function eatenDay(eatenOn: string) {
  return eatenOn === todayISO() ? "Today" : formatDay(eatenOn, { weekday: undefined });
}

/**
 * The view transition name that ties your plate's name together across
 * steps (and the result). One plate is ranked at a time, and a draft's id
 * changes when it's saved, so the name doesn't include the id.
 */
const MY_PLATE_TRANSITION = "rank-my-plate";

/** Your plate's name, wrapped so it glides between steps. */
export function MyPlateName({
  names,
  className = "",
}: {
  names: string[];
  className?: string;
}) {
  return (
    <ViewTransition name={MY_PLATE_TRANSITION} share="morph" default="none">
      <p className={`font-serif text-pretty ${className}`}>
        {plateName(names)}
      </p>
    </ViewTransition>
  );
}

/** A back arrow, a quiet label in the middle, and something on the right. */
function TopBar({
  onBack,
  backLabel = "Back",
  center,
  right,
}: {
  onBack?: () => void;
  backLabel?: string;
  center: string;
  right?: React.ReactNode;
}) {
  return (
    <div className="flex items-center justify-between gap-3 text-sm text-gray-500">
      {onBack ? (
        <button
          type="button"
          onClick={onBack}
          aria-label={backLabel}
          title={backLabel}
          className="-ml-3 grid size-11 place-items-center rounded-full transition hover:bg-gray-100 hover:text-foreground"
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="size-5">
            <path d="m15 6-6 6 6 6" />
          </svg>
        </button>
      ) : (
        <span className="size-11" />
      )}
      <span className="truncate">{center}</span>
      <span className="flex w-11 justify-end text-gray-400">{right}</span>
    </div>
  );
}

/** A plate's photo as a small rounded square; nothing without one. */
export function Thumb({
  path,
  preview,
  size = "sm",
}: {
  path: string | null;
  preview?: string | null;
  size?: "sm" | "lg";
}) {
  const box = size === "lg" ? "size-[84px] rounded-[14px]" : "size-10 rounded-[10px]";
  if (preview) {
    // A local blob: URL while it uploads, so a plain img.
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={preview} alt="Your plate" className={`${box} shrink-0 object-cover`} />;
  }
  if (!path) return null;
  return (
    <span className={`${box} relative shrink-0 overflow-hidden bg-gray-100`}>
      <Image src={mealPhotoSrc(path)} alt="" fill sizes={THUMB_SIZES} className="object-cover" />
    </span>
  );
}
