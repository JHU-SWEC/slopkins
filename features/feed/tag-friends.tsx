"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Avatar } from "@/features/auth-social/profile/avatar";
import { avatarSrc } from "@/features/auth-social/profile/shared";
import { shownName } from "@slopkins/core/profile/shared";
import type { TaggedPerson } from "@slopkins/core/feed/queries";

/** Same cap as log_meal and set_meal_tags. */
const MAX_TAGS = 10;
const DEBOUNCE_MS = 120;

/**
 * Who you ate with: the people picked so far, each with ×, then a search box.
 * Suggestions come from GET /mentions, like @mentions in comments: people you
 * follow first, and with nothing typed, just them. Used on /rank's first step
 * and in Edit post.
 */
export function TagFriends({
  tagged,
  onChange,
  autoFocus = false,
}: {
  tagged: TaggedPerson[];
  onChange: (tagged: TaggedPerson[]) => void;
  autoFocus?: boolean;
}) {
  const [query, setQuery] = useState("");
  // Opened from "Tag friends", focused already: show suggestions right away.
  const [open, setOpen] = useState(autoFocus);
  const [found, setFound] = useState<TaggedPerson[]>([]);
  const [active, setActive] = useState(0);
  const cache = useRef(new Map<string, TaggedPerson[]>());
  const latest = useRef("");
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const input = useRef<HTMLInputElement>(null);
  const listId = useId();

  const field = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLUListElement>(null);

  useEffect(() => () => clearTimeout(timer.current), []);
  // Whether a mouse button or finger is down, for closeAfterPress.
  const pressing = useRef(false);
  useEffect(() => {
    const down = () => (pressing.current = true);
    const up = () => (pressing.current = false);
    window.addEventListener("pointerdown", down, true);
    window.addEventListener("pointerup", up, true);
    window.addEventListener("pointercancel", up, true);
    return () => {
      window.removeEventListener("pointerdown", down, true);
      window.removeEventListener("pointerup", up, true);
      window.removeEventListener("pointercancel", up, true);
    };
  }, []);
  // autoFocus doesn't fire onFocus, so load people you follow here.
  useEffect(() => {
    if (autoFocus) {
      lookUp("");
      bringUp();
    }
    // Only on mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /**
   * On phones, move the field near the top of the screen once the keyboard
   * is up, so the suggestions fit between it and the keyboard instead of
   * under it. Works in a scrolling dialog too (scrollIntoView scrolls it).
   */
  function bringUp() {
    if (!window.matchMedia("(pointer: coarse)").matches) return;
    const viewport = window.visualViewport;
    let done = false;
    const go = () => {
      if (done) return;
      done = true;
      viewport?.removeEventListener("resize", go);
      const el = field.current;
      if (!el) return;
      // In a scrolling box (Edit post's dialog), scroll just that box, to
      // just under its top edge: there's no page header to clear there.
      let box = el.parentElement;
      while (box && !/(auto|scroll)/.test(getComputedStyle(box).overflowY)) box = box.parentElement;
      if (box) {
        const top = box.scrollTop + el.getBoundingClientRect().top - box.getBoundingClientRect().top - 8;
        box.scrollTo({ top, behavior: "smooth" });
      } else {
        el.scrollIntoView({ block: "start", behavior: "smooth" });
      }
    };
    // The keyboard opening resizes the visual viewport; if it's already
    // open (or the browser doesn't say), go after a beat anyway.
    viewport?.addEventListener("resize", go);
    setTimeout(go, 400);
  }

  // Arrow keys move through a list that may scroll: keep the active one in view.
  useEffect(() => {
    list.current?.children[active]?.scrollIntoView({ block: "nearest" });
  }, [active]);

  const picked = new Set(tagged.map((person) => person.id));
  const suggestions = found.filter((person) => !picked.has(person.id));
  const showing = open && suggestions.length > 0;
  const full = tagged.length >= MAX_TAGS;

  function lookUp(text: string) {
    const q = text.trim().replace(/^@/, "").toLowerCase();
    latest.current = q;
    setActive(0);
    clearTimeout(timer.current);
    const cached = cache.current.get(q);
    if (cached) {
      setFound(cached);
      return;
    }
    timer.current = setTimeout(async () => {
      try {
        const response = await fetch(`/mentions?q=${encodeURIComponent(q)}`);
        if (!response.ok) return;
        const people = (await response.json()) as TaggedPerson[];
        cache.current.set(q, people);
        if (latest.current === q) setFound(people);
      } catch {
        // No suggestions this time; typing again retries.
      }
    }, q ? DEBOUNCE_MS : 0);
  }

  /**
   * Hides the suggestions when the field loses focus. If a press caused it
   * (say, on Save), wait until the press ends: hiding them shrinks what's
   * around the field, and the button pressed would move out from under the
   * pointer before the click lands.
   */
  function closeAfterPress() {
    if (!pressing.current) return setOpen(false);
    const done = () => {
      window.removeEventListener("pointerup", done);
      window.removeEventListener("pointercancel", done);
      setTimeout(() => {
        if (document.activeElement !== input.current) setOpen(false);
      });
    };
    window.addEventListener("pointerup", done);
    window.addEventListener("pointercancel", done);
  }

  function pick(person: TaggedPerson) {
    onChange([...tagged, person]);
    setQuery("");
    lookUp("");
  }

  function onKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    if (showing && (event.key === "ArrowDown" || event.key === "ArrowUp")) {
      event.preventDefault();
      const step = event.key === "ArrowDown" ? 1 : -1;
      setActive((at) => (at + step + suggestions.length) % suggestions.length);
    } else if (showing && event.key === "Enter") {
      event.preventDefault();
      pick(suggestions[Math.min(active, suggestions.length - 1)]);
    } else if (event.key === "Backspace" && !query && tagged.length > 0) {
      onChange(tagged.slice(0, -1));
    } else if (event.key === "Escape" && showing) {
      event.preventDefault();
      setOpen(false);
    }
  }

  return (
    // scroll-mt clears the phone header when bringUp() scrolls here.
    <div ref={field} className="scroll-mt-24">
      {!full && (
        <div className="relative">
          <svg
            aria-hidden="true"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.7"
            strokeLinecap="round"
            className="pointer-events-none absolute left-3.5 top-1/2 size-[17px] -translate-y-1/2 text-gray-400"
          >
            <circle cx="10.8" cy="10.8" r="6.3" />
            <path d="m15.5 15.5 4.2 4.2" />
          </svg>
          <input
            ref={input}
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setOpen(true);
              lookUp(event.target.value);
            }}
            onFocus={() => {
              setOpen(true);
              lookUp(query);
              bringUp();
            }}
            onBlur={closeAfterPress}
            onKeyDown={onKeyDown}
            autoFocus={autoFocus}
            autoComplete="off"
            maxLength={21}
            placeholder={tagged.length ? "Tag someone else…" : "Who did you eat with?"}
            aria-label="Tag friends"
            role="combobox"
            aria-autocomplete="list"
            aria-expanded={showing}
            aria-controls={listId}
            aria-activedescendant={showing ? `${listId}-${active}` : undefined}
            className="w-full rounded-full border border-gray-300 bg-background py-2.5 pl-10 pr-4 text-[15px] placeholder:text-gray-400 focus:border-slopkins-blue focus:outline-none focus:ring-2 focus:ring-slopkins-blue/15"
          />
          {showing && (
            <ul
              id={listId}
              role="listbox"
              aria-label="People to tag"
              ref={list}
              // In the flow, not floating: the page (or dialog) grows and
              // scrolls instead of the list being cut off or covering what's
              // below. Capped so it scrolls itself on short screens.
              className="mt-2 max-h-[min(20rem,45dvh)] w-full max-w-sm overflow-y-auto overscroll-contain rounded-xl bg-white py-1 ring-1 ring-black/5 dark:ring-white/10"
            >
              {suggestions.map((person, index) => (
                <li
                  key={person.id}
                  id={`${listId}-${index}`}
                  role="option"
                  aria-selected={index === active}
                  // pointerdown, not click: the field keeps focus (and the
                  // keyboard stays up on phones) to tag the next person.
                  onPointerDown={(event) => {
                    event.preventDefault();
                    pick(person);
                  }}
                  onPointerEnter={() => setActive(index)}
                  className={`flex cursor-pointer items-center gap-2 px-3 py-2 text-sm ${
                    index === active ? "bg-gray-100" : ""
                  }`}
                >
                  <Avatar src={avatarSrc(person.avatar_url)} name={shownName(person)} size={28} />
                  <span className="min-w-0">
                    <span className="block truncate font-semibold text-gray-900">{shownName(person)}</span>
                    {person.display_name?.trim() && (
                      <span className="block truncate text-xs text-gray-500">@{person.username}</span>
                    )}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      {tagged.length > 0 && (
        <ul className="mt-2 flex flex-wrap gap-2" aria-label="Tagged">
          {tagged.map((person) => (
            <li key={person.id} className="flex items-center gap-1.5 rounded-full bg-gray-100 py-1 pl-1 pr-2 text-sm">
              <Avatar src={avatarSrc(person.avatar_url)} name={shownName(person)} size={22} />
              <span className="max-w-40 truncate">{shownName(person)}</span>
              <button
                type="button"
                onClick={() => onChange(tagged.filter((other) => other.id !== person.id))}
                aria-label={`Untag ${shownName(person)}`}
                className="-mr-1 px-1 text-base leading-none text-gray-400 hover:text-gray-700"
              >
                ×
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
