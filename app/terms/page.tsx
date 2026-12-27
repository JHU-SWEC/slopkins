import type { Metadata } from "next";
import Link from "next/link";
import { ContactLink, LegalPage, Section } from "../legal-page";

export const metadata: Metadata = {
  title: "Terms of Use · Slopkins",
  description: "The rules for using Slopkins, on the website and in the app.",
};

const UPDATED = "December 27, 2026";

export default function TermsOfUse() {
  return (
    <LegalPage title="Terms of Use" updated={UPDATED}>
      <Section title="The short version">
        <p>
          Slopkins is a free app made by Johns Hopkins students. Be decent to each other, post your own food, and
          don&apos;t rely on it for allergies. By using Slopkins, on the website or in the app, you agree to these terms
          and to our <Link href="/privacy" className="underline underline-offset-2">privacy policy</Link>.
        </p>
      </Section>

      <Section title="Who can use it">
        <p>
          Slopkins is for college students. You must be at least 13. It isn&apos;t an official Johns Hopkins University
          or Hopkins Dining service.
        </p>
        <p className="mt-3">
          One account per person. Don&apos;t use someone else&apos;s account; what happens on yours is up to you.
        </p>
      </Section>

      <Section title="What you can't post">
        <p>
          There is no tolerance here for objectionable content or for people who abuse others. Don&apos;t post, in a
          photo, post, caption, comment or profile:
        </p>
        <ul className="mt-3 list-disc space-y-2 pl-5">
          <li>Bullying, harassment or threats, including toward dining staff.</li>
          <li>Hate speech or slurs.</li>
          <li>Nudity or sexual content.</li>
          <li>Violence, or anything illegal.</li>
          <li>Spam, ads, or anything posted by a script or bot.</li>
          <li>Anything false that&apos;s meant to mislead, like a fake raw meat report.</li>
          <li>Someone else&apos;s private information, or a photo of a person who doesn&apos;t want it shared.</li>
          <li>Anything that pretends to be another person, the university or Hopkins Dining.</li>
        </ul>
      </Section>

      <Section title="Reporting and blocking">
        <p>
          Report a post, comment or profile, or block a person, from its ⋯ menu. The Slopkins team reads reports,
          usually within a day, and can remove content and close accounts that break these rules, without warning when
          it&apos;s serious. Some words are refused automatically.
        </p>
      </Section>

      <Section title="What you post is yours">
        <p>
          You keep your photos and words. By posting them you let Slopkins store them and show them to other people, on
          the website and in the app, for as long as they&apos;re up. Only post photos you took or have the right to
          share. Most of what you post is public; the{" "}
          <Link href="/privacy" className="underline underline-offset-2">privacy policy</Link> says what.
        </p>
      </Section>

      <Section title="Menus, nutrition and allergies">
        <p>
          Menus, nutrition and tags like &ldquo;Contains Milk&rdquo; come from the dining halls and can be wrong or out
          of date. <b>If you have an allergy or a medical diet, ask the dining staff.</b> Raw meat alerts come from
          other students and aren&apos;t checked.
        </p>
      </Section>

      <Section title="No promises">
        <p>
          Slopkins is a student project, offered as it is. It may have mistakes, change, or stop working. As far as the
          law allows, the people who make it aren&apos;t responsible for losses that come from using it.
        </p>
      </Section>

      <Section title="Leaving, changes and questions">
        <p>
          You can stop using Slopkins at any time. If we change these terms, we&apos;ll update the date at the top;
          using Slopkins after that means you accept the change.
          Questions, or something we should take down? Email <ContactLink />.
        </p>
      </Section>
    </LegalPage>
  );
}
