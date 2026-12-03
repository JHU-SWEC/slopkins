import { NextResponse, type NextRequest } from "next/server";
import { LAST_HALL_COOKIE, logPath } from "@/app/(app)/dining/last-hall";
import { updateSession } from "@/lib/supabase/proxy";

export async function proxy(request: NextRequest) {
  const response = await updateSession(request);

  // The Log tab opens straight on a hall's menu: the one you used last.
  if (request.nextUrl.pathname === "/dining" && !response.headers.has("location")) {
    const url = request.nextUrl.clone();
    url.pathname = logPath(request.cookies.get(LAST_HALL_COOKIE)?.value);
    const redirect = NextResponse.redirect(url);
    // Keep any refreshed login cookies.
    response.cookies.getAll().forEach((cookie) => redirect.cookies.set(cookie));
    return redirect;
  }
  return response;
}

export const config = {
  matcher: [
    // Skip static files, images and the plate scanner's ONNX Runtime files.
    "/((?!_next/static|_next/image|ort/|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};
