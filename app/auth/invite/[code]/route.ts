import { NextResponse, type NextRequest } from "next/server";
import { REFERRAL_COOKIE } from "@/features/auth-social/invites/shared";
import { validReferralCode } from "@slopkins/core/invites/code";

export async function GET(_request: NextRequest, { params }: RouteContext<"/auth/invite/[code]">) {
  const { code } = await params;
  const response = new NextResponse(null, {
    status: 307,
    headers: { Location: "/login", "Cache-Control": "private, no-store" },
  });
  if (validReferralCode(code)) {
    response.cookies.set(REFERRAL_COOKIE, code, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 60 * 60 * 24 * 7,
    });
  }
  return response;
}
