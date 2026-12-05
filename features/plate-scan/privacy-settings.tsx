"use client";

import { useEffect, useState } from "react";
import { readScanSharing, updateScanSharing } from "./privacy";

export function PlateScanPrivacySettings({ itemClassName }: { itemClassName: string }) {
  const [sharing, setSharing] = useState<boolean | null>(null);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    let active = true;
    void readScanSharing().then((enabled) => {
      if (active) setSharing(enabled);
    }).catch(() => {
      if (active) setMessage("Couldn't load your sharing preference. Reopen Settings to try again.");
    });
    return () => { active = false; };
  }, []);

  async function update(allow: boolean) {
    setPending(true);
    setMessage("");
    try {
      await updateScanSharing(allow);
      setSharing(allow);
      setMessage(allow ? "Sharing is on for future scans." : "Sharing is off. Saved improvement data was deleted.");
    } catch {
      setSharing(await readScanSharing().catch(() => sharing));
      setMessage("Couldn't finish updating scan privacy. Try again.");
    } finally {
      setPending(false);
    }
  }

  return (
    <div role="group" aria-label="Plate scan privacy" className="my-1 border-y border-gray-200 py-1">
      <button
        type="button"
        role="menuitemcheckbox"
        aria-checked={sharing ?? false}
        disabled={sharing === null || pending}
        onClick={() => void update(!sharing)}
        className={`${itemClassName} justify-between text-gray-700 disabled:opacity-50`}
      >
        <span>Share scan data for model improvement</span>
        <span
          aria-hidden="true"
          className={`relative h-5 w-9 shrink-0 rounded-full motion-safe:transition-colors ${sharing ? "bg-slopkins-blue" : "bg-gray-400"}`}
        >
          <span
            className={`absolute left-0.5 top-0.5 size-4 rounded-full bg-[#fff] shadow-sm motion-safe:transition-transform ${sharing ? "translate-x-4" : ""}`}
          />
        </span>
      </button>
      <button
        type="button"
        role="menuitem"
        disabled={pending || sharing === null}
        onClick={() => void update(false)}
        className={`${itemClassName} text-gray-700 disabled:opacity-50`}
      >
        Delete saved improvement data
      </button>
      <p className="px-3 pb-1 text-xs text-gray-500">
        Sharing uses data derived from scans. Turning it off deletes that data and keeps your post photos.
      </p>
      {message && <p role="status" className="px-3 py-1 text-xs text-gray-600">{message}</p>}
    </div>
  );
}
