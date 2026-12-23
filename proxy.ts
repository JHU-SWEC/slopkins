import type { NextRequest } from "next/server";
import { updateSession } from "@/lib/supabase/proxy";

export async function proxy(request: NextRequest) {
  return updateSession(request);
}

export const config = {
  matcher: [
    // Skip static files, images, the plate scanner's ONNX Runtime files and
    // the app's API, which reads a token from a header and never a cookie.
    "/((?!_next/static|_next/image|ort/|api/v1/|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};
