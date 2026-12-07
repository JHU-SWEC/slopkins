# Slopkins friend invites

**Status** Revised design draft · December 5, 2026

Let Slopkins members invite friends to discover dining hall dishes, log meals, and see what their friends are enjoying. Ship a reusable invite link first. Add email as a secondary option once delivery controls are ready.

## Entry points and navigation

| Entry point | Behavior | Where Done returns |
| --- | --- | --- |
| New member completes `/welcome` | **Continue** saves the profile and opens `/feed`. Show a dismissible **Invite friends** prompt on the first feed visit after successful setup. Opening it takes the member to `/invite`. | Feed |
| Signed-in member opens Settings | **Invite friends** opens the same `/invite` screen. | Settings |
| Signed-in member opens `/invite` directly | Open the invite screen with a feed fallback. | Feed |

Dismissing the feed prompt keeps the member on the feed and hides the prompt on future visits. Settings provides ongoing access. After saving the profile, replace the welcome history entry so browser Back skips the completed form. Use the two known in-app return destinations for **Done** and send signed-out visitors to sign-in. Sending an email requires an explicit **Send invite** action.

## Share the link

Use the canonical Slopkins origin for native shares, copied links, and invitation emails. The reusable `/auth/invite/<code>` link redirects to `/login` and carries the inviter’s referral code through onboarding. Five completed referrals unlock a profile skin. The link contains no recipient identifier. The native share title is **Join me on Slopkins**.

| Capability or outcome | UI behavior |
| --- | --- |
| Native sharing is available | Lead with **Share invite link** and keep **Copy link** visible. Open the device share sheet from a direct tap. |
| Native sharing is unavailable | Lead with **Copy link**. |
| Member dismisses the share sheet | Stay on the invite screen and return focus to **Share invite link** quietly. |
| Native sharing fails | Show “Couldn’t open sharing. You can still copy the link.” Keep **Copy link** available. |
| Copy succeeds | Show “Link copied” and announce it through a screen-reader status region. |
| Copy fails | Reveal a selectable URL and show “Select the link and copy it manually.” Make the field keyboard accessible. |

Use device capability to choose the primary action. Members can share through the apps their device offers or paste the copied link into a conversation.

## Recipient experience

Give `/login` a short explanation of Slopkins and a clear **Continue with Google** button. Suggested copy is “See what friends are eating, rate dining hall meals, and find something new to try.” Use app-focused page title and preview copy so the link still makes sense when recipients forward it. Successful sign-in follows the existing flow. New members complete `/welcome`, and returning members go to the feed. Verify the flow from common in-app browsers.

## Email invites

Once enabled, show **Send an email invite** below the link actions. Accept one address per send. Label the recipient field and preview the email so the sender can see the invitation text, the display name shown to the recipient, and where the link goes. Send using the app’s verified sender domain. After the provider accepts the message, show the neutral confirmation **Invite sent**. Keep the typed address after a correctable error. For an ambiguous timeout, say delivery could not be confirmed and avoid an automatic resend.

Reuse the Resend delivery code referenced in the original draft (`feat/friendrec`, commit `939ae03`) where it fits. Move delivery out of the prototype’s `complete_welcome` batch into a dedicated authenticated server action. Validate the recipient server-side, use a stable idempotency key for each logical send, and enforce configurable sender and recipient limits atomically before calling the provider. Handle suppression with a generic response that avoids disclosing account membership. Keep recipient addresses out of analytics, application logs, and browser-readable invite records. Retain only what delivery, duplicate prevention, and suppression require.

Apply the referral and email migrations before setting these server-side variables.

| Variable | Value |
| --- | --- |
| `SLOPKINS_APP_URL` | Canonical HTTPS origin |
| `SUPABASE_SECRET_KEY` | Server-side Supabase key |
| `RESEND_API_KEY` | Resend sending key |
| `FRIEND_INVITE_FROM` | Sender address on a verified Resend domain |
| `FRIEND_INVITE_HASH_KEY` | Stable random secret shared across instances for recipient digests |
| `FRIEND_INVITE_SENDER_DAILY_LIMIT` and `FRIEND_INVITE_RECIPIENT_DAILY_LIMIT` | Positive integer attempt limits per sender and per normalized recipient over a rolling 24 hours |

The email form appears on `/invite` when all values are present and valid. The private ledger records one attempt per sender and recipient in a rolling 24-hour window, including provider failures, and an hourly job deletes expired attempts. Provider suppression stays with Resend. The rollout branch uses `20261206115900` for referral credit, followed by `20261206120000` for email delivery limits. Before applying either migration, check the target history for the prototype `20261201012240` and the local draft `20261205120000`. If the draft referral schema is already present, reconcile its migration version before applying the rollout branch. Keep prototype batches until their retention has been agreed.

## Rollout and acceptance criteria

1. **Link sharing.** Verify that successful onboarding lands on the feed, the first-feed prompt can be dismissed, and Settings still opens invites. Check each **Done** destination and browser Back after onboarding. Test native share, share cancellation and failure, clipboard success and denial, keyboard navigation, and screen-reader status announcements.
2. **Recipient sign-in.** Open a forwarded invite from a normal browser and a messaging app’s in-app browser. Check the preview, Google sign-in, welcome for a new member, and feed access for a returning member.
3. **Email.** Verify the sender domain and configure limits before enabling email. Check preview accuracy, invalid input, signed-out requests, concurrent duplicates, suppression, provider failure, and ambiguous timeouts. Verify that email outcomes have no effect on profile setup.
4. **Migration.** Before changing the prototype schema, verify whether its migration ran in any target environment. Where it ran, use a follow-up migration and handle saved batches according to the agreed retention policy.
