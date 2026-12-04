"use client";

import { useEffect, useRef, useState } from "react";
import { Avatar } from "@/features/auth-social/profile/avatar";
import { avatarSrc, shownName } from "@/features/auth-social/profile/shared";
import { VerifiedBadge } from "@/features/auth-social/profile/verified-badge";
import type { FeedComment } from "./queries";

type Suggestion = FeedComment["person"];

/** "@sa" right before the caret, at the start or after a space or punctuation. */
const TOKEN = /(?:^|[^A-Za-z0-9_@])@([A-Za-z0-9_]{0,20})$/;
const DEBOUNCE_MS = 120;

// The comment box's text field. Typing "@" opens a short list of people to
// mention (people you follow first, from GET /mentions); picking one fills in
// "@username ". Arrow keys move through the list, Enter or Tab picks.
export function MentionInput({
  id,
  value,
  onChange,
  onEscape,
  placeholder,
  maxLength,
  className,
}: {
  id: string;
  value: string;
  onChange: (value: string) => void;
  /** Escape with no suggestions showing. */
  onEscape: () => void;
  placeholder: string;
  maxLength: number;
  className: string;
}) {
  const ref = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState<string | null>(null);
  const [suggestions, setSuggestions] = useState<Suggestion[]>([]);
  const [active, setActive] = useState(0);
  const cache = useRef(new Map<string, Suggestion[]>());
  const latest = useRef<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  useEffect(() => () => clearTimeout(timer.current), []);

  const listId = `${id}-mentions`;
  const showing = query !== null && suggestions.length > 0;

  function lookUp(text: string, caret: number) {
    const match = TOKEN.exec(text.slice(0, caret));
    const next = match ? match[1].toLowerCase() : null;
    latest.current = next;
    setQuery(next);
    setActive(0);
    clearTimeout(timer.current);
    if (next === null) return;
    const cached = cache.current.get(next);
    if (cached) {
      setSuggestions(cached);
      return;
    }
    timer.current = setTimeout(async () => {
      try {
        const response = await fetch(`/mentions?q=${encodeURIComponent(next)}`);
        if (!response.ok) return;
        const people = (await response.json()) as Suggestion[];
        cache.current.set(next, people);
        // Only if it's still what's being typed.
        if (latest.current === next) setSuggestions(people);
      } catch {
        // No suggestions; typing the name by hand still works.
      }
    }, DEBOUNCE_MS);
  }

  function pick(person: Suggestion) {
    const input = ref.current;
    const caret = input?.selectionStart ?? value.length;
    const before = value.slice(0, caret).replace(/@[A-Za-z0-9_]{0,20}$/, `@${person.username} `);
    const text = (before + value.slice(caret)).slice(0, maxLength);
    onChange(text);
    latest.current = null;
    setQuery(null);
    // Put the caret right after the name once React has updated the field.
    requestAnimationFrame(() => input?.setSelectionRange(before.length, before.length));
  }

  function onKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    if (showing) {
      if (event.key === "ArrowDown" || event.key === "ArrowUp") {
        event.preventDefault();
        const step = event.key === "ArrowDown" ? 1 : -1;
        setActive((at) => (at + step + suggestions.length) % suggestions.length);
        return;
      }
      if (event.key === "Enter" || event.key === "Tab") {
        event.preventDefault();
        pick(suggestions[active]);
        return;
      }
      if (event.key === "Escape") {
        event.preventDefault();
        setQuery(null);
        return;
      }
    }
    if (event.key === "Escape") onEscape();
  }

  return (
    <div className="relative min-w-0 flex-1">
      {showing && (
        <ul
          id={listId}
          role="listbox"
          aria-label="People to mention"
          className="absolute bottom-full left-0 z-20 mb-2 w-64 max-w-full overflow-hidden rounded-xl bg-white py-1 shadow-lg ring-1 ring-black/5 dark:ring-white/10"
        >
          {suggestions.map((person, index) => (
            <li
              key={person.id}
              id={`${listId}-${index}`}
              role="option"
              aria-selected={index === active}
              // pointerdown, not click, and no focus change: the field keeps
              // focus (and the keyboard stays up on phones).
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
                <span className="block truncate font-semibold text-gray-900">
                  {shownName(person)}
                  <VerifiedBadge username={person.username} />
                </span>
                {person.display_name?.trim() && (
                  <span className="block truncate text-xs text-gray-500">@{person.username}</span>
                )}
              </span>
            </li>
          ))}
        </ul>
      )}
      <input
        ref={ref}
        id={id}
        value={value}
        onChange={(event) => {
          onChange(event.target.value);
          lookUp(event.target.value, event.target.selectionStart ?? event.target.value.length);
        }}
        onBlur={() => setQuery(null)}
        onKeyDown={onKeyDown}
        maxLength={maxLength}
        enterKeyHint="send"
        autoComplete="off"
        // Opened on purpose (comment icon or Reply), so go straight to typing.
        autoFocus
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={showing}
        aria-controls={showing ? listId : undefined}
        aria-activedescendant={showing ? `${listId}-${active}` : undefined}
        placeholder={placeholder}
        className={className}
      />
    </div>
  );
}
