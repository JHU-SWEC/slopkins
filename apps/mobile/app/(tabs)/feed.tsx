import { router } from "expo-router";
import { PostList } from "@/components/post/post-list";
import { Empty } from "@/components/ui";
import { useViewerId } from "@/lib/session";

// Meals logged by you and the people you follow.
export default function Home() {
  const viewer = useViewerId();
  if (!viewer) {
    return (
      <Empty action="Log in" onAction={() => router.push("/sign-in?back=1")}>Log in to see what your friends are eating.</Empty>
    );
  }
  return (
    <PostList
      key={viewer}
      target="feed"
      empty={
        <Empty action="Find people to follow" onAction={() => router.navigate("/explore")}>
          Your feed is empty. Follow friends to see what they&apos;re eating, or rate a plate from the menus.
        </Empty>
      }
    />
  );
}
