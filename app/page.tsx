import Link from "next/link";
import { Suspense } from "react";
import { BestRightNow } from "@/features/dining/best-right-now";
import { GoogleSignInButton } from "@/features/auth-social/google-sign-in-button";
import { Logo } from "./(app)/logo";

// The front door (and /login): the logo, one line, sign in. The one extra is a
// live line at the bottom naming the best dish being served right now.
export default function SignIn() {
  return (
    <div className="relative flex min-h-dvh items-center bg-background text-foreground">
      <main className="mx-auto w-full max-w-xs px-6 py-24 text-center">
        <h1>
          <Logo className="mx-auto h-24" />
          <span className="sr-only">Slopkins</span>
        </h1>
        <p className="mt-5 text-[15px] text-gray-500">Rank the food at Hopkins dining halls.</p>

        <div className="mt-10">
          <GoogleSignInButton />
        </div>
        <Link href="/dining" className="mt-5 inline-block text-[15px] text-gray-500 transition hover:text-foreground">
          Just browse the menus
        </Link>
      </main>

      <footer className="absolute inset-x-0 bottom-8 px-6 xl:bottom-4 text-center">
        <Suspense>
          <BestRightNow />
        </Suspense>
      </footer>
    </div>
  );
}
