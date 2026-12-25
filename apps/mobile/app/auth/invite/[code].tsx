import { validReferralCode } from "@slopkins/core/invites/code";
import { Redirect, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { Loading } from "@/components/ui";
import { saveInvite } from "@/lib/invite";
import { useViewerId } from "@/lib/session";

/** A friend's invite link: keeps their code until this person signs up, like the website's cookie. */
export default function Invite() {
  const { code } = useLocalSearchParams<{ code: string }>();
  const viewer = useViewerId();
  const [saved, setSaved] = useState(false);
  // Only new accounts count, so there's nothing to keep for someone signed in.
  const keep = !viewer && validReferralCode(code) ? code : null;
  useEffect(() => {
    void (keep ? saveInvite(keep) : Promise.resolve()).then(() => setSaved(true));
  }, [keep]);
  return saved ? <Redirect href="/" /> : <Loading />;
}
