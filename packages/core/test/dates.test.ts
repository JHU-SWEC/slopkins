import assert from "node:assert/strict";
import { test } from "node:test";
import { addDays, canLogOn, menuDays, startOfDay, todayISO } from "../src/dates";

// How the website worked these out before the app needed them to run on phones too.
const oldToday = (now: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York" }).format(now);
function oldStart(date: string) {
  const name = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", timeZoneName: "longOffset" })
    .formatToParts(new Date(`${date}T05:00:00Z`)).find((part) => part.type === "timeZoneName")!.value;
  return new Date(`${date}T00:00:00${name.slice(3)}`).toISOString();
}

test("Baltimore's days start and change at the right moment, daylight saving included", () => {
  assert.equal(startOfDay("2027-01-15"), "2027-01-15T05:00:00.000Z");
  assert.equal(startOfDay("2027-07-15"), "2027-07-15T04:00:00.000Z");
  assert.equal(todayISO(new Date("2027-04-12T03:59:59Z")), "2027-04-11");
  assert.equal(todayISO(new Date("2027-04-12T04:00:00Z")), "2027-04-12");
  for (let i = 0; i < 1100; i++) {
    const date = addDays("2026-01-01", i);
    assert.equal(startOfDay(date), oldStart(date));
    const start = new Date(startOfDay(date));
    for (const at of [start, new Date(start.getTime() - 1), new Date(`${date}T17:00:00Z`)]) {
      assert.equal(todayISO(at), oldToday(at));
    }
  }
});

test("meals can be logged from last week's Sunday through today", () => {
  const today = "2027-04-14"; // a Wednesday
  assert.equal(menuDays(today)[0], "2027-04-04");
  assert.equal(canLogOn("2027-04-04", today), true);
  assert.equal(canLogOn("2027-04-14", today), true);
  assert.equal(canLogOn("2027-04-03", today), false);
  assert.equal(canLogOn("2027-04-15", today), false);
});
