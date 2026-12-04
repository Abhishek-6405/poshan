import assert from "node:assert/strict";
import test from "node:test";
import { collapsedCameraForProgress, frameForProgress, headerMetrics, interpolate, responsiveViewHeight, scrollProgress } from "./me-hero.ts";

test("scroll progress clamps and stays finite for invalid inputs", () => {
  assert.equal(scrollProgress(-2, 160), 0);
  assert.equal(scrollProgress(80, 160), 0.5);
  assert.equal(scrollProgress(200, 160), 1);
  assert.equal(scrollProgress(NaN, 160), 0);
  assert.equal(scrollProgress(0, 0), 0);
  assert.equal(scrollProgress(1, 0), 1);
  assert.equal(scrollProgress(1, -1), 1);
  assert.equal(scrollProgress(1, NaN), 1);
  assert.equal(interpolate(100, 20, NaN), 100);
  assert.equal(interpolate(100, 20, 1), 20);
});

test("header metrics are monotonic with exact endpoints", () => {
  const expanded = { avatarSize: 144, avatarOffset: 10, headerHeight: 220, nameOpacity: 1, titleOpacity: 0 };
  const collapsed = { avatarSize: 54, avatarOffset: -11.375, headerHeight: 56, nameOpacity: 0, titleOpacity: 1 };
  assert.deepEqual(headerMetrics(0), expanded);
  assert.deepEqual(headerMetrics(1), collapsed);
  assert.deepEqual(headerMetrics(NaN), expanded);
  let previous = expanded;
  for (let step = 1; step <= 10; step++) {
    const current = headerMetrics(step / 10);
    for (const key of ["avatarSize", "avatarOffset", "headerHeight"]) {
      assert.ok(current[key] < previous[key], key);
    }
    previous = current;
  }
});

test("the visible name hands off exclusively at 0.52", () => {
  for (const progress of [0, 0.25, 0.5199, 0.52, 0.521, 0.8, 1]) {
    const { nameOpacity, titleOpacity } = headerMetrics(progress);
    assert.equal(titleOpacity, Number(progress >= 0.52));
    assert.equal(nameOpacity, 1 - titleOpacity);
  }
});

test("the collapsed camera stays stable between the entry and exit thresholds", () => {
  let collapsed = false;
  for (const [progress, expected] of [[0, false], [0.71, false], [0.72, true],
    [0.71, true], [0.72, true], [1, true], [0.64, true], [0.639, false], [0.70, false]]) {
    collapsed = collapsedCameraForProgress(progress, collapsed);
    assert.equal(collapsed, expected);
  }
  assert.equal(collapsedCameraForProgress(NaN, true), false);
});

test("responsive framing keeps the minimum horizontal coverage and handles invalid sizes", () => {
  const frame = { viewHeight: 0.82, target: [0, 1.23, 0], minViewWidth: 0.5 };
  assert.equal(responsiveViewHeight(frame, 144, 210), 0.82);
  assert.equal(responsiveViewHeight(frame, 120, 210), 0.875);
  assert.equal(responsiveViewHeight({ viewHeight: 0.99, target: [0, 1, 0] }, 120, 210), 0.99);
  for (const [width, height] of [[0, 210], [120, 0], [NaN, 210], [120, Infinity], [-1, 100], [Number.MIN_VALUE, 210]]) {
    assert.equal(responsiveViewHeight(frame, width, height), 0.82);
  }
});

test("camera framing interpolates view height and the three target coordinates", () => {
  const header = { viewHeight: 1, target: [0, 1, 0] };
  const studio = { viewHeight: 2, target: [1, 0, 2] };
  assert.deepEqual(frameForProgress(header, studio, -1), header);
  assert.deepEqual(frameForProgress(header, studio, 2), studio);
  assert.deepEqual(frameForProgress(header, studio, 0.5), { viewHeight: 1.5, target: [0.5, 0.5, 1] });
});
