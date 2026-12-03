import { expect, it } from "vitest";
import { reconcileEndpoints } from "./endpoints";
import type { NativeSkeleton } from "./protocol";

const targets = new Map([
  ["source", { type: "rectangle", x: 300, y: 450, width: 180, height: 80 }],
  ["store", { type: "rectangle", x: 1000, y: 420, width: 180, height: 80 }],
]);
const arrow: NativeSkeleton = { id: "bad-loop", type: "arrow", x: 480, y: 490,
  points: [[0, 0], [580, 0], [580, -30], [0, -30]], start: { id: "source" }, end: { id: "store" } };

it("corrects a real loop-back endpoint without changing intermediate waypoints or relationships", () => {
  const result = reconcileEndpoints(arrow, targets);
  expect(result.start).toEqual(arrow.start);
  expect(result.end).toEqual(arrow.end);
  expect(result.points?.slice(0, 3)).toEqual(arrow.points?.slice(0, 3));
  expect(result.points?.at(-1)).toEqual([520, -30]);
  expect(arrow.points?.at(-1)).toEqual([0, -30]);
});
it("leaves consistent near-boundary endpoints and unbound decoration untouched", () => {
  const correct: NativeSkeleton = { ...arrow, points: [[0, 0], [521, -30]] };
  expect(reconcileEndpoints(correct, targets)).toBe(correct);
  const free: NativeSkeleton = { ...arrow, start: undefined, end: undefined };
  expect(reconcileEndpoints(free, targets)).toBe(free);
});
it.each(["ellipse", "diamond"])("respects %s outlines and normalizes origin while retaining absolute interior points", type => {
  const geometry = new Map([["source", { type, x: 0, y: 0, width: 100, height: 100 }]]);
  const result = reconcileEndpoints({ ...arrow, x: 0, y: 0, points: [[0, 0], [200, 50], [300, 50]], end: undefined }, geometry);
  expect(result.x).toBe(100);
  expect(result.y).toBe(50);
  expect(result.points).toEqual([[0, 0], [100, 0], [200, 0]]);
});
it("handles rotated target rectangles and rejects unsafe rotated connector corrections", () => {
  const geometry = new Map([["source", { type: "rectangle", x: 0, y: 0, width: 100, height: 50, angle: Math.PI / 2 }]]);
  const result = reconcileEndpoints({ ...arrow, x: 0, y: 0, points: [[0, 0], [200, 25]], end: undefined }, geometry);
  expect(result.x).toBeCloseTo(75);
  expect(result.y).toBeCloseTo(25);
  expect(() => reconcileEndpoints({ ...arrow, angle: 1 }, targets)).toThrow("旋转连线");
});

const worldPoints = (value: NativeSkeleton) => value.points!.map(([x, y]) => [value.x + x, value.y + y]);
const member = new Map([["member", { type: "rectangle", x: 65, y: 108, width: 84, height: 92 }]]);
const notify: NativeSkeleton = { id: "notify", type: "arrow", x: 890, y: 510,
  points: [[0, 0], [0, 45], [-780, 45], [-780, -350], [-778, -355]], end: { id: "member" } };

it("removes only the real notification arrow's interior tail before projecting to its target", () => {
  const before = structuredClone(notify), result = reconcileEndpoints(notify, member);
  const world = worldPoints(result);
  expect(world.slice(0, 3)).toEqual([[890, 510], [890, 555], [110, 555]]);
  expect(world).toHaveLength(4);
  expect(world.at(-1)![1]).toBeCloseTo(200);
  expect(result.end).toEqual(notify.end);
  expect(notify).toEqual(before);
  expect(reconcileEndpoints(result, member)).toBe(result);
});

it("handles the same redundant approach at the start without changing the exterior route", () => {
  const source: NativeSkeleton = { ...notify, x: 112, y: 155, start: { id: "member" }, end: undefined,
    points: [[0, 0], [-2, 5], [-2, 400], [778, 400], [778, 355]] };
  const world = worldPoints(reconcileEndpoints(source, member));
  expect(world).toHaveLength(4);
  expect(world[0][1]).toBeCloseTo(200);
  expect(world.slice(1)).toEqual([[110, 555], [890, 555], [890, 510]]);
});

it("retains bound illustration lines, near-boundary arrows and fully contained approaches", () => {
  expect(reconcileEndpoints({ ...notify, type: "line" }, member).points).toHaveLength(5);
  const near: NativeSkeleton = { ...notify, x: 300, y: 198, points: [[0, 0], [-190, -38], [-193, 0]] };
  expect(reconcileEndpoints(near, member)).toBe(near);
  const contained: NativeSkeleton = { ...notify, x: 100, y: 190, points: [[0, 0], [10, -10], [7, -36]] };
  expect(reconcileEndpoints(contained, member).points).toHaveLength(3);
  const boundaryContained: NativeSkeleton = { ...notify, x: 65, y: 154, points: [[0, 0], [25, 20], [42, 0]] };
  expect(reconcileEndpoints(boundaryContained, member).points).toHaveLength(3);
});

it("uses the real diamond outline instead of discarding a waypoint in its bounding-box corner", () => {
  const geometry = new Map([["member", { type: "diamond", x: 0, y: 0, width: 100, height: 100 }]]);
  const source: NativeSkeleton = { ...notify, x: 150, y: 150, points: [[0, 0], [-140, -140], [-100, -100]] };
  const result = reconcileEndpoints(source, geometry);
  expect(worldPoints(result)[1]).toEqual([10, 10]);
  expect(result.points).toHaveLength(3);
});
