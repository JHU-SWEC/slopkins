import { connection } from "next/server";
import type { ApiHalls } from "@slopkins/core/api/types";
import { hallStatus } from "@/features/dining/hall-status";
import { topPicks } from "@/features/dining/serving-now";
import { guarded, publicJson } from "@/lib/api";
import { halls } from "@slopkins/core/halls";
import { createPublicClient } from "@/lib/supabase/token";

// GET /api/v1/halls: each hall's status now and its top dish.
export async function GET(request: Request) {
  await connection();
  return guarded(request, async () => {
    const supabase = createPublicClient();
    const rows = await Promise.all(
      halls.map(async (hall) => {
        const [{ open, status }, top] = await Promise.all([
          hallStatus(hall),
          topPicks(hall, 1, supabase).catch(() => null),
        ]);
        return { slug: hall.slug, name: hall.name, open, status, top: top ? { label: top.label, ...top.picks[0] } : null };
      }),
    );
    return publicJson({ halls: rows } satisfies ApiHalls);
  });
}
