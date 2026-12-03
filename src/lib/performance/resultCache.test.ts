import { describe, expect, it, vi } from "vitest";
import { ResultCache } from "./resultCache";
import { setRenderCacheSession, projectionLayouts, thumbnailResults } from "./renderCaches";

describe("bounded result cache", () => {
  it("shares concurrent work and returns independent mutable results", async () => {
    const cache = new ResultCache<{ points: number[] }>();
    const run = vi.fn(async () => ({ points: [1, 2] }));
    const [first, second] = await Promise.all([cache.get("rev1", run), cache.get("rev1", run)]);
    expect(run).toHaveBeenCalledTimes(1);
    first.points.push(99);
    expect(second.points).toEqual([1, 2]);
    expect((await cache.get("rev1", run)).points).toEqual([1, 2]);
    await cache.get("rev2", run);
    expect(run).toHaveBeenCalledTimes(2);
  });

  it("evicts by LRU count and total bytes without retaining oversized results", async () => {
    const cache = new ResultCache<string>(2, 100);
    await cache.get("a", () => "1");
    await cache.get("b", () => "2");
    await cache.get("a", () => "unexpected");
    await cache.get("c", () => "3");
    const b = vi.fn(() => "new");
    await cache.get("b", b);
    expect(b).toHaveBeenCalledOnce();
    await cache.get("huge", () => "x".repeat(100));
    expect(cache.size).toBe(0);
    expect(cache.retainedBytes).toBe(0);
    await cache.get("x".repeat(100), () => "uncached key");
    expect(cache.size).toBe(0);
  });

  it("does not cache failures or repopulate a cleared cache with in-flight work", async () => {
    const cache = new ResultCache<string>();
    await expect(cache.get("a", () => { throw Error("offline"); })).rejects.toThrow("offline");
    expect(await cache.get("a", () => "retry")).toBe("retry");
    let release!: (value: string) => void;
    const pending = cache.get("b", () => new Promise<string>(resolve => { release = resolve; }));
    await Promise.resolve();
    cache.clear(); release("late");
    expect(await pending).toBe("late");
    expect(cache.size).toBe(0);
    expect(cache.retainedBytes).toBe(0);
  });

  it("retains one account's cache and clears it when identity changes or logs out", async () => {
    setRenderCacheSession("alice");
    await thumbnailResults.get("project1", () => "svg");
    setRenderCacheSession("alice");
    expect(thumbnailResults.size).toBe(1);
    setRenderCacheSession("bob");
    expect(thumbnailResults.size).toBe(0);
    expect(projectionLayouts.size).toBe(0);
    await thumbnailResults.get("project2", () => "svg");
    setRenderCacheSession(null);
    expect(thumbnailResults.size).toBe(0);
  });
});
