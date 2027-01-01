import type { Metadata } from "next";
import { cookies } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";
import { loginPath } from "@/features/auth-social/return-path";
import { connection } from "next/server";
import { Suspense } from "react";
import { stopDeletingAccount } from "@/features/auth-social/delete-account/actions";
import { ConfirmUsername, DeleteButton } from "@/features/auth-social/delete-account/delete-form";
import { signedInRecently } from "@/features/auth-social/delete-account/recent";
import { DELETE_ACCOUNT_COOKIE } from "@/features/auth-social/delete-account/shared";
import { getBasicProfile } from "@slopkins/core/profile/queries";
import { createClient } from "@/lib/supabase/server";
import { PAGE_TITLE } from "@/lib/ui";

export const metadata: Metadata = { title: "Delete account · Slopkins" };

// /profile/delete: what will be lost, then your username, then a fresh sign-in,
// then the button that deletes.
export default function DeleteAccountPage() {
  return (
    <div className="max-w-md">
      <h1 className={`mb-6 ${PAGE_TITLE}`}>Delete account</h1>
      <Suspense fallback={<div className="h-72 animate-pulse rounded-2xl bg-gray-100" />}>
        <DeleteAccount />
      </Suspense>
    </div>
  );
}

async function DeleteAccount() {
  await connection();
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect(loginPath("/profile/delete"));
  const [profile, { data: claims }, cookieStore] = await Promise.all([
    getBasicProfile(supabase, { id: user.id }), supabase.auth.getClaims(), cookies(),
  ]);
  if (!profile) return <p>Couldn&apos;t load your account. Try refreshing in a moment.</p>;

  const deleting = cookieStore.get(DELETE_ACCOUNT_COOKIE)?.value;
  if (deleting && deleting !== user.id) {
    return (
      <>
        <p>
          You signed in as <b>@{profile.username}</b>, which isn&apos;t the account you were deleting. Nothing was
          deleted.
        </p>
        <Cancel label="OK" />
      </>
    );
  }

  const ready = deleting === user.id && signedInRecently(claims?.claims);
  return (
    <>
      <p>
        This deletes <b>@{profile.username}</b> for good: your posts and photos, rankings, comments, likes, follows,
        saved dishes and profile. It can&apos;t be undone, and nobody can get it back for you.
      </p>
      <p className="mt-3 text-gray-500">
        Reports and feedback you sent stay with the Slopkins team, without your name on them.
      </p>
      {ready ? <DeleteButton /> : <ConfirmUsername username={profile.username} />}
      {ready ? <Cancel label="Keep my account" /> : (
        <Link href="/profile/edit" className="mt-5 inline-block text-[15px] text-gray-500 transition hover:text-foreground">
          Cancel
        </Link>
      )}
    </>
  );
}

function Cancel({ label }: { label: string }) {
  return (
    <form action={stopDeletingAccount}>
      <button type="submit" className="mt-5 text-[15px] text-gray-500 transition hover:text-foreground">{label}</button>
    </form>
  );
}
