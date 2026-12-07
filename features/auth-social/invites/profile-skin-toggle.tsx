"use client";

import { useEffect, useState, useTransition } from "react";
import { createClient } from "@/lib/supabase/client";
import { setProfileSkin } from "./actions";
import { PROFILE_SKIN_ELIGIBILITY } from "./shared";

export function ProfileSkinToggle({ className }: { className: string }) {
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [error, setError] = useState(false);
  const [saving, startSaving] = useTransition();

  useEffect(() => {
    let active = true;
    async function load() {
      const supabase = createClient();
      const { data: { session } } = await supabase.auth.getSession();
      if (!active || !session) return;
      const { data } = await supabase.from("profiles").select("profile_skin_enabled")
        .eq("id", session.user.id).or(PROFILE_SKIN_ELIGIBILITY).maybeSingle();
      if (active && data) setEnabled(data.profile_skin_enabled);
    }
    void load().catch(() => {});
    return () => { active = false; };
  }, []);

  if (enabled === null) return null;

  return (
    <>
      <button type="button" role="menuitemcheckbox" aria-checked={enabled} disabled={saving}
        className={`${className} justify-between text-gray-700`}
        onClick={() => startSaving(async () => {
          const saved = await setProfileSkin(!enabled).catch(() => false);
          setError(!saved);
          if (saved) setEnabled(!enabled);
        })}>
        Winter skin <span className="text-xs text-gray-500" aria-hidden="true">{enabled ? "On" : "Off"}</span>
      </button>
      {error && <p className="px-3 pb-2 text-xs" role="alert">Couldn’t save your skin setting.</p>}
    </>
  );
}
