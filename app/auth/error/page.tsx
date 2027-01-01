import Link from "next/link";
import { Suspense } from "react";
import { loginPath, safeReturnPath } from "@/features/auth-social/return-path";
import { button } from "@/lib/ui";

// Where /auth/callback sends people if Google sign-in didn't finish.
export default function AuthErrorPage({ searchParams }: PageProps<"/auth/error">) {
  return (
    <main className="flex flex-1 items-center justify-center bg-spirit-blue px-4 py-16 text-heritage-blue dark:bg-heritage-blue dark:text-white">
      <div className="w-full max-w-sm rounded-2xl border-t-8 border-heritage-blue bg-white p-8 shadow-xl shadow-heritage-blue/30 dark:border-spirit-blue dark:shadow-black/40">
        <h1 className="text-2xl font-bold">Sign-in didn&apos;t finish</h1>
        <p className="mt-2 text-heritage-blue/80 dark:text-white/70">
          You may have closed the Google or Apple window, or the link expired. Give it another try.
        </p>
        <Suspense fallback={<BackToLogIn href="/login" />}>
          <BackToLogInFrom searchParams={searchParams} />
        </Suspense>
      </div>
    </main>
  );
}

async function BackToLogInFrom({ searchParams }: Pick<PageProps<"/auth/error">, "searchParams">) {
  return <BackToLogIn href={loginPath(safeReturnPath((await searchParams).next) ?? "/")} />;
}

function BackToLogIn({ href }: { href: string }) {
  return (
    <Link href={href} className={`mt-6 ${button("primary", { full: true })}`}>
      Back to log in
    </Link>
  );
}
