import { ActionSheetIOS, Alert } from "react-native";

/** One message and an OK button. */
export const tell = (title: string, message?: string) => Alert.alert(title, message);

/** Asks before something that can't be undone. */
export function confirm(title: string, message: string, action: string): Promise<boolean> {
  return new Promise((resolve) => {
    Alert.alert(title, message, [
      { text: "Cancel", style: "cancel", onPress: () => resolve(false) },
      { text: action, style: "destructive", onPress: () => resolve(true) },
    ]);
  });
}

export type Choice = { label: string; onPress: () => void; destructive?: boolean };

/** The iOS action sheet: a list of choices and Cancel. */
export function choose(choices: Choice[], title?: string) {
  const labels = [...choices.map((choice) => choice.label), "Cancel"];
  ActionSheetIOS.showActionSheetWithOptions(
    {
      title,
      options: labels,
      cancelButtonIndex: choices.length,
      destructiveButtonIndex: choices.flatMap((choice, index) => (choice.destructive ? [index] : [])),
    },
    (index) => choices[index]?.onPress(),
  );
}
