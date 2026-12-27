import type { Metadata } from "next";
import Link from "next/link";
import { Logo } from "../(app)/logo";

export const metadata: Metadata = {
  title: "Privacy Policy · Slopkins",
  description: "What Slopkins collects, what's public, and how to delete your data.",
};

// Where people (and Google's brand verification) read what we collect and why.
// Linked from the home page. Keep it in step with the app: when a feature starts
// storing something new, add it here and update the date.
const UPDATED = "December 27, 2026";
// Where privacy questions and account deletion requests go.
const CONTACT_EMAIL = "jhuswec@gmail.com";

export default function PrivacyPolicy() {
  return (
    <main className="mx-auto w-full max-w-2xl px-6 py-12 text-[15px] leading-relaxed text-foreground">
      <Link href="/" aria-label="Slopkins home" className="inline-block">
        <Logo className="h-12" />
      </Link>
      <h1 className="mt-8 font-serif text-3xl">Privacy Policy</h1>
      <p className="mt-2 text-gray-500">Last updated {UPDATED}</p>

      <Section title="Who we are">
        <p>
          Slopkins is a free app for Johns Hopkins students to rate dining hall meals, check today&apos;s menus, and
          see what friends are eating. It&apos;s made by students and is not an official Johns Hopkins University or
          Hopkins Dining service.
        </p>
      </Section>

      <Section title="What we collect">
        <ul className="list-disc space-y-2 pl-5">
          <li>
            <b>From Google sign-in:</b> your name, email address and profile picture. We never see your Google
            password.
          </li>
          <li>
            <b>Your profile:</b> your username, display name, profile photo, and the dining halls you&apos;ve marked as
            visited or want to try. If you add them, your grade, major and bio.
          </li>
          <li>
            <b>What you post and do:</b> the meals you log (dishes, photos, captions, ratings and rankings), comments,
            likes, @mentions, who you follow, and the dishes you save to Want to Try or Favorites.
          </li>
          <li>
            <b>Raw meat reports:</b> the dish, dining hall and day you reported.
          </li>
          <li>
            <b>Blocks and reports:</b> who you block, and the posts, comments or profiles you report, with the reason
            and any details you add. Only the Slopkins team sees reports, and the person you report or block isn&apos;t
            told.
          </li>
          <li>
            <b>Plate scanner:</b> the scanner runs in your browser, and it doesn&apos;t upload your photo. We save which
            dishes it suggested and which ones you picked, so we can measure how accurate it is. If &ldquo;Share scan
            data for model improvement&rdquo; is on (it is unless you turn it off), we also save a short list of
            numbers that describes the scan. It isn&apos;t the photo, and the photo can&apos;t be rebuilt from it.
          </li>
          <li>
            <b>Friend invites by email:</b> we send the invite for you. We don&apos;t keep your friend&apos;s email
            address, only a scrambled code made from it, so the same person isn&apos;t emailed over and over.
          </li>
          <li>
            <b>Feedback:</b> what you write in &ldquo;Send feedback&rdquo;, the page you sent it from, and your
            account if you&apos;re signed in. Only the Slopkins team reads it.
          </li>
          <li>
            <b>Cookies and browser storage:</b> to keep you signed in and to remember settings like dark mode.
          </li>
        </ul>
      </Section>

      <Section title="What other people can see">
        <p>
          Slopkins is social, so most of what you share is public, including to people who aren&apos;t signed in:
          your username, display name, profile photo, grade, major and bio, the meals you post (with their photos, captions and
          ratings), your comments and likes, your rankings, your Want to Try list, the dining halls on your profile, and
          who you follow.
        </p>
        <p className="mt-3">
          Your Favorites are private. Your email address is never shown. Raw meat reports are shown only as a count (&ldquo;3 reports&rdquo;),
          never with your name.
        </p>
      </Section>

      <Section title="How we use it">
        <ul className="list-disc space-y-2 pl-5">
          <li>To run the app: your profile, your feed, notifications, and your ranked lists.</li>
          <li>To calculate the community scores and alerts everyone sees on the menus.</li>
          <li>To improve features like the plate scanner.</li>
        </ul>
        <p className="mt-3">We don&apos;t show ads, and we don&apos;t sell your information.</p>
      </Section>

      <Section title="Services that handle your data for us">
        <ul className="list-disc space-y-2 pl-5">
          <li>
            <b>Supabase:</b> stores the database and photos and runs sign-in.
          </li>
          <li>
            <b>Vercel:</b> hosts the website.
          </li>
          <li>
            <b>Google:</b> signs you in.
          </li>
          <li>
            <b>Resend:</b> sends friend invite emails.
          </li>
        </ul>
        <p className="mt-3">
          Menus come from Hopkins Dining&apos;s public menus and contain no personal information.
        </p>
      </Section>

      <Section title="Your choices">
        <ul className="list-disc space-y-2 pl-5">
          <li>Edit your profile, or delete your posts, photos and comments, at any time.</li>
          <li>Undo a raw meat report on the same day.</li>
          <li>Block someone, or report a post, comment or profile, from its ⋯ menu.</li>
          <li>Turn off &ldquo;Share scan data for model improvement&rdquo; in the settings menu. Doing so also deletes the scan data saved before.</li>
          <li>
            To delete your account and everything in it, email us at{" "}
            <a href={`mailto:${CONTACT_EMAIL}`} className="underline underline-offset-2">
              {CONTACT_EMAIL}
            </a>{" "}
            from the email address you sign in with. A deleted post disappears from Slopkins right away, but a copy
            stays in our database until your account is deleted.
          </li>
        </ul>
      </Section>

      <Section title="Age">
        <p>Slopkins is for college students. It isn&apos;t meant for anyone under 13.</p>
      </Section>

      <Section title="Changes and questions">
        <p>
          The rules for what you can post are in our{" "}
          <Link href="/terms" className="underline underline-offset-2">
            Terms of Use
          </Link>
          . If we change this policy, we&apos;ll update the date at the top. Questions? Email{" "}
          <a href={`mailto:${CONTACT_EMAIL}`} className="underline underline-offset-2">
            {CONTACT_EMAIL}
          </a>
          .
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
