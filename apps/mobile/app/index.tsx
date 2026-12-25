import { Redirect } from "expo-router";
import { useSession } from "@/lib/session";

export default function Start() {
  return <Redirect href={useSession().status === "in" ? "/feed" : "/sign-in"} />;
}
