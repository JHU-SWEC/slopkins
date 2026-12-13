"use client";

import Link from "next/link";
import { useEffect, useId, useRef, useState, useTransition } from "react";
import { button } from "@/lib/ui";
import { acknowledgeProfileSkin, dismissInvitePrompt } from "./actions";
import { InviteLinkActions } from "./invite-link-actions";
import { INVITE_SHARE_HINT } from "./shared";

export function FeedInvites({ welcome, invitesLeft, showUnlock, emailAvailable, referralCode, appUrl }: {
  welcome: boolean;
  invitesLeft: number;
  showUnlock: boolean;
  emailAvailable: boolean;
  referralCode: string;
  appUrl?: string;
}) {
  const [open, setOpen] = useState(welcome);
  const [unlockDismissed, setUnlockDismissed] = useState(false);
  const [error, setError] = useState(false);
  const [saving, startSaving] = useTransition();
  const unlocking = showUnlock && !unlockDismissed;
  const dialogOpen = open || unlocking;
  const trigger = useRef<HTMLButtonElement>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const descriptionId = useId();

  useEffect(() => {
    if (!dialogOpen) return;
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) dialog.showModal();
    return () => {
      if (dialog?.open) dialog.close();
    };
  }, [dialogOpen]);

  function close() {
    if (saving) return;
    if (unlocking) {
      startSaving(async () => {
        const acknowledged = await acknowledgeProfileSkin().catch(() => false);
        setError(!acknowledged);
        if (acknowledged) {
          setUnlockDismissed(true);
          closeDialog();
        }
      });
      return;
    }
    closeDialog();
  }

  function closeDialog() {
    dialogRef.current?.close();
    setOpen(false);
    trigger.current?.focus({ preventScroll: true });
    if (welcome) void dismissInvitePrompt();
  }

  return (
    <>
      <section aria-label="Friend invites" className="mt-2 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-gray-200 py-3 md:mt-4">
        <div className="min-w-0 flex-1 basis-36">
          <p className="text-sm font-semibold text-foreground">
            {invitesLeft ? `${invitesLeft} ${invitesLeft === 1 ? "invite" : "invites"} left` : "Winter skin unlocked"}
          </p>
          {invitesLeft > 0 && (
            <p className="mt-0.5 text-sm text-gray-600">Unlock the winter skin.</p>
          )}
        </div>
        <button ref={trigger} type="button" aria-haspopup="dialog" onClick={() => setOpen(true)} className={button("secondary", { size: "sm" })}>
          Invite friends
        </button>
      </section>

      {dialogOpen && (
        <dialog
          ref={dialogRef}
          aria-labelledby={titleId}
          aria-describedby={descriptionId}
          onCancel={(event) => {
            event.preventDefault();
            close();
          }}
          onClick={(event) => {
            if (event.target === event.currentTarget) close();
          }}
          className="m-auto max-h-[85dvh] w-[calc(100%-2rem)] max-w-sm overflow-y-auto rounded-2xl bg-background p-0 text-foreground shadow-lg backdrop:bg-[rgb(0_0_0/0.35)]"
        >
          <div className="p-5 sm:p-6">
            {unlocking ? (
              <div className="flex items-center">
                <span className="winter-unlock-gift" aria-hidden="true" />
                <h2 id={titleId} className="winter-unlock-tag font-serif text-lg font-semibold leading-tight sm:text-xl">
                  Winter skin unlocked
                </h2>
              </div>
            ) : (
              <h2 id={titleId} className="font-serif text-2xl leading-tight">Invite friends</h2>
            )}
            <p id={descriptionId} className="mt-2 text-sm leading-relaxed text-gray-600">
              {unlocking ? "Turn on the winter skin in Settings." : INVITE_SHARE_HINT}
              {!unlocking && invitesLeft > 0 && (emailAvailable
                ? " Unlock the winter skin by emailing three friends or having three join through your link."
                : " Unlock the winter skin when three friends join through your link.")}
            </p>
            {!unlocking && <InviteLinkActions appUrl={appUrl} referralCode={referralCode} />}
            {!unlocking && emailAvailable && (
              <Link href="/invite" onClick={closeDialog} className={button("secondary", { size: "sm" })}>
                Send an email invite
              </Link>
            )}
            {error && <p className="mt-3 text-sm" role="alert">Couldn’t save this. Try again.</p>}
            <button type="button" onClick={close} disabled={saving}
              className={unlocking ? `mt-5 ${button("primary", { size: "sm" })}` : button("ghost", { size: "sm" })}>
              {unlocking ? "Got it" : welcome ? "Maybe later" : "Done"}
            </button>
          </div>
        </dialog>
      )}
    </>
  );
}
