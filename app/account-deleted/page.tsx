import type { Metadata } from "next";
import Link from "next/link";
import { button } from "@/lib/ui";

export const metadata: Metadata = { title: "Account deleted · Slopkins", robots: { index: false } };

// Where the website lands after /profile/delete.
export default function AccountDeleted() {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-xs flex-col items-center justify-center px-6 text-center text-foreground">
      <h1 className="font-serif text-3xl">Account deleted</h1>
      <p className="mt-4 text-[15px] text-gray-500">
        Your account and everything in it are gone. The menus are still here whenever you want them.
      </p>
      <Link href="/dining" className={`mt-8 ${button("primary")}`}>Browse the menus</Link>
    </main>
  );
}
