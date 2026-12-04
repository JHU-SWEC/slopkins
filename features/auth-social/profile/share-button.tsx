"use client";

import { useState } from "react";

// On phones this opens the built-in share sheet (Messages, Instagram, etc.).
// On computers it copies the profile link instead, and says so in a small bubble.
export function ShareButton({ username, className }: { username: string; className: string }) {
  const [status, setStatus] = useState<"idle" | "copied" | "failed">("idle");

  async function share() {
    const url = `${window.location.origin}/u/${username}`;
    try {
      if (navigator.share) {
        await navigator.share({ title: `@${username} on Slopkins`, url });
        return;
      }
      await navigator.clipboard.writeText(url);
      setStatus("copied");
    } catch (error) {
      // Closing the share sheet counts as an "error"; ignore that one.
      if (error instanceof DOMException && error.name === "AbortError") return;
      setStatus("failed");
    }
    setTimeout(() => setStatus("idle"), 2500);
  }

  return (
    <span className="relative">
      <button type="button" onClick={share} aria-label="Share profile" className={className}>
        Share
      </button>
      <span
        aria-live="polite"
        className={`pointer-events-none absolute left-1/2 top-full mt-2 -translate-x-1/2 whitespace-nowrap rounded-lg bg-gray-900 px-2 py-1 text-xs font-semibold text-gray-50 shadow transition ${
          status === "idle" ? "opacity-0" : "opacity-100"
        }`}
      >
        {status === "copied" ? "Link copied!" : status === "failed" ? "Couldn't copy" : ""}
      </span>
    </span>
  );
}
