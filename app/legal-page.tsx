import Link from "next/link";
import { Logo } from "./(app)/logo";

/** Where questions, privacy requests and complaints go. */
export const CONTACT_EMAIL = "jhuswec@gmail.com";

/** The shell of the privacy policy and the terms: logo, title, date, sections. */
export function LegalPage({ title, updated, children }: { title: string; updated: string; children: React.ReactNode }) {
  return (
    <main className="mx-auto w-full max-w-2xl px-6 py-12 text-[15px] leading-relaxed text-foreground">
      <Link href="/" aria-label="Slopkins home" className="inline-block">
        <Logo className="h-12" />
      </Link>
      <h1 className="mt-8 font-serif text-3xl">{title}</h1>
      <p className="mt-2 text-gray-500">Last updated {updated}</p>
      {children}
      <p className="mt-12">
        <Link href="/" className="text-gray-500 transition hover:text-foreground">
          ← Back to Slopkins
        </Link>
      </p>
    </main>
  );
}

export function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mt-8">
      <h2 className="font-serif text-xl">{title}</h2>
      <div className="mt-2 text-gray-700 dark:text-white/80">{children}</div>
    </section>
  );
}

export function ContactLink() {
  return (
    <a href={`mailto:${CONTACT_EMAIL}`} className="underline underline-offset-2">
      {CONTACT_EMAIL}
    </a>
  );
}
