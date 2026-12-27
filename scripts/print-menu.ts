// Prints one day's menu with Nutrislice food ids, for labeling plate photos.
//   npx tsx scripts/print-menu.ts ffc lunch 2026-12-01
// Flags: [main] entrée, [bar] build-your-own station (one label is enough),
// [skip] never counted, [condiment] dropped from suggestions.
import { todayISO } from "@slopkins/core/dates";
import { isComposite, isCondiment, SKIP_STATIONS } from "@/features/plate-scan/names";
import { fetchWeek, findMenu, mealMenus } from "./plate-scan/menus";

async function main() {
  const [hall, mealOrSlug, date = todayISO()] = process.argv.slice(2);
  const menu = hall && mealOrSlug ? findMenu(hall, mealOrSlug) : undefined;
  if (!menu) {
    console.error("Usage: npx tsx scripts/print-menu.ts <hall> <meal> [YYYY-MM-DD]");
    console.error("Menus:", mealMenus.map((m) => `${m.hall} ${m.meal}`).join(", "));
    process.exit(1);
  }

  const day = (await fetchWeek(menu, date)).find((d) => d.date === date);
  if (!day || day.dishes.length === 0) {
    console.log(`No ${menu.meal} menu at ${hall} on ${date}.`);
    return;
  }

  console.log(`${hall} ${menu.meal} (${menu.menuTypeSlug}) ${date}`);
  let station = "";
  for (const dish of day.dishes) {
    if (dish.station !== station) {
      station = dish.station;
      const kind = SKIP_STATIONS.has(station) ? " [skip]" : isComposite(station, menu.meal) ? " [bar]" : "";
      console.log(`\n${station}${kind}`);
    }
    const flags = [dish.isMain && "main", isCondiment(dish.name) && "condiment"].filter(Boolean);
    console.log(`  ${String(dish.id).padStart(8)}  ${dish.name}${flags.length ? `  [${flags.join(", ")}]` : ""}`);
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
