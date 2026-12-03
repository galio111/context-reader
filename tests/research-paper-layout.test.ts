import test from "node:test";
import assert from "node:assert/strict";
import { freePinPosition, nearestFragment } from "../lib/paperTextLayout";

test("blank space follows the line and keeps the starting column in the gutter", () => {
  const left = { left: 10, right: 110, top: 50, bottom: 60 },
    right = { left: 140, right: 240, top: 51, bottom: 61 };
  const lower = { ...left, top: 65, bottom: 75 };
  assert.equal(nearestFragment([left, right, lower], 128, 55, 60), left);
  assert.equal(nearestFragment([left, right, lower], 128, 55, 170), right);
  assert.equal(nearestFragment([left, right, lower], 120, 68, 60), lower);
  assert.equal(nearestFragment([left, right], 70, 67), left);
});

test("the full marker hit area clears surrounding text and earlier pins", () => {
  const boxes = [
    { left: 35, right: 235, top: 30, bottom: 44 },
    { left: 35, right: 220, top: 46, bottom: 60 },
  ];
  for (let i = 0; i < 3; i++) {
    const p = freePinPosition(103, 32, 265, 120, 22, boxes);
    assert.ok(
      boxes.every(
        (b) =>
          p.left + 22 <= b.left ||
          p.left >= b.right ||
          p.top + 22 <= b.top ||
          p.top >= b.bottom,
      ),
    );
    boxes.push({ ...p, right: p.left + 22, bottom: p.top + 22 });
  }
});

test("blank past a wrapped line ends on that line even when a subscript above is closer horizontally", () => {
  const wrapped = { left: 94, right: 226, top: 800, bottom: 817 };
  const subscript = { left: 534, right: 540, top: 790, bottom: 802 };
  assert.equal(nearestFragment([subscript, wrapped], 798, 808), wrapped);
});
