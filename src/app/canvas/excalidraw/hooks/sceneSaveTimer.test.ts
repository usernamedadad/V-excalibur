import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cancelSceneSave, scheduleSceneSave } from "./sceneSaveTimer";

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("window", globalThis);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

it("discards an intermediate background change when undo restores the saved scene", () => {
  const timer = { current: null };
  const save = vi.fn();
  scheduleSceneSave(timer, "blue", "white", save);
  vi.advanceTimersByTime(100);
  scheduleSceneSave(timer, "white", "white", save);
  vi.runAllTimers();
  expect(save).not.toHaveBeenCalled();
  expect(timer.current).toBeNull();
});

it("keeps a reset scene empty after the old save deadline", () => {
  const timer = { current: null };
  const save = vi.fn();
  scheduleSceneSave(timer, "edited", "original", save);
  vi.advanceTimersByTime(100);
  cancelSceneSave(timer);
  vi.advanceTimersByTime(700);
  expect(save).not.toHaveBeenCalled();
  expect(timer.current).toBeNull();
});

it("saves only the latest edit after a full debounce interval", () => {
  const timer = { current: null };
  const save = vi.fn();
  scheduleSceneSave(timer, "B", "A", () => save("B"));
  vi.advanceTimersByTime(100);
  scheduleSceneSave(timer, "C", "A", () => save("C"));
  vi.advanceTimersByTime(699);
  expect(save).not.toHaveBeenCalled();
  vi.advanceTimersByTime(1);
  expect(save.mock.calls).toEqual([["C"]]);
  expect(timer.current).toBeNull();
});
