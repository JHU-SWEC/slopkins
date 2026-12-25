import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { BestRightNow } from "@/features/dining/best-right-now";
import { AppleSignInButton, GoogleSignInButton } from "@/features/auth-social/sign-in-buttons";
import { INVITE_DESCRIPTION } from "@/features/auth-social/invites/shared";
import { createClient } from "@/lib/supabase/server";
import { Logo } from "./(app)/logo";

// The front door (and /login): the logo, one line, sign in. The one extra is a
// live line at the bottom naming the best dish being served right now.
export default function SignIn() {
  return (
    <Suspense fallback={<div className="min-h-dvh" aria-busy="true" />}>
      <SignInContent />
    </Suspense>
  );
}

async function SignInContent() {
  // The home page doubles as the sign-in page. If this browser already has a
  // valid Supabase session cookie, skip the sign-in screen and open the feed.
  // Wait for the real request first: checking the session reads the clock.
  await connection();
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  if (data?.claims.sub) redirect("/feed");

  return (
    <div className="relative flex min-h-dvh items-center bg-background text-foreground">
      <main className="mx-auto w-full max-w-xs px-6 py-24 text-center">
        <h1>
          <Logo className="mx-auto h-24" />
          <span className="sr-only">Slopkins</span>
        </h1>
        {/* Names Slopkins in plain text: the logo is an image, and Google's brand
            verification checks that the home page shows the app's name. */}
        <p className="mt-5 text-[15px] text-gray-500">
          <span className="font-medium text-foreground">Slopkins</span> is a free app for Johns Hopkins students.{" "}
          {INVITE_DESCRIPTION}
        </p>

        <div className="mt-10 space-y-3">
          <GoogleSignInButton />
          {/* Only once Apple's sign-in for websites is set up (README). */}
          {process.env.APPLE_SERVICES_ID && <AppleSignInButton />}
        </div>
        <Link href="/dining" className="mt-5 inline-block text-[15px] text-gray-500 transition hover:text-foreground">
          Just browse the menus
        </Link>
      </main>

      <footer className="absolute inset-x-0 bottom-8 px-6 xl:bottom-4 text-center">
        <Suspense>
          <BestRightNow />
        </Suspense>
        <p className="mt-3">
          <Link href="/privacy" className="text-[13px] text-gray-400 transition hover:text-foreground">
            Privacy policy
          </Link>
          <span aria-hidden="true" className="mx-2 text-[13px] text-gray-400">·</span>
          <Link href="/terms" className="text-[13px] text-gray-400 transition hover:text-foreground">
            Terms
          </Link>
        </p>
      </footer>
    </div>
  );
}
