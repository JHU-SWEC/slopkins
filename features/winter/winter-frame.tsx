import { PROFILE_SKIN_ELIGIBILITY } from "@/features/auth-social/invites/shared";
import { connection } from "next/server";
import { createClient, getSignedInUser } from "@/lib/supabase/server";

export async function WinterFrame() {
  // Wait for the real request: the sign-in check reads the clock, which
  // Next.js doesn't allow while it's preparing pages ahead of time.
  await connection();
  const supabase = await createClient();
  const { data: { user } } = await getSignedInUser(supabase);
  if (!user) return null;

  const { data } = await supabase.from("profiles").select("id")
    .eq("id", user.id).eq("profile_skin_enabled", true).or(PROFILE_SKIN_ELIGIBILITY).maybeSingle();
  if (!data) return null;

  return (
    <>
      <div className="winter-icicles" aria-hidden="true">
        <div className="winter-roof-lights" />
      </div>
      <div className="winter-frame" aria-hidden="true">
        <div className="winter-flurries" />
        <div className="winter-drifts" />
        <div className="winter-snowbank">
          <div className="winter-snowman" />
        </div>
      </div>
    </>
  );
}
