import { appPath } from "@slopkins/core/links";
import { useQueryClient } from "@tanstack/react-query";
import * as Notifications from "expo-notifications";
import { router, usePathname, type Href } from "expo-router";
import { useEffect } from "react";
import { registerPhone, silenceIfLeftOver, usePushPermission } from "@/lib/push";
import { useSession } from "@/lib/session";

// With the app open, a push still slides in, without a sound.
Notifications.setNotificationHandler({
  handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: false, shouldSetBadge: false }),
});

/** Keeps the server's idea of whose phone this is right, and opens what you tap. Draws nothing. */
export function PushListener() {
  const { status, user } = useSession();
  const { data: permission } = usePushPermission();
  const queries = useQueryClient();
  const viewer = user?.id;

  useEffect(() => {
    if (status === "out") void silenceIfLeftOver();
  }, [status]);

  useEffect(() => {
    if (!viewer || permission !== "on") return;
    void registerPhone();
    // Apple can give the phone a new address while the app is open.
    const listener = Notifications.addPushTokenListener(() => void registerPhone());
    return () => listener.remove();
  }, [viewer, permission]);

  useEffect(() => {
    const listener = Notifications.addNotificationReceivedListener(() => {
      void queries.invalidateQueries({ queryKey: ["unread"] });
      void queries.invalidateQueries({ queryKey: ["activity"] });
    });
    return () => listener.remove();
  }, [queries]);

  // Also covers the tap that started the app: wait until the first screen has
  // moved on from "/", or it would replace the one opened here.
  const tapped = Notifications.useLastNotificationResponse();
  const started = usePathname() !== "/";
  useEffect(() => {
    if (!tapped || !started) return;
    Notifications.clearLastNotificationResponse();
    const path = tapped.notification.request.content.data?.path;
    const screen = typeof path === "string" ? appPath(path) : null;
    router.push((screen ?? "/activity") as Href);
  }, [tapped, started]);

  return null;
}
