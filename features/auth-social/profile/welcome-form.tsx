"use client";

import { startTransition, useActionState, useState } from "react";
import { chooseUsername, type EditProfileState } from "./actions";
import { nameProblem } from "./name-rules";
import { DISPLAY_NAME_LIMIT, USERNAME_PATTERN, isPlaceholderUsername, suggestUsername } from "./shared";
import { button } from "@/lib/ui";

const inputClass =
  "mt-1 block w-full rounded-xl border border-gray-300 bg-white px-3 py-2 text-heritage-blue placeholder:text-gray-400 focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/30";
const labelClass = "block text-sm font-semibold";

export function WelcomeForm({ initialDisplayName, email }: { initialDisplayName: string; email?: string }) {
  const [state, formAction, saving] = useActionState<EditProfileState, FormData>(chooseUsername, {});
  // Starts from the display name ("Jane Doe" → "janedoe"); nothing is saved until Continue.
  const [username, setUsername] = useState(() => suggestUsername(initialDisplayName, email));
  const [displayName, setDisplayName] = useState(initialDisplayName);
  // The username follows the display name until you type in it yourself.
  const [usernameEdited, setUsernameEdited] = useState(false);

  // Checked as you type, so you find out before pressing Continue.
  const usernameProblem = isPlaceholderUsername(username)
    ? "Choose a username of your own."
    : nameProblem(username, "username");
  const displayNameProblem = nameProblem(displayName, "display name");
  const usernameOk = USERNAME_PATTERN.test(username) && !usernameProblem;

  // Submit without React's automatic form reset, so a taken username
  // doesn't wipe out what you typed.
  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    startTransition(() => formAction(formData));
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-5 text-left text-heritage-blue">
      <div>
        <label htmlFor="username" className={labelClass}>
          Choose a username
        </label>
        <div className="relative">
          <span className="pointer-events-none absolute top-1/2 left-3 mt-0.5 -translate-y-1/2 text-gray-400">
            @
          </span>
          <input
            id="username"
            name="username"
            required
            autoFocus
            maxLength={20}
            autoComplete="username"
            aria-invalid={Boolean(username) && !usernameOk}
            aria-describedby="username-hint"
            value={username}
            onChange={(e) => {
              setUsernameEdited(true);
              setUsername(e.target.value.toLowerCase().replace(/\s/g, ""));
            }}
            className={`${inputClass} pl-7`}
          />
        </div>
        <p
          id="username-hint"
          className={`mt-1 text-xs ${usernameOk || !username ? "text-gray-500" : "text-red-700"}`}
        >
          {(username && usernameProblem) ||
            "3–20 characters: lowercase letters, numbers, and _."}
        </p>
      </div>

      <div>
        <label htmlFor="display_name" className={labelClass}>
          Display Name
        </label>
        <input
          id="display_name"
          name="display_name"
          required
          maxLength={DISPLAY_NAME_LIMIT}
          autoComplete="name"
          value={displayName}
          onChange={(e) => {
            setDisplayName(e.target.value);
            if (!usernameEdited) setUsername(suggestUsername(e.target.value, email));
          }}
          placeholder="e.g. Johns Hopkins"
          aria-invalid={Boolean(displayNameProblem)}
          aria-describedby={displayNameProblem ? "display-name-hint" : undefined}
          className={inputClass}
        />
        {displayNameProblem && (
          <p id="display-name-hint" className="mt-1 text-xs text-red-700">
            {displayNameProblem}
          </p>
        )}
      </div>

      <div aria-live="polite">
        {state.error && <p className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700">{state.error}</p>}
      </div>

      <button
        type="submit"
        disabled={saving || !usernameOk || !displayName.trim() || Boolean(displayNameProblem)}
        className={button("primary", { full: true })}
      >
        {saving ? "Saving…" : "Continue"}
      </button>
    </form>
  );
}
