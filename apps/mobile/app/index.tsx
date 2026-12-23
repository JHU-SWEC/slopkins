import { Redirect } from "expo-router";
import { useSession } from "@/lib/session";

// Signed in: the feed. Signed out: sign in, where "Just browse the menus" skips it.
export default function Start() {
  return <Redirect href={useSession().status === "in" ? "/feed" : "/dining"} />;
}
