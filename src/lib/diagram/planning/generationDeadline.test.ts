import { afterEach, describe, expect, it, vi } from "vitest";
import { createGenerationDeadline } from "./generationDeadline";

afterEach(() => vi.useRealTimers());

describe("generation deadline", () => {
  it("covers the whole task until disposed", () => {
    vi.useFakeTimers();
    const controller = new AbortController();
    const deadline = createGenerationDeadline(controller, 100);
    vi.advanceTimersByTime(99);
    expect(controller.signal.aborted).toBe(false);
    vi.advanceTimersByTime(1);
    expect(controller.signal.aborted).toBe(true);
    expect(deadline.timedOut).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
    deadline.dispose();
  });

  it("updates the total budget without resetting elapsed time", () => {
    vi.useFakeTimers();
    const controller = new AbortController();
    const deadline = createGenerationDeadline(controller, 100);
    vi.advanceTimersByTime(50);
    deadline.update(80);
    vi.advanceTimersByTime(30);
    expect(controller.signal.aborted).toBe(true);
    expect(deadline.timedOut).toBe(true);
    deadline.dispose();
  });

  it("expires immediately when a new budget is already exhausted", () => {
    vi.useFakeTimers();
    const controller = new AbortController();
    const deadline = createGenerationDeadline(controller, 100);
    vi.advanceTimersByTime(50);
    deadline.update(40);
    expect(controller.signal.aborted).toBe(true);
    deadline.dispose();
  });

  it("distinguishes manual cancellation and removes its timer", () => {
    vi.useFakeTimers();
    const controller = new AbortController();
    const deadline = createGenerationDeadline(controller, 100);
    controller.abort();
    expect(vi.getTimerCount()).toBe(0);
    vi.advanceTimersByTime(100);
    expect(deadline.timedOut).toBe(false);
    deadline.dispose();
  });

  it("does not abort a finished task or rearm a disposed deadline", () => {
    vi.useFakeTimers();
    const controller = new AbortController();
    const deadline = createGenerationDeadline(controller, 100);
    deadline.dispose();
    deadline.update(1);
    vi.advanceTimersByTime(100);
    expect(controller.signal.aborted).toBe(false);
    expect(vi.getTimerCount()).toBe(0);
  });
});
