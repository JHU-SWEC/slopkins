"use client";

import { useActionState, useState } from "react";
import { button } from "@/lib/ui";
import { sendInviteEmail, type InviteEmailState } from "./email-actions";
import { INVITE_EMAIL_SUBJECT } from "./shared";

export function InviteEmailForm({ preview }: { preview: string }) {
  const [email, setEmail] = useState("");
  const [state, submit, pending] = useActionState<InviteEmailState, FormData>(async (_, formData) => {
    const result = await sendInviteEmail(preview, formData);
    if (result.sent) setEmail("");
    return result;
  }, { message: "" });

  return (
    <details className="mt-4 border-t border-gray-200 pt-4">
      <summary className="cursor-pointer text-sm font-semibold">Send an email invite</summary>
      <form action={submit} className="mt-4 space-y-3">
        <label className="block text-sm font-medium">
          Friend’s email address
          <input
            name="email"
            type="email"
            autoComplete="off"
            required
            maxLength={254}
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            readOnly={pending}
            className="mt-1 block w-full rounded-xl border border-gray-300 bg-background px-3 py-2 text-foreground"
          />
        </label>
        <div aria-label="Email preview" className="rounded-xl border border-gray-200 p-3 text-sm">
          <p className="font-medium">{INVITE_EMAIL_SUBJECT}</p>
          <p className="mt-1 whitespace-pre-line break-words text-gray-600">{preview}</p>
        </div>
        <button type="submit" disabled={pending} className={button("secondary", { size: "sm" })}>
          {pending ? "Sending…" : "Send invite"}
        </button>
        <p role="status" className="min-h-5 text-sm text-gray-600">{pending ? "" : state.message}</p>
      </form>
    </details>
  );
}
