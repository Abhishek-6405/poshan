import assert from "node:assert/strict";
import test from "node:test";
import { localDateOf } from "@poshan/shared";
import { createDaySummaryGate, dateRoute, loggingDate, loggingTimestamp } from "./diary.ts";

test("selected diary dates round-trip through logger tabs, recipes, photo and back to the diary", () => {
  for (const date of ["2026-12-09", "2026-10-01"]) {
    let selected = date;
    for (const path of ["/foods?tab=search&source=diary", "/foods?tab=quick", "/recipes", "/photo", "/today"]) {
      const url = new URL(dateRoute(path, selected), "https://poshan.invalid");
      selected = loggingDate(url.searchParams);
      assert.equal(selected, date);
      for (const [key, value] of new URL(path, url).searchParams) assert.equal(url.searchParams.get(key), value);
    }
  }
  assert.equal(dateRoute("/foods?tab=search#results", null), "/foods?tab=search#results");
  assert.equal(dateRoute("/foods?tab=search#results", "2026-12-09"), "/foods?tab=search&date=2026-12-09#results");
});

test("historical timestamps round-trip in profile timezones including transition days", () => {
  const now = new Date("2026-12-10T12:00:00Z");
  for (const timezone of ["Asia/Kolkata", "UTC", "America/New_York", "Europe/London", "Asia/Kathmandu"]) {
    for (const date of ["2026-03-08", "2026-03-29", "2026-10-25", "2026-11-01", "2026-12-09"]) {
      assert.equal(localDateOf(new Date(loggingTimestamp(date, timezone, now)), timezone), date);
    }
  }
  assert.equal(loggingTimestamp("2026-12-09", "Asia/Kathmandu", now), "2026-12-09T06:15:00.000Z");
});

test("an explicit day remains pinned across local midnight while undated logging defaults to now", () => {
  const before = new Date("2026-12-09T18:29:59Z");
  const after = new Date("2026-12-09T18:30:01Z");
  assert.equal(loggingTimestamp("2026-12-09", "Asia/Kolkata", before), before.toISOString());
  assert.equal(loggingTimestamp("2026-12-09", "Asia/Kolkata", after), "2026-12-09T06:30:00.000Z");
  assert.equal(loggingTimestamp(null, "Asia/Kolkata", after), undefined);
});

test("invalid, ambiguous, future and unrepresentable dates never become log-now", () => {
  const now = new Date("2026-12-10T12:00:00Z");
  for (const date of ["", "2026-02-30", "12/09/2026", "2026-12-11",
    loggingDate(new URLSearchParams("date=2026-12-09&date=2026-12-08"))]) {
    assert.throws(() => loggingTimestamp(date, "Asia/Kolkata", now), /valid logging date/);
  }
  assert.throws(() => loggingTimestamp("2011-12-30", "Pacific/Apia", now), /valid logging date/);
});

test("summary results reject superseded reads and never adopt writes for an inactive day", () => {
  const gate = createDaySummaryGate();
  gate.select("Asia/Kolkata|2026-12-09");
  const key = "Asia/Kolkata|2026-12-09";
  const oldRead = gate.startRead(key);
  const newRead = gate.startRead(key);
  assert.equal(oldRead(), false);
  assert.equal(newRead(), true);
  const first = gate.startWrite(key);
  const second = gate.startWrite(key);
  assert.equal(second(), "adopt");
  assert.equal(newRead(), false);
  assert.equal(first(), "refresh");
  const late = gate.startWrite(key);
  gate.select("Asia/Kolkata|2026-12-10");
  assert.equal(late(), "ignore");
});
