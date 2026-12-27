"use client";

import { useActionState, useState } from "react";
import { button } from "@/lib/ui";
import { finishDeletingAccount, startDeletingAccount, type DeleteState } from "./actions";

function ErrorLine({ error }: DeleteState) {
  return (
    <div aria-live="polite">{error && <p className="mt-3 text-sm text-disliked">{error}</p>}</div>
  );
}

/** Step 1: type your username, then sign in again. */
export function ConfirmUsername({ username }: { username: string }) {
  const [state, action, pending] = useActionState<DeleteState, FormData>(startDeletingAccount, {});
  const [typed, setTyped] = useState("");
  const matches = typed.trim().replace(/^@/, "").toLowerCase() === username.toLowerCase();
  return (
    <form action={action} className="mt-8">
      <label htmlFor="delete-username" className="block text-sm font-medium text-gray-500">
        Type <b className="text-foreground">{username}</b> to continue
      </label>
      <input
        id="delete-username"
        name="username"
        value={typed}
        onChange={(event) => setTyped(event.target.value)}
        autoComplete="off"
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        className="mt-2 h-12 w-full rounded-xl border border-gray-300 bg-transparent px-4 text-base outline-none focus:border-foreground"
      />
      <button type="submit" disabled={!matches || pending} className={`mt-5 ${button("primary")}`}>
        {pending ? "One moment…" : "Sign in again to delete"}
      </button>
      <ErrorLine {...state} />
    </form>
  );
}

/** Step 2: back from signing in. */
export function DeleteButton() {
  const [state, action, pending] = useActionState<DeleteState>(finishDeletingAccount, {});
  return (
    <form action={action} className="mt-8">
      <button
        type="submit"
        disabled={pending}
        className={button("danger", { full: true })}
      >
        {pending ? "Deleting…" : "Delete my account"}
      </button>
      <ErrorLine {...state} />
    </form>
  );
}
