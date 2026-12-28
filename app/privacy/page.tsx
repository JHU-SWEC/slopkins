import type { Metadata } from "next";
import Link from "next/link";
import { ContactLink, LegalPage, Section } from "../legal-page";

export const metadata: Metadata = {
  title: "Privacy Policy · Slopkins",
  description: "What Slopkins collects, what's public, and how to delete your data.",
};

// Where people (and Google's brand verification) read what we collect and why.
// Linked from the home page. Keep it in step with the app: when a feature starts
// storing something new, add it here and update the date.
const UPDATED = "December 28, 2026";

export default function PrivacyPolicy() {
  return (
    <LegalPage title="Privacy Policy" updated={UPDATED}>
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
            <b>From Sign in with Apple:</b> your name and email address. If you choose to hide your email, we only get
            the private address Apple makes for you.
          </li>
          <li>
            <b>In the iPhone app, if you turn on notifications:</b> a code that lets us send them to your phone, and
            which kinds you want. Logging out on that phone deletes its code. The app asks for your camera only when you
            take a photo, removes location data from photos before uploading them, and doesn&apos;t track you across
            other apps or websites.
          </li>
          <li>
            <b>Your profile:</b> your username, display name, profile photo, and the dining halls you&apos;ve marked as
            visited or want to try. Your grade, major and bio too, if you add them.
          </li>
          <li>
            <b>What you post and do:</b> the meals you log (dishes, photos, captions, ratings and rankings), text posts, comments,
            likes, @mentions, who you follow, and the dishes you save to Want to Try or Favorites.
          </li>
          <li>
            <b>Raw meat reports:</b> the dish, dining hall and day you reported.
          </li>
          <li>
            <b>Blocks and reports:</b> who you block, and the posts, comments or profiles you report, with the reason
            and any details you add. Each report keeps a copy of the text you reported and whose it was. Only the Slopkins
            team sees reports, which also reach the team&apos;s email inbox. The person you report or block isn&apos;t told.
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
            <b>Feedback:</b> what you write in &ldquo;Send feedback&rdquo;, the page you sent it from, and your account
            if you&apos;re signed in. Only the Slopkins team reads it.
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
            <b>Google and Apple:</b> sign you in. Apple also delivers notifications to iPhones and runs the App Store,
            which can send us crash reports if you share them with app developers.
          </li>
          <li>
            <b>Expo:</b> passes notifications to Apple (who did what, and the start of a comment) and delivers updates
            to the iPhone app.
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
          <li>Choose which notifications the iPhone app sends, or turn them all off, in its settings.</li>
          <li>Undo a raw meat report on the same day.</li>
          <li>Block someone, or report a post, comment or profile, from its ⋯ menu.</li>
          <li>Turn off &ldquo;Share scan data for model improvement&rdquo; in the settings menu. Doing so also deletes the scan data saved before.</li>
          <li>
            Delete your account and everything in it from{" "}
            <Link href="/profile/delete" className="underline underline-offset-2">Edit profile → Delete account</Link>, or in the iPhone app under Settings → Delete account.
            It happens right away and can&apos;t be undone. Feedback and reports you sent stay, without your name, and the
            team&apos;s email inbox keeps copies of reports. Reports other people made about your posts, comments or profile
            also stay, with your username and a copy of the reported text (not photos), so the team can finish reviewing
            them. If you can&apos;t sign in, email us at{" "}
            <ContactLink />.
          </li>
          <li>
            A post, comment or photo you delete disappears from Slopkins right away. We delete the photo file at the
            first weekly cleanup after 30 days, so within 37 days. The rest of a deleted post stays in our database, hidden, until you delete your account.
          </li>
        </ul>
      </Section>

      <Section title="Age">
        <p>Slopkins is for college students. It isn&apos;t meant for anyone under 13.</p>
      </Section>

      <Section title="Changes and questions">
        <p>
          The rules for using Slopkins are in the{" "}
          <Link href="/terms" className="underline underline-offset-2">terms of use</Link>. If we change this policy,
          we&apos;ll update the date at the top. Questions? Email{" "}
          <ContactLink />
          .
        </p>
      </Section>
    </LegalPage>
  );
}
