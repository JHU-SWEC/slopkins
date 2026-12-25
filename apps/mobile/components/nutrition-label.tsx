import type { Nutrition } from "@slopkins/core/menu-types";
import { dailyPercent, MACRO_ROWS, MINERAL_ROWS, type LabelRow } from "@slopkins/core/nutrition";
import { StyleSheet, View } from "react-native";
import { useColors } from "@/lib/theme";
import { Txt } from "./ui";

/** An FDA-style nutrition label for one serving. */
export function NutritionLabel({ nutrition, size }: { nutrition: Nutrition; size: string }) {
  const { foreground } = useColors();
  const line = (height: number) => <View style={{ height, backgroundColor: foreground }} />;
  return (
    <View style={[styles.label, { borderColor: foreground }]}>
      <Txt size="title" weight="semibold" accessibilityRole="header">Nutrition Facts</Txt>
      <View style={styles.line}>
        <Txt size="small" weight="semibold">Serving size</Txt>
        <Txt size="small" weight="semibold" style={styles.right}>{size}</Txt>
      </View>
      {line(8)}
      <View style={styles.line} accessible accessibilityLabel={`Calories, ${nutrition.calories ?? "not listed"}`}>
        <Txt size="heading" weight="semibold">Calories</Txt>
        <Txt size="heading" weight="semibold">{nutrition.calories ?? "—"}</Txt>
      </View>
      {line(4)}
      <Txt size="tiny" weight="semibold" style={styles.right}>% Daily Value*</Txt>
      {MACRO_ROWS.map((row) => <Fact key={row.key} row={row} value={nutrition[row.key]} />)}
      {line(8)}
      {MINERAL_ROWS.map((row) => <Fact key={row.key} row={row} value={nutrition[row.key]} />)}
      {line(4)}
      <Txt size="tiny" style={{ paddingTop: 4 }}>
        * The % Daily Value tells you how much a nutrient in a serving of food contributes to a daily diet. 2,000 calories
        a day is used for general nutrition advice.
      </Txt>
    </View>
  );
}

function Fact({ row, value }: { row: LabelRow; value: number | null }) {
  const colors = useColors();
  const percent = dailyPercent(row.key, value);
  const amount = value === null ? "—" : `${value}${row.unit}`;
  return (
    <View
      accessible
      accessibilityLabel={`${row.label}, ${value === null ? "not listed" : amount}${percent === null ? "" : `, ${percent}% of a day`}`}
      style={[styles.line, { borderTopWidth: StyleSheet.hairlineWidth, borderColor: colors.gray400 }, row.indent && { paddingLeft: 16 }]}
    >
      <Txt size="small" style={{ flexShrink: 1 }}>
        <Txt size="small" weight={row.bold ? "semibold" : "regular"}>{row.label}</Txt> {amount}
      </Txt>
      {percent !== null && <Txt size="small" weight="semibold">{percent}%</Txt>}
    </View>
  );
}

const styles = StyleSheet.create({
  label: { borderWidth: 2, padding: 10 },
  line: { flexDirection: "row", justifyContent: "space-between", gap: 16, paddingVertical: 3 },
  right: { textAlign: "right", flexShrink: 1 },
});
