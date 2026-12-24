import type { SupabaseClient } from "@supabase/supabase-js";
import { connection } from "next/server";
import { PaginationError } from "@slopkins/core/pagination";
import { createClient, getSignedInUser } from "./supabase/server";

function json(body: unknown, status = 200) {
  return Response.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
}

/**
 * A GET route for the website's own lists: works out who's asking, and sends
 * what `load` returns as JSON. Throw a PaginationError to refuse; anything
 * else that goes wrong is logged and becomes a 503, which the list can retry.
 */
export async function listRoute(
  request: Request,
  load: (asked: { supabase: SupabaseClient; userId: string | null; query: URLSearchParams }) => Promise<unknown>,
) {
  await connection();
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await getSignedInUser(supabase);
    return json(await load({ supabase, userId: user?.id ?? null, query: new URL(request.url).searchParams }));
  } catch (error) {
    if (error instanceof PaginationError) return json({ error: error.message }, error.status);
    console.error("[pagination]", error);
    return json({ error: "Couldn't load this list. Try again." }, 503);
  }
}
