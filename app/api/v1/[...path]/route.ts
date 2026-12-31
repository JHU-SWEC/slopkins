import { connection } from "next/server";
import { apiError, fail } from "@/lib/api";

// Any /api/v1 path that isn't a route: a JSON 404 in the usual shape instead of
// Next's HTML page, so the app can always read the answer. Real routes win
// (Next matches them before a catch-all). A real route called with a method
// it doesn't have still gets Next's 405.
async function notFound() {
  await connection(); // never prerendered
  return apiError(fail("not_found", "There's no such API route. Update the app if this keeps happening."));
}

export { notFound as DELETE, notFound as GET, notFound as PATCH, notFound as POST, notFound as PUT };
