import assert from "node:assert/strict";
import test from "node:test";
import { NextRequest } from "next/server";
import { GET } from "../../../app/auth/invite/[code]/route";
import { inviteEmailText, inviteReturnPath, normalizeInviteEmail, referralUrl, winterInvitesLeft } from "./shared";
import { validReferralCode } from "@slopkins/core/invites/code";

test("winter skin unlocks at three sends or referrals, or immediately for developers", () => {
  const progress = { is_developer: false, invite_emails_sent_count: 0, referral_count: 0 };
  assert.equal(winterInvitesLeft(progress), 3);
  assert.equal(winterInvitesLeft({ ...progress, invite_emails_sent_count: 2, referral_count: 2 }), 1);
  assert.equal(winterInvitesLeft({ ...progress, invite_emails_sent_count: 3 }), 0);
  assert.equal(winterInvitesLeft({ ...progress, referral_count: 3 }), 0);
  assert.equal(winterInvitesLeft({ ...progress, is_developer: true }), 0);
});

test("an email invite accepts one address and previews the credited signup link", () => {
  assert.equal(normalizeInviteEmail(" Friend+Dining@Example.edu "), "friend+dining@example.edu");
  for (const value of [null, new File([], "friend@example.edu"), "friend@example.edu,other@example.edu",
    "friend@example.edu\nBcc:other@example.edu", "friend..test@example.edu", "friend@-example.edu",
    `${"a".repeat(65)}@example.edu`]) {
    assert.equal(normalizeInviteEmail(value), null);
  }
  const url = referralUrl("https://slopkins.example", "13ff51e0-21db-4c78-9ca8-81cc4de517a2");
  assert.equal(url, "https://slopkins.example/auth/invite/13ff51e0-21db-4c78-9ca8-81cc4de517a2");
  assert.match(inviteEmailText("Alex", url), /^Alex invited you/);
  assert.ok(inviteEmailText("Alex", url).endsWith(url));
});

test("invite Done uses only the feed or the feed with Settings open", () => {
  assert.equal(inviteReturnPath("settings"), "/feed?settings=1");
  for (const from of [undefined, "feed", "//example.com", ["settings", "feed"]]) {
    assert.equal(inviteReturnPath(from), "/feed");
  }
});

test("only a valid referral code can be carried into onboarding", () => {
  const code = "13ff51e0-21db-4c78-9ca8-81cc4de517a2";
  assert.equal(validReferralCode(code), true);
  for (const value of [undefined, "", `${code}/login`, `${code}\n`, "someone@example.test"]) {
    assert.equal(validReferralCode(value), false);
  }
});

test("an invite link redirects to login and saves the referral for onboarding", async () => {
  const code = "13ff51e0-21db-4c78-9ca8-81cc4de517a2";
  const request = new NextRequest(`https://slopkins.example/auth/invite/${code}`);
  const response = await GET(request, { params: Promise.resolve({ code }) });
  assert.equal(response.status, 307);
  assert.equal(response.headers.get("location"), "/login");
  const cookie = response.cookies.get("slopkins_referral");
  assert.ok(cookie);
  assert.equal(cookie.value, code);
  assert.equal(cookie.httpOnly, true);
  assert.equal(cookie.sameSite, "lax");
});
