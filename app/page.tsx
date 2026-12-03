import Link from "next/link";
import { GoogleSignInButton } from "@/features/auth-social/google-sign-in-button";
import { Logo } from "./(app)/logo";

// The front door (and /login): the logo, one line, sign in. Nothing else.
export default function SignIn() {
  return (
    <div className="flex min-h-dvh items-center bg-background text-foreground">
      <main className="mx-auto w-full max-w-xs px-6 py-12 text-center">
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
    </div>
  );
}
