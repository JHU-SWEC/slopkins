import type { ApiConfig } from "@slopkins/core/api/types";
import { publicJson } from "@/lib/api";

// The oldest app version that still works. Raise it only after a newer version
// has been in the App Store for a while: older ones stop at `message`.
const config: ApiConfig = {
  minimumVersion: "1.0.0",
  message: "This version of Slopkins is too old. Update it in the App Store to keep going.",
};

// GET /api/v1/config
export function GET() {
  return publicJson(config);
}
