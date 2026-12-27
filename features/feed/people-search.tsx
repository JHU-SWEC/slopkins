"use client";

import { useEffect, useRef, useState, type KeyboardEvent, type Ref } from "react";
import { shownName } from "@slopkins/core/profile/shared";
import type { TaggedPerson } from "@slopkins/core/feed/queries";
import { Avatar } from "@/features/auth-social/profile/avatar";
import { avatarSrc } from "@/features/auth-social/profile/shared";

const DEBOUNCE_MS = 120;

/**
 * People for @mentions and "Who did you eat with?", from GET /mentions: people
 * you follow first, and with nothing typed, just them. `active` is the row the
 * arrow keys are on.
 */
export function usePeopleSearch() {
  const [found, setFound] = useState<TaggedPerson[]>([]);
  const [active, setActive] = useState(0);
  const cache = useRef(new Map<string, TaggedPerson[]>());
  const latest = useRef<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  /** Looks up what's typed now; null stops looking. */
  function search(text: string | null) {
    latest.current = text;
    setActive(0);
    clearTimeout(timer.current);
    if (text === null) return;
    const cached = cache.current.get(text);
    if (cached) {
      setFound(cached);
      return;
    }
    timer.current = setTimeout(async () => {
      try {
        const response = await fetch(`/mentions?q=${encodeURIComponent(text)}`);
        if (!response.ok) return;
        const people = (await response.json()) as TaggedPerson[];
        cache.current.set(text, people);
        // Only if it's still what's being typed.
        if (latest.current === text) setFound(people);
      } catch {
        // No suggestions this time; typing again retries.
      }
    }, text ? DEBOUNCE_MS : 0);
  }

  /** Up and Down move through `count` rows. True if this key did. */
  function moveWithArrows(event: KeyboardEvent, count: number) {
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return false;
    event.preventDefault();
    const step = event.key === "ArrowDown" ? 1 : -1;
    setActive((at) => (at + step + count) % count);
    return true;
  }

  return { found, active, setActive, search, moveWithArrows };
}

/** The suggestions, as the listbox of the field's combobox. */
export function PeopleList({
  id,
  label,
  people,
  active,
  onActive,
  onPick,
  ref,
  className,
}: {
  id: string;
  label: string;
  people: TaggedPerson[];
  active: number;
  onActive: (index: number) => void;
  onPick: (person: TaggedPerson) => void;
  ref?: Ref<HTMLUListElement>;
  className: string;
}) {
  return (
    <ul id={id} ref={ref} role="listbox" aria-label={label} className={className}>
      {people.map((person, index) => (
        <li
          key={person.id}
          id={`${id}-${index}`}
          role="option"
          aria-selected={index === active}
          // pointerdown, not click, and no focus change: the field keeps focus
          // (and the keyboard stays up on phones).
          onPointerDown={(event) => {
            event.preventDefault();
            onPick(person);
          }}
          onPointerEnter={() => onActive(index)}
          className={`flex cursor-pointer items-center gap-2 px-3 py-2 text-sm ${index === active ? "bg-gray-100" : ""}`}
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
  );
}
