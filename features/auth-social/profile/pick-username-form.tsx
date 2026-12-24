"use client";

import { startTransition, useActionState, useState } from "react";
import { usernameProblem } from "@slopkins/core/profile/name-rules";
import { button } from "@/lib/ui";
import { pickUsername, type EditProfileState } from "./actions";
import { UsernameInput } from "./username-input";

/** /welcome's form. Starts with a free username made from their name; nothing is saved until Continue. */
export function PickUsernameForm({ suggestion, name }: { suggestion: string; name: string }) {
  const [state, formAction, saving] = useActionState<EditProfileState, FormData>(pickUsername, {});
  const [username, setUsername] = useState(suggestion);
  // An error (a taken name) is about what was sent, so typing clears it.
  const [edited, setEdited] = useState(false);
  const error = edited ? undefined : state.error;
  const problem = usernameProblem(username);
  const wrong = username !== "" && problem !== null;

  // Submit without React's automatic form reset, so a taken username isn't wiped.
  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setEdited(false);
    const formData = new FormData(event.currentTarget);
    startTransition(() => formAction(formData));
  }

  return (
    <form onSubmit={handleSubmit} className="text-left">
      <label htmlFor="username" className="block text-sm font-medium text-gray-500">Username</label>
      <UsernameInput value={username} onChange={(typed) => { setUsername(typed); setEdited(true); }} invalid={wrong || Boolean(error)} autoFocus />
      <p id="username-hint" aria-live="polite" className={`mt-1.5 text-xs ${wrong || error ? "text-red-700 dark:text-red-300" : "text-gray-500"}`}>
        {problem ?? error ?? (name ? `You'll show up as ${name}, @${username}.` : `You'll show up as @${username}.`)}
      </p>
      <button type="submit" disabled={saving || problem !== null} className={`mt-6 ${button("primary", { full: true })}`}>
        {saving ? "Saving…" : "Continue"}
      </button>
    </form>
  );
}
