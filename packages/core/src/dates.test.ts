import assert from "node:assert/strict";
import test from "node:test";
import {
  MENU_WEEKS,
  addDays,
  canLogOn,
  formatDay,
  menuDays,
  menuDetailDays,
  menuSnapshotDays,
  pickMenuDate,
  startOfDay,
  todayISO,
  weekStart,
} from "./dates";

test("todayISO is the date in Baltimore, not UTC", () => {
  assert.equal(todayISO(new Date("2026-12-27T03:00:00Z")), "2026-12-26"); // 10 p.m. EST
  assert.equal(todayISO(new Date("2026-12-27T05:00:00Z")), "2026-12-27"); // midnight EST
  assert.equal(todayISO(new Date("2026-07-04T03:59:00Z")), "2026-07-03"); // 11:59 p.m. EDT
  assert.equal(todayISO(new Date("2026-07-04T04:00:00Z")), "2026-07-04");
});

test("startOfDay is Baltimore midnight in winter, summer and on DST switch days", () => {
  assert.equal(startOfDay("2026-12-27"), "2026-12-27T05:00:00.000Z");
  assert.equal(startOfDay("2026-07-04"), "2026-07-04T04:00:00.000Z");
  // Clocks spring forward at 2 a.m. on 2026-03-08 and fall back on 2026-11-01:
  // midnight is still on the earlier offset.
  assert.equal(startOfDay("2026-03-08"), "2026-03-08T05:00:00.000Z");
  assert.equal(startOfDay("2026-03-09"), "2026-03-09T04:00:00.000Z");
  assert.equal(startOfDay("2026-11-01"), "2026-11-01T04:00:00.000Z");
  assert.equal(startOfDay("2026-11-02"), "2026-11-02T05:00:00.000Z");
  for (const day of ["2026-01-15", "2026-03-08", "2026-06-30", "2026-11-01", "2026-12-31"]) {
    assert.equal(todayISO(new Date(startOfDay(day))), day);
    assert.equal(todayISO(new Date(new Date(startOfDay(day)).getTime() - 1)), addDays(day, -1));
  }
});

test("addDays crosses months, years and leap days", () => {
  assert.equal(addDays("2026-12-31", 1), "2027-01-01");
  assert.equal(addDays("2027-01-01", -1), "2026-12-31");
  assert.equal(addDays("2028-02-28", 1), "2028-02-29");
  assert.equal(addDays("2027-02-28", 1), "2027-03-01");
  assert.equal(addDays("2026-03-08", 1), "2026-03-09");
  assert.equal(addDays("2026-12-27", 0), "2026-12-27");
  assert.equal(addDays("2026-12-27", -21), "2026-12-06");
});

test("weekStart is the Sunday on or before the date", () => {
  // 2026-12-27 is a Sunday.
  assert.equal(weekStart("2026-12-27"), "2026-12-27");
  assert.equal(weekStart("2026-12-26"), "2026-12-20");
  assert.equal(weekStart("2027-01-02"), "2026-12-27");
  assert.equal(weekStart("2026-12-30"), "2026-12-27");
});

test("menuDays is last week, this week and next week, Sunday to Saturday", () => {
  const days = menuDays("2026-12-30");
  assert.equal(days.length, MENU_WEEKS * 7);
  assert.equal(days[0], "2026-12-20");
  assert.equal(days.at(-1), "2027-01-09");
  for (let i = 1; i < days.length; i++) assert.equal(days[i], addDays(days[i - 1], 1));
  assert.deepEqual(menuDays("2026-12-27"), days);
  assert.equal(menuDays("2026-12-26")[0], "2026-12-13");
});

test("menuDetailDays keeps the days that just fell out of the window", () => {
  // On Sunday, yesterday's window (from 2026-12-13) still loads details.
  const days = menuDetailDays("2026-12-27");
  assert.ok(days.includes("2026-12-13"));
  assert.ok(days.includes("2027-01-09"));
  assert.equal(new Set(days).size, days.length);
  assert.ok(menuDays("2026-12-27").every((day) => days.includes(day)));
});

test("menuSnapshotDays includes tomorrow's window", () => {
  // On Saturday, tomorrow (Sunday) opens a new week.
  const days = menuSnapshotDays("2026-12-26");
  assert.ok(days.includes("2027-01-09"));
  assert.ok(menuDetailDays("2026-12-26").every((day) => days.includes(day)));
  assert.equal(new Set(days).size, days.length);
});

test("canLogOn allows browsable days up to today", () => {
  const today = "2026-12-30";
  assert.equal(canLogOn(today, today), true);
  assert.equal(canLogOn("2026-12-20", today), true);
  assert.equal(canLogOn("2026-12-19", today), false);
  assert.equal(canLogOn("2026-12-31", today), false);
  assert.equal(canLogOn("not a date", today), false);
});

test("pickMenuDate falls back to today", () => {
  const today = "2026-12-30";
  assert.equal(pickMenuDate("2027-01-09", today), "2027-01-09");
  assert.equal(pickMenuDate("2027-01-10", today), today);
  assert.equal(pickMenuDate(undefined, today), today);
  assert.equal(pickMenuDate(["2026-12-31"], today), today);
});

test("formatDay ignores the machine's timezone", () => {
  assert.equal(formatDay("2026-11-13"), "Fri, Nov 13");
  assert.equal(formatDay("2027-01-01"), "Fri, Jan 1");
  assert.equal(formatDay("2026-12-01", { month: "short", weekday: undefined, day: undefined }), "Dec");
});
