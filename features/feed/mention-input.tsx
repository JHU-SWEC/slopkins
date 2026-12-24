"use client";

import { useRef, useState } from "react";
import type { TaggedPerson } from "@slopkins/core/feed/queries";
import { PeopleList, usePeopleSearch } from "./people-search";

/** "@sa" right before the caret, at the start or after a space or punctuation. */
const TOKEN = /(?:^|[^A-Za-z0-9_@])@([A-Za-z0-9_]{0,20})$/;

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
  // Whether the caret is in an "@name" being typed.
  const [mentioning, setMentioning] = useState(false);
  const { found, active, setActive, search, moveWithArrows } = usePeopleSearch();

  const listId = `${id}-mentions`;
  const showing = mentioning && found.length > 0;

  function lookUp(text: string, caret: number) {
    const typed = TOKEN.exec(text.slice(0, caret))?.[1].toLowerCase() ?? null;
    setMentioning(typed !== null);
    search(typed);
  }

  function pick(person: TaggedPerson) {
    const input = ref.current;
    const caret = input?.selectionStart ?? value.length;
    const before = value.slice(0, caret).replace(/@[A-Za-z0-9_]{0,20}$/, `@${person.username} `);
    const text = (before + value.slice(caret)).slice(0, maxLength);
    onChange(text);
    setMentioning(false);
    search(null);
    // Put the caret right after the name once React has updated the field.
    requestAnimationFrame(() => input?.setSelectionRange(before.length, before.length));
  }

  function onKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    if (showing) {
      if (moveWithArrows(event, found.length)) return;
      if (event.key === "Enter" || event.key === "Tab") {
        event.preventDefault();
        pick(found[active]);
        return;
      }
      if (event.key === "Escape") {
        event.preventDefault();
        setMentioning(false);
        return;
      }
    }
    if (event.key === "Escape") onEscape();
  }

  return (
    <div className="relative min-w-0 flex-1">
      {showing && (
        <PeopleList
          id={listId}
          label="People to mention"
          people={found}
          active={active}
          onActive={setActive}
          onPick={pick}
          className="absolute bottom-full left-0 z-20 mb-2 w-64 max-w-full overflow-hidden rounded-xl bg-white py-1 shadow-lg ring-1 ring-black/5 dark:ring-white/10"
        />
      )}
      <input
        ref={ref}
        id={id}
        value={value}
        onChange={(event) => {
          onChange(event.target.value);
          lookUp(event.target.value, event.target.selectionStart ?? event.target.value.length);
        }}
        onBlur={() => setMentioning(false)}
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
