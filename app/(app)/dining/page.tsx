import { redirect } from "next/navigation";
import { logPath } from "./last-hall";

// proxy.ts sends /dining to your last hall before this renders. This is the
// fallback if it ever doesn't: the first hall.
export default function Dining() {
  redirect(logPath(undefined));
}
