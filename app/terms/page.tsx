import type { Metadata } from "next";
import Link from "next/link";
import { Logo } from "../(app)/logo";

export const metadata: Metadata = {
  title: "Terms of Use · Slopkins",
  description: "The rules for using Slopkins, and what you can and can't post.",
};

// The rules people agree to by using Slopkins. Linked from the home page and
// the privacy policy. App Store review needs terms that say objectionable
// content and abusive users aren't tolerated (guideline 1.2). Update the date
// when the rules change.
const UPDATED = "December 27, 2026";
// Same inbox as the privacy policy.
const CONTACT_EMAIL = "jhuswec@gmail.com";

export default function TermsOfUse() {
  const email = (
    <a href={`mailto:${CONTACT_EMAIL}`} className="underline underline-offset-2">
      {CONTACT_EMAIL}
    </a>
  );
  return (
    <main className="mx-auto w-full max-w-2xl px-6 py-12 text-[15px] leading-relaxed text-foreground">
      <Link href="/" aria-label="Slopkins home" className="inline-block">
        <Logo className="h-12" />
      </Link>
      <h1 className="mt-8 font-serif text-3xl">Terms of Use</h1>
      <p className="mt-2 text-gray-500">Last updated {UPDATED}</p>

      <Section title="The short version">
        <p>
          Be kind, post about food, and don&apos;t post anything you wouldn&apos;t want the whole campus to see.
          Menus and scores are a guide, not a promise: always check allergens with dining staff.
        </p>
      </Section>

      <Section title="Who we are">
        <p>
          Slopkins is a free app made by Johns Hopkins students. It isn&apos;t an official Johns Hopkins University
          or Hopkins Dining service. By using Slopkins, on the website or in an app, you agree to these terms and
          to our <Link href="/privacy" className="underline underline-offset-2">Privacy Policy</Link>. If you
          don&apos;t agree, please don&apos;t use it.
        </p>
      </Section>

      <Section title="Your account">
        <ul className="list-disc space-y-2 pl-5">
          <li>You need to be at least 13 to use Slopkins.</li>
          <li>One account per person. Don&apos;t pretend to be someone else or use someone else&apos;s account.</li>
          <li>You&apos;re responsible for what happens on your account.</li>
        </ul>
      </Section>

      <Section title="What you post">
        <p>
          You own what you post: your photos, captions, posts, comments and rankings. By posting, you let Slopkins
          store and show it to other people in the app and on the website, including people who aren&apos;t signed
          in, for as long as it&apos;s up. Only post photos you took or have the right to share.
        </p>
      </Section>

      <Section title="What's not allowed">
        <p>
          We don&apos;t tolerate objectionable content or abusive users. Don&apos;t post, comment or message
          anything that:
        </p>
        <ul className="mt-2 list-disc space-y-2 pl-5">
          <li>harasses, bullies, threatens or targets someone, including dining staff;</li>
          <li>is hateful toward people because of who they are;</li>
          <li>is sexual, violent or graphic;</li>
          <li>shares someone&apos;s private information, or photos of people who didn&apos;t agree to it;</li>
          <li>is spam, advertising, or made by a script or bot;</li>
          <li>is false in a way meant to mislead, like fake raw meat reports;</li>
          <li>breaks the law or the university&apos;s rules.</li>
        </ul>
      </Section>

      <Section title="How we enforce it">
        <ul className="list-disc space-y-2 pl-5">
          <li>Some words are blocked automatically in names, posts and comments.</li>
          <li>
            You can report a post, comment or profile, and block anyone, from its ⋯ menu. Blocking hides them from
            you and you from them.
          </li>
          <li>
            The Slopkins team reviews reports, usually within a day. We can remove content and suspend or delete
            accounts that break these rules, without warning when it&apos;s serious.
          </li>
        </ul>
      </Section>

      <Section title="Menus, scores and allergens">
        <p>
          Menus, hours, nutrition and allergen information come from Hopkins Dining&apos;s public menus and stores,
          and can be wrong, late or out of date. Scores and reports are other students&apos; opinions. Don&apos;t
          rely on Slopkins for allergies or dietary needs: always check with dining staff.
        </p>
      </Section>

      <Section title="No guarantees">
        <p>
          Slopkins is a student project, offered as it is and as available. It may change, break or shut down, and
          we may lose data. To the extent the law allows, the people who make Slopkins aren&apos;t liable for any
          harm that comes from using it.
        </p>
      </Section>

      <Section title="Leaving">
        <p>
          You can stop using Slopkins at any time. To delete your account and everything in it, email {email} from
          the address you sign in with.
        </p>
      </Section>

      <Section title="Changes and questions">
        <p>
          If we change these terms, we&apos;ll update the date at the top. Using Slopkins after a change means you
          accept it. Questions or a problem to report? Email {email}.
        </p>
      </Section>

      <p className="mt-12">
        <Link href="/" className="text-gray-500 transition hover:text-foreground">
          ← Back to Slopkins
        </Link>
      </p>
    </main>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mt-8">
      <h2 className="font-serif text-xl">{title}</h2>
      <div className="mt-2 text-gray-700 dark:text-white/80">{children}</div>
    </section>
  );
}
