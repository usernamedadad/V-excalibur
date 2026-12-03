import { afterEach, describe, expect, it, vi } from "vitest";
import { loadSkeletonFonts } from "./loadSkeletonFonts";

const families = { Excalifont: 5, Nunito: 6 };
afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });

describe("native skeleton font measurement preparation", () => {
  it("allows cold local font loading beyond three seconds while remaining bounded", async () => {
    vi.useFakeTimers();
    vi.stubGlobal("document", { fonts: { load: () => new Promise(resolve => setTimeout(() => resolve([]), 4000)) } });
    const waiting = loadSkeletonFonts([{ type: "text", text: "中文" }], families);
    await vi.advanceTimersByTimeAsync(4000);
    await expect(waiting).resolves.toBeUndefined();
    expect(vi.getTimerCount()).toBe(0);
  });
  it("does nothing in a server environment", async () => {
    await expect(loadSkeletonFonts([{ type: "text", text: "Label" }], families)).resolves.toBeUndefined();
  });

  it("waits for text and bound-label fonts, including the CJK fallback", async () => {
    let finish!: () => void;
    const ready = new Promise<void>(resolve => { finish = resolve; });
    const load = vi.fn(async () => { await ready; return []; });
    vi.stubGlobal("document", { fonts: { load } });
    const waiting = loadSkeletonFonts([
      { type: "text", text: "filtered readings" },
      { type: "text", text: "stored readings", fontFamily: 5 },
      { type: "rectangle", label: { text: "中文", fontFamily: 6 } },
    ], families);
    let measured = false;
    void waiting.then(() => { measured = true; });
    await Promise.resolve();
    expect(measured).toBe(false);
    expect(load).toHaveBeenCalledWith('400 20px "Excalifont"', "filtered readings\nstored readings");
    expect(load).toHaveBeenCalledWith("400 20px Xiaolai", "filtered readings\nstored readings");
    expect(load).toHaveBeenCalledWith('400 20px "Nunito"', "中文");
    finish(); await waiting;
    expect(measured).toBe(true);
  });

  it("bounds slow loading without silently committing wrong text dimensions", async () => {
    vi.useFakeTimers();
    vi.stubGlobal("document", { fonts: { load: () => new Promise(() => {}) } });
    const waiting = loadSkeletonFonts([{ type: "text", text: "Label" }], families, 50);
    const assertion = expect(waiting).rejects.toThrow("画布字体加载超时");
    await vi.advanceTimersByTimeAsync(50); await assertion;
    expect(vi.getTimerCount()).toBe(0);
  });

  it("propagates font errors and releases its deadline", async () => {
    vi.useFakeTimers();
    vi.stubGlobal("document", { fonts: { load: async () => { throw Error("font unavailable"); } } });
    await expect(loadSkeletonFonts([{ type: "text", text: "Label" }], families)).rejects.toThrow("font unavailable");
    expect(vi.getTimerCount()).toBe(0);
  });
});
