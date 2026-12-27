import { Stack, useLocalSearchParams } from "expo-router";
import { ProfileView } from "@/components/profile/profile-view";

export default function UserProfile() {
  const username = useLocalSearchParams<{ username: string }>().username.toLowerCase();
  return (
    <>
      <Stack.Screen options={{ title: `@${username}` }} />
      <ProfileView key={username} by={{ username }} />
    </>
  );
}
