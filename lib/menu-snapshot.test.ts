import assert from "node:assert/strict";
import test from "node:test";
import { addDays, menuSnapshotDays, weekStart } from "@slopkins/core/dates";
import { makeSnapshotTab, readMenuWeek } from "./menu-snapshot";

const sunday = "2026-11-29";
const monday = addDays(sunday, 1);
const lunch = { label: "Lunch", meal: "lunch", menuTypeSlug: "lunch" } as const;
const week = (rows: unknown[] = []) => ({
  days: Array.from({ length: 7 }, (_, i) => ({ date: addDays(sunday, i), menu_items: i === 1 ? rows : [] })),
});

test("imports explicit closures and preserves food with an unexpected header flag", () => {
  const tab = readMenuWeek(week([
    { text: "Salad Bar", is_station_header: true, station_id: 10 },
    { food: { id: 42, name: "Feta" }, is_section_title: true, station_id: 10 },
  ]), sunday);
  assert.deepEqual(makeSnapshotTab(lunch, tab, sunday).dishes, []);
  assert.deepEqual(makeSnapshotTab(lunch, tab, monday).dishes.map(({ id, station }) => ({ id, station })),
    [{ id: 42, station: "Salad Bar" }]);
});

test("keeps pre-parse conflicts that the same-station deduplication would hide", () => {
  const raw = week([
    { text: "Salad Bar", is_station_header: true },
    { food: { id: 42, name: "Feta" } },
    { food: { id: 42, name: "Spinach" } },
  ]);
  const parsed = readMenuWeek(raw, sunday);
  const tab = makeSnapshotTab(lunch, parsed, monday);
  assert.deepEqual(tab.dishes.map((dish) => dish.name), ["Feta"]);
  assert.deepEqual(tab.ambiguousFoodIds, [42]);
  assert.deepEqual(makeSnapshotTab(lunch, parsed, sunday).ambiguousFoodIds, []);
});

test("rejects malformed rows and missing or repeated service dates", () => {
  assert.throws(() => readMenuWeek(week([{}]), sunday), /Unknown menu row/);
  assert.throws(() => readMenuWeek(week([{ food: { id: 5, name: "" } }]), sunday), /Invalid food row/);
  const days = week().days;
  assert.throws(() => readMenuWeek({ days: days.slice(1) }, sunday, [sunday]), /Incomplete/);
  assert.throws(() => readMenuWeek({ days: [{ date: sunday }] }, sunday, [sunday]), /No items array/);
  assert.throws(() => readMenuWeek({ days: [days[0], ...days] }, sunday), /repeated/);
});

test("fetch coverage includes yesterday's and tomorrow's browse windows", () => {
  // Saturday: today's window is last week to next week; Sunday's moves on a week.
  const saturday = "2026-12-05";
  const dates = menuSnapshotDays(saturday);
  assert.equal(dates.length, 28);
  assert.equal(dates[0], "2026-11-22");
  assert.equal(dates.at(-1), "2026-12-19");
  assert.equal(new Set(dates.map(weekStart)).size, 4);
});
