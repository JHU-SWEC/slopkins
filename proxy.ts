import type { NextRequest } from "next/server";
import { updateSession } from "@/lib/supabase/proxy";

export async function proxy(request: NextRequest) {
  return updateSession(request);
}

export const config = {
  matcher: [
    // Skip static files, images, the plate scanner's ONNX Runtime files and
    // the API routes, which read a token from a header and never a cookie, and
    // the file Apple reads to open links in the app.
    "/((?!_next/static|_next/image|ort/|api/v1/|api/internal/|\\.well-known/|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};
