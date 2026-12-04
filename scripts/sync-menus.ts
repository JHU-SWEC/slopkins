import { appendFile } from "node:fs/promises";
import { setTimeout as delay } from "node:timers/promises";
import { addDays, menuSnapshotDays, todayISO, weekStart } from "@/lib/dates";
import { halls, type Hall } from "@/lib/halls";
import { weekUrl } from "@/lib/menu-parse";
import { makeSnapshotTab, MENU_PAYLOAD_VERSION, readMenuWeek } from "@/lib/menu-snapshot";
import { MODEL } from "@/features/plate-scan/model";
import { PROMPT_VERSION } from "@/features/plate-scan/prompts";
import { snapshotClient } from "./plate-scan/snapshot-client";
import { dishVectorKey } from "./plate-scan/vector-key";

async function main() {
  const client = snapshotClient();
  const today = todayISO();
  const weeks = [...new Set(menuSnapshotDays(today).map(weekStart))];
  // Only Nutrislice halls have dated menus to snapshot; the cafe is read live.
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
      return {
        service_date: date,
        tabs: tabs.map(({ menu, week }) => makeSnapshotTab(menu, week, date)),
        observations: tabs.flatMap(({ menu, week }) => menu.meal ? week.observations[date].map(({ foodId, name }) => ({
          food_id: foodId, name, model: MODEL, prompt_version: PROMPT_VERSION, vector_key: dishVectorKey(name),
        })) : []),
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
  }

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

  const { error } = await client.rpc("reconcile_menu_snapshots");
  if (error) notes.push(`Snapshot reconciliation failed: ${error.message}`);
  const metrics = `Fetched ${requests} menu-weeks and ${bytes.toLocaleString("en-US")} upstream bytes.`;
  console.log(metrics);
  if (process.env.GITHUB_STEP_SUMMARY) {
    await appendFile(process.env.GITHUB_STEP_SUMMARY, [metrics, ...notes].join("\n") + "\n");
  }
  if (notes.length) process.exitCode = 1;
}

main().catch((error) => { console.error(error); process.exitCode = 1; });
