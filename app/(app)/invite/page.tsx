import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { loginPath } from "@/features/auth-social/return-path";
import { connection } from "next/server";
import { Suspense } from "react";
import { getInviteEmailConfig } from "@/features/auth-social/invites/email-config";
import { InviteEmailForm } from "@/features/auth-social/invites/invite-email-form";
import { InviteLinkActions } from "@/features/auth-social/invites/invite-link-actions";
import { getInviteAppUrl, INVITE_SHARE_HINT, inviteEmailText, inviteReturnPath, referralUrl } from "@/features/auth-social/invites/shared";
import { createClient, getSignedInUser } from "@/lib/supabase/server";
import { button, PAGE_TITLE } from "@/lib/ui";

export const metadata: Metadata = { title: "Invite friends · Slopkins" };

export default function InvitePage({ searchParams }: PageProps<"/invite">) {
  return (
    <Suspense>
      <Invite searchParams={searchParams} />
    </Suspense>
  );
}

async function Invite({ searchParams }: Pick<PageProps<"/invite">, "searchParams">) {
  await connection();
  const supabase = await createClient();
  const { data: { user } } = await getSignedInUser(supabase);
  if (!user) redirect(loginPath("/invite"));

  const { from } = await searchParams;
  const { data: profile } = await supabase.from("profiles").select("referral_code, display_name, username").eq("id", user.id).single();
  const emailConfig = getInviteEmailConfig();
  return (
    <section className="winter-flush mx-auto max-w-md pt-9 md:mx-0 md:pt-0">
      <h1 className={PAGE_TITLE}>Invite friends</h1>
      <p className="mt-3 max-w-sm text-gray-600">{INVITE_SHARE_HINT}</p>
      {profile?.referral_code ? (
        <InviteLinkActions appUrl={getInviteAppUrl()} referralCode={profile.referral_code} />
      ) : <p className="mt-4 text-sm" role="status">Your invite link is unavailable. Try refreshing.</p>}
      {emailConfig && profile?.referral_code && (
        <InviteEmailForm preview={inviteEmailText(
          profile.display_name || profile.username,
          referralUrl(emailConfig.appUrl, profile.referral_code),
        )} />
      )}
      <div className="mt-4 border-t border-gray-200 pt-4">
        <Link href={inviteReturnPath(from)} replace className={button("ghost", { size: "sm" })}>
          Done
        </Link>
      </div>
    </section>
  );
}
