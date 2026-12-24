import { appendFile } from "node:fs/promises";
import { setTimeout as delay } from "node:timers/promises";
import { addDays, menuSnapshotDays, todayISO, weekStart } from "@slopkins/core/dates";
import { halls, type Hall } from "@slopkins/core/halls";
import { weekUrl } from "@/lib/menu-parse";
import { ambiguousIds, makeSnapshotTab, MENU_PAYLOAD_VERSION, readMenuWeek } from "@/lib/menu-snapshot";
import { fetchSquareCatalog } from "@/lib/square-catalog";
import { stuceDishes } from "@/lib/stuce-menu";
import { UNSCANNED_STUCE_TABS } from "@/features/plate-scan/flag";
import type { FullDish } from "@slopkins/core/menu-types";
import { MODEL } from "@/features/plate-scan/model";
import { dishCandidates, unambiguousDishes } from "@/features/plate-scan/candidates";
import { PROMPT_VERSION } from "@/features/plate-scan/prompts";
import { snapshotClient } from "./plate-scan/snapshot-client";
import { dishVectorKey } from "./plate-scan/vector-key";

async function main() {
  const client = snapshotClient();
  const today = todayISO();
  const currentWeekOnly = process.env.MENU_SYNC_CURRENT_WEEK === "true";
  const weeks = currentWeekOnly ? [weekStart(today)] : [...new Set(menuSnapshotDays(today).map(weekStart))];
  // Nutrislice has dated snapshots. Fixed menus each have a current catalog.
  const groups = halls.filter((hall) => hall.source === "nutrislice").flatMap((hall) => weeks.map((sunday) => ({ hall, sunday })));
  const notes: string[] = [];
  let requests = 0;
  let bytes = 0;
  // The database serializes publication under a shared lock. Queue writes
  // here so a second HTTP request doesn't spend its timeout waiting on us.
  let publicationQueue: Promise<void> = Promise.resolve();

  async function publish(hall: Hall, sunday: string) {
    const fetchedAt = new Date().toISOString();
    const results = await Promise.allSettled(hall.menus.map(async (menu) => {
      requests++;
      const res = await fetch(weekUrl(hall.schoolSlug, menu.menuTypeSlug, sunday), {
        headers: { "Cache-Control": "no-cache" },
        signal: AbortSignal.timeout(15_000),
      });
      if (!res.ok) throw new Error(`${menu.menuTypeSlug}: HTTP ${res.status}`);
      const text = await res.text();
      bytes += Buffer.byteLength(text);
      return { menu, week: readMenuWeek(JSON.parse(text), sunday) };
    }));
    const failure = results.find((result) => result.status === "rejected");
    if (failure) throw failure.reason;
    const tabs = results.flatMap((result) => result.status === "fulfilled" ? [result.value] : []);
    const days = Array.from({ length: 7 }, (_, offset) => {
      const date = addDays(sunday, offset);
      const observations = tabs.flatMap(({ week }) => week.observations[date]);
      const conflicts = hall.slug === "levering" ? ambiguousIds(observations) : null;
      return {
        service_date: date,
        tabs: tabs.map(({ menu, week }) => ({
          ...makeSnapshotTab(menu, week, date),
          ...(conflicts ? { ambiguousFoodIds: conflicts, ambiguityScope: "hall-date" } : {}),
        })),
        observations: observations.map(({ foodId, name }) => ({
          food_id: foodId, name, model: MODEL, prompt_version: PROMPT_VERSION, vector_key: dishVectorKey(name),
        })),
      };
    });
    const args = {
      p_hall: hall.slug, p_sunday: sunday, p_fetched_at: fetchedAt, p_version: MENU_PAYLOAD_VERSION, p_days: days,
    };
    const publication = publicationQueue.then(async () => {
      let { error } = await client.rpc("publish_menu_week", args);
      if (error?.code === "57014" || error?.code === "55P03") {
        console.warn(`Retrying publication for ${hall.slug} week of ${sunday}: ${error.message}`);
        await delay(1000);
        ({ error } = await client.rpc("publish_menu_week", args));
      }
      if (error) throw new Error(error.message);
    });
    publicationQueue = publication.catch(() => {});
    await publication;
    const rows = days.flatMap((day) => day.tabs);
    const eligible = new Set(rows.flatMap((tab) =>
      dishCandidates(unambiguousDishes(tab.dishes, tab.ambiguousFoodIds), tab.meal).flatMap((dish) => dish.ids)));
    const conflicts = new Set(rows.flatMap((tab) => tab.ambiguousFoodIds));
    console.log(`${hall.slug} ${sunday}: ${days.reduce((total, day) => total + day.observations.length, 0)} observed rows, ${eligible.size} eligible IDs, ${conflicts.size} menu-conflicting IDs`);
  }

  async function publishFixedMenu(
    hall: "blc" | "stuce",
    load: () => { dishes: Map<string, FullDish[]>; fetchedAt: string } | Promise<{ dishes: Map<string, FullDish[]>; fetchedAt: string }>,
  ) {
    try {
      const { dishes, fetchedAt } = await load();
      const items = [...dishes].flatMap(([tab, rows]) => rows.map(({ id, name, station }) => ({
        tab, station, name, food_id: id, model: MODEL, prompt_version: PROMPT_VERSION, vector_key: dishVectorKey(name),
      })));
      const blocked = ambiguousIds(items.map(({ food_id, name }) => ({ foodId: food_id, name })));
      const eligible = new Set([...dishes.values()].flatMap((rows) =>
        dishCandidates(unambiguousDishes(rows, blocked), null).flatMap((dish) => dish.ids)));
      const publication = publicationQueue.then(async () => {
        const { data, error } = await client.rpc("publish_fixed_menu", { p_hall: hall, p_fetched_at: fetchedAt, p_items: items });
        if (error) throw new Error(error.message);
        console.log(`${hall} ${data ? "published" : "superseded"}: ${items.length} catalog rows, ${eligible.size} eligible IDs, ${blocked.length} conflicting IDs`);
      });
      publicationQueue = publication.catch(() => {});
      await publication;
    } catch (error) {
      const message = `Retained previous ${hall} catalog: ${error instanceof Error ? error.message : String(error)}`;
      notes.push(message);
      console.error(message);
    }
  }

  const fixed = currentWeekOnly ? [] : [
    publishFixedMenu("blc", fetchSquareCatalog),
    publishFixedMenu("stuce", () => {
      const fetchedAt = new Date().toISOString();
      const hall = halls.find((entry) => entry.slug === "stuce")!;
      const dishes = new Map(hall.menus.filter(({ menuTypeSlug }) => !UNSCANNED_STUCE_TABS.has(menuTypeSlug))
        .map(({ menuTypeSlug }) => [menuTypeSlug, stuceDishes(menuTypeSlug)]));
      if ([...dishes.values()].some((rows) => rows.length === 0)) throw new Error("A configured Student Center stall has no menu");
      return { dishes, fetchedAt };
    }),
  ];
  await Promise.all(Array.from({ length: 2 }, async () => {
    for (let group = groups.shift(); group; group = groups.shift()) {
      const label = `${group.hall.slug} week of ${group.sunday}`;
      try {
        await publish(group.hall, group.sunday);
        console.log(`Published ${label}`);
      } catch (error) {
        const message = `Retained previous ${label}: ${error instanceof Error ? error.message : String(error)}`;
        notes.push(message);
        console.error(message);
      }
    }
  }));

  await Promise.all(fixed);
  if (!currentWeekOnly) {
    const { error } = await client.rpc("reconcile_menu_snapshots");
    if (error) notes.push(`Snapshot reconciliation failed: ${error.message}`);
  }
  const scope = currentWeekOnly ? "Current week refresh" : "Full sync";
  const metrics = `${scope}: fetched ${requests} menu-weeks and ${bytes.toLocaleString("en-US")} upstream bytes.`;
  console.log(metrics);
  if (process.env.GITHUB_STEP_SUMMARY) {
    await appendFile(process.env.GITHUB_STEP_SUMMARY, [metrics, ...notes].join("\n") + "\n");
  }
  if (notes.length) process.exitCode = 1;
}

main().catch((error) => { console.error(error); process.exitCode = 1; });
