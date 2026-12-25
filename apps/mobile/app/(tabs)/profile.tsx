import { router } from "expo-router";
import { ProfileView } from "@/components/profile/profile-view";
import { Empty } from "@/components/ui";
import { useViewerId } from "@/lib/session";

export default function MyProfile() {
  const viewer = useViewerId();
  if (!viewer) {
    return <Empty action="Log in" onAction={() => router.push("/sign-in?back=1")}>Log in to rank plates and build your profile.</Empty>;
  }
  return <ProfileView by={{ id: viewer }} />;
}
