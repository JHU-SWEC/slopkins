import { Linking, View } from "react-native";
import { SITE_URL } from "@/lib/env";
import { APP_NAME } from "@/lib/config";
import { useColors } from "@/lib/theme";
import { Logo } from "./logo";
import { Button, Txt } from "./ui";

const openSite = () => void Linking.openURL(SITE_URL).catch(() => {});

/** Shown instead of the app once /api/v1/config says this version is too old. */
export function UpdateScreen({ message }: { message: string }) {
  const colors = useColors();
  return (
    <View style={{ flex: 1, backgroundColor: colors.background, alignItems: "center", justifyContent: "center", gap: 20, padding: 32 }}>
      <Logo height={72} />
      <Txt size="title" accessibilityRole="header">Update {APP_NAME}</Txt>
      <Txt color="gray500" style={{ textAlign: "center" }}>{message}</Txt>
      <Button label="Open the App Store" onPress={() => Linking.openURL("itms-apps://").catch(openSite)} />
      <Button label="Use the website" variant="ghost" onPress={openSite} />
    </View>
  );
}
