import { describe, expect, it } from "vitest";
import { createConflictCosts, pathConflictCost, segmentConflictCost } from "./conflictCosts";
import type { LayoutPoint } from "../layout/types";
import { profileRouting } from "./profile";

describe("per-search conflict memo", () => {
  it("preserves exact costs across directions, endpoints, overlaps, zero-length and diagonal segments", () => {
    const occupied: LayoutPoint[][] = [
      [{ x: -1, y: 0 }, { x: 9, y: 0 }, { x: 9, y: 8 }],
      [{ x: 4, y: -2 }, { x: 4, y: 6 }],
      [{ x: 3, y: 2 }, { x: 7, y: 5 }],
      [{ x: 0, y: 0 }, { x: 0, y: 0 }],
    ];
    const endpoints = occupied.flat().concat([{ x: 4, y: 0 }, { x: 0, y: 8 }]);
    for (const options of [{}, { crossingPenalty: 0, sharedChannelPenalty: 1.5 }, { crossingPenalty: 3, sharedChannelPenalty: 0 }]) {
      const memo = createConflictCosts(occupied, options);
      for (const start of endpoints) for (const end of endpoints) {
        const expected = segmentConflictCost(start, end, occupied, options);
        expect(memo.segment(start, end)).toBe(expected);
        expect(memo.segment({ ...start }, { ...end })).toBe(expected);
      }
      expect(memo.path(occupied[0])).toBe(pathConflictCost(occupied[0], occupied, options));
    }
  });

  it("does not reuse a stale cache after occupancy or penalties change", () => {
    const occupied: LayoutPoint[][] = [];
    const start = { x: 0, y: 2 }, end = { x: 10, y: 2 };
    expect(createConflictCosts(occupied, {}).segment(start, end)).toBe(0);
    occupied.push([{ x: 5, y: 0 }, { x: 5, y: 4 }]);
    expect(createConflictCosts(occupied, {}).segment(start, end)).toBe(480);
    expect(createConflictCosts(occupied, { crossingPenalty: 2 }).segment(start, end)).toBe(2);
  });

  it("records inclusive/self timings and restores profiler scope after failure", () => {
    let rows: { name: string; calls: number; selfMs: number; inclusiveMs: number }[] = [];
    expect(() => profileRouting(() => {
      const memo = createConflictCosts([], {});
      memo.segment({ x: 0, y: 0 }, { x: 1, y: 0 });
      memo.segment({ x: 0, y: 0 }, { x: 1, y: 0 });
      throw new Error("probe");
    }, value => { rows = value; })).toThrow("probe");
    expect(rows.find(row => row.name === "segmentConflictLookup")?.calls).toBe(2);
    expect(rows.find(row => row.name === "segmentConflictCost")?.calls).toBe(1);
    rows.forEach(row => { expect(row.selfMs).toBeGreaterThanOrEqual(0); expect(row.inclusiveMs).toBeGreaterThanOrEqual(row.selfMs); });
    const saved = structuredClone(rows);
    createConflictCosts([], {}).segment({ x: 0, y: 0 }, { x: 1, y: 0 });
    expect(rows).toEqual(saved);
  });
});
