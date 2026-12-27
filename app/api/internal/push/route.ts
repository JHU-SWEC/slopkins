import { createHash, timingSafeEqual } from "node:crypto";
import { deliver } from "@/features/push/deliver";
import { guarded, readJson } from "@/lib/api";
import { createAdminClient } from "@/lib/supabase/admin";

// Called by the database (private.call_push_webhook) for each new notification.
// The address is public, so it needs the shared secret, and only the row's id
// is taken from the request: a forged call can't send made-up text.
export async function POST(request: Request) {
  const secret = process.env.PUSH_WEBHOOK_SECRET;
  if (!secret) return new Response("Not set up", { status: 503 });
  if (!same(request.headers.get("x-webhook-secret") ?? "", secret)) return new Response("No", { status: 401 });

  return guarded(request, async () => {
    const id = (await readJson(request))?.id;
    if (!Number.isSafeInteger(id)) return new Response("Bad id", { status: 400 });
    return Response.json({ result: await deliver(createAdminClient(), id as number) });
  });
}

/** Takes the same time however much of the secret is right. Hashing makes the lengths equal. */
function same(given: string, secret: string) {
  const hash = (text: string) => createHash("sha256").update(text).digest();
  return timingSafeEqual(hash(given), hash(secret));
}
