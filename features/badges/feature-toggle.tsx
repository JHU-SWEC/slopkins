"use client";

import { useState, useTransition } from "react";
import { setBadgeFeatured } from "./actions";

/** On your own Badges tab: show or hide an earned badge on your profile. */
export function FeatureToggle({ badgeId, name, shown }: { badgeId: string; name: string; shown: boolean }) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  return (
    <div className="shrink-0 text-right">
      <button
        type="button"
        disabled={pending}
        aria-pressed={shown}
        aria-label={shown ? `Hide ${name} from your profile` : `Show ${name} on your profile`}
        onClick={() => {
          setError(null);
          startTransition(async () => {
            const result = await setBadgeFeatured(badgeId, !shown);
            if (result.error) setError(result.error);
          });
        }}
        className={`rounded-full border px-2.5 py-1 text-xs font-semibold transition disabled:opacity-50 ${
          shown
            ? "border-slopkins-blue bg-slopkins-blue text-on-slopkins-blue"
            : "border-gray-300 text-gray-600 hover:border-slopkins-blue hover:text-slopkins-blue"
        }`}
      >
        {shown ? "On profile" : "Show"}
      </button>
      {error && (
        <p role="alert" className="mt-1 max-w-40 text-xs text-red-500">
          {error}
        </p>
      )}
    </div>
  );
}
