import { connection, type NextRequest } from "next/server";
import type { ApiDish } from "@slopkins/core/api/types";
import { readDishDetails } from "@/features/dining/dish-details";
import { apiError, asUser, privateJson } from "@/lib/api";

// GET /api/v1/halls/<hall>/dishes/<food id>?date=YYYY-MM-DD
// One dish's ingredients, which the menu leaves out.
export async function GET(request: NextRequest, { params }: RouteContext<"/api/v1/halls/[slug]/dishes/[foodId]">) {
  await connection();
  return asUser(request, async () => {
    const { slug, foodId } = await params;
    const result = await readDishDetails(slug, request.nextUrl.searchParams.get("date"), foodId);
    return "error" in result ? apiError(result) : privateJson(result satisfies ApiDish);
  });
}
