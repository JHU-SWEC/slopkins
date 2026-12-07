"use client";

import { useRef, useState, useSyncExternalStore } from "react";
import { button } from "@/lib/ui";
import { INVITE_DESCRIPTION, referralUrl } from "./shared";

const subscribe = () => () => {};
const supportsShare = () => typeof navigator.share === "function";
const serverSupportsShare = () => false;

export function InviteLinkActions({ appUrl, referralCode }: { appUrl?: string; referralCode: string }) {
  const canShare = useSyncExternalStore(subscribe, supportsShare, serverSupportsShare);
  const shareButton = useRef<HTMLButtonElement>(null);
  const [status, setStatus] = useState("");
  const [manualUrl, setManualUrl] = useState("");

  function inviteUrl() {
    return referralUrl(appUrl || window.location.origin, referralCode);
  }

  async function share() {
    setStatus("");
    try {
      await navigator.share({ title: "Join me on Slopkins", text: INVITE_DESCRIPTION, url: inviteUrl() });
    } catch (error) {
      if (!(error instanceof DOMException && error.name === "AbortError")) {
        setStatus("Couldn’t open sharing. You can still copy the link.");
      }
    } finally {
      shareButton.current?.focus();
    }
  }

  async function copy() {
    const url = inviteUrl();
    try {
      await navigator.clipboard.writeText(url);
      setManualUrl("");
      setStatus("Link copied");
    } catch {
      setManualUrl(url);
      setStatus("Select the link and copy it manually.");
    }
  }

  return (
    <div className="mt-6">
      <div className="flex flex-wrap gap-3">
        {canShare && (
          <button ref={shareButton} type="button" onClick={share} className={button()}>
            Share invite link
          </button>
        )}
        <button type="button" onClick={copy} className={button(canShare ? "secondary" : "primary")}>
          Copy link
        </button>
      </div>
      {manualUrl && (
        <label className="mt-4 block text-sm font-medium">
          Invite link
          <input
            type="url"
            value={manualUrl}
            readOnly
            onFocus={(event) => event.currentTarget.select()}
            className="mt-1 block w-full max-w-sm rounded-xl border border-gray-300 bg-background px-3 py-2.5 text-foreground"
          />
        </label>
      )}
      <p role="status" className="mt-3 min-h-5 text-sm text-gray-600">{status}</p>
    </div>
  );
}
