"use client";

import { useOptimistic, useState, useTransition } from "react";
import { LogInLink } from "../log-in-link";
import { setFollowing } from "./actions";

// Instagram-style button: "Follow" / "Follow back" (filled) or "Following" (outlined).
// It flips the moment you tap it, then the server catches up.
export function FollowButton({
  targetId,
  username,
  following,
  followsMe,
  signedIn,
  tone = "light",
  size = "regular",
  className = "",
}: {
  targetId: string;
  username: string;
  /** You follow them right now. */
  following: boolean;
  /** They follow you (shows "Follow back"). */
  followsMe: boolean;
  signedIn: boolean;
  /** "dark" = on the blue profile header. */
  tone?: "light" | "dark";
  /** "block" = a full-width pill, for the button row under a profile's stats. */
  size?: "regular" | "block";
  className?: string;
}) {
  // What the server last confirmed. Kept here rather than read straight from
  // `following`, because some parents never re-render after the write (the
  // notifications panel loads with fetch, so refresh() doesn't reach it), and
  // the optimistic value would snap back to the stale prop.
  const [confirmed, setConfirmed] = useState(following);
  // A new prop from the server (e.g. after refresh()) still wins.
  const [prevFollowing, setPrevFollowing] = useState(following);
  if (following !== prevFollowing) {
    setPrevFollowing(following);
    setConfirmed(following);
  }
  const [shown, setShown] = useOptimistic(confirmed);
  const [, startTransition] = useTransition();
  const [error, setError] = useState("");

  const filled =
    tone === "dark"
      ? "bg-white text-heritage-blue hover:bg-white/90"
      : "bg-slopkins-blue text-on-slopkins-blue hover:bg-slopkins-blue/90";
  const outlined =
    tone === "dark"
      ? "border border-white/40 text-white hover:bg-white/10"
      : "border border-gray-300 bg-white text-heritage-blue hover:bg-gray-50 dark:border-white/30 dark:bg-transparent dark:text-white dark:hover:bg-white/10";
  const shape =
    size === "block"
      ? "flex h-10 w-full items-center justify-center rounded-full px-4"
      : "rounded-xl px-4 py-2";
  const base = `group ${shape} text-sm font-semibold whitespace-nowrap transition ${className}`;

  // Signed-out visitors get sent to log in first.
  if (!signedIn) {
    return (
      <LogInLink className={`${base} ${filled}`}>
        Follow
      </LogInLink>
    );
  }

  function toggle() {
    const next = !shown;
    setError("");
    startTransition(async () => {
      setShown(next);
      const result = await setFollowing(targetId, next);
      startTransition(() => {
        if (result.error) setError(result.error);
        else {
          setConfirmed(next);
          window.dispatchEvent(new CustomEvent("slopkins:following", { detail: { id: targetId, following: next } }));
        }
      });
    });
  }

  return (
    <span className={`inline-flex flex-col items-end ${size === "block" ? "w-full" : ""}`}>
      <button
        type="button"
        onClick={toggle}
        aria-pressed={shown}
        aria-label={shown ? `Unfollow @${username}` : `Follow @${username}`}
        className={`${base} ${shown ? outlined : filled}`}
      >
        {shown ? (
          // Says "Unfollow" while you hover (mice only; phones never hover), like X.
          <>
            <span className="group-hover:hidden">Following</span>
            <span className="hidden group-hover:inline">Unfollow</span>
          </>
        ) : followsMe ? (
          "Follow back"
        ) : (
          "Follow"
        )}
      </button>
      {error && (
        <span role="alert" className={`mt-1 text-xs ${tone === "dark" ? "text-red-200" : "text-red-700"}`}>
          {error}
        </span>
      )}
    </span>
  );
}
