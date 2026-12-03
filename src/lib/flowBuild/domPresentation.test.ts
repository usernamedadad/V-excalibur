import { afterEach, expect, it, vi } from "vitest";
import { domPresentation } from "./domPresentation";

afterEach(() => vi.unstubAllGlobals());
function element(path = false, dashed = false) {
  const effects: { cancel: ReturnType<typeof vi.fn> }[] = [];
  const animate = vi.fn(() => { const effect = { cancel: vi.fn() }; effects.push(effect); return effect; });
  const node = { animate, querySelectorAll: () => [], matches: () => path,
    getAttribute: () => "#2563eb", hasAttribute: () => dashed, getTotalLength: vi.fn(() => 137),
    setAttribute: vi.fn(), removeAttribute: vi.fn() };
  vi.stubGlobal("getComputedStyle", () => ({ opacity: "0.6", strokeDasharray: "none" }));
  return { node, effects, animate };
}
it("uses transient effects, retains original opacity and never serializes style or geometry", () => {
  const { node, animate, effects } = element();
  const presentation = domPresentation([{ id: "node", role: "node", element: node as unknown as Element }]);
  const release = presentation.animate({ id: "node", role: "node", at: 180, duration: 400 }, 2550);
  const frames = animate.mock.calls[0] as unknown as [Keyframe[]];
  expect(frames[0][0].opacity).toBe(0.048); expect(frames[0].at(-1)?.opacity).toBe(0.6);
  release(); expect(effects[0].cancel).toHaveBeenCalledOnce();
  expect(node.setAttribute).not.toHaveBeenCalled(); expect(node.removeAttribute).not.toHaveBeenCalled();
});
it("traces the existing path length including a root path and restores it on cancel", () => {
  const { node, animate, effects } = element(true);
  const presentation = domPresentation([{ id: "edge", role: "edge", trace: true, element: node as unknown as Element }]);
  const release = presentation.animate({ id: "edge", role: "edge", at: 980, duration: 500 }, 2550);
  expect(node.getTotalLength).toHaveBeenCalledOnce(); expect(animate).toHaveBeenCalledTimes(2);
  const trace = animate.mock.calls[1] as unknown as [Keyframe[]];
  expect(trace[0][0].strokeDasharray).toBe("137 137"); expect(trace[0].at(-1)?.strokeDashoffset).toBe(0);
  release(); expect(effects.every(effect => effect.cancel.mock.calls.length === 1)).toBe(true);
});
it("preserves intentional dashed paths and skips tracing in declarative presentations", () => {
  const { node, animate } = element(true, true);
  const presentation = domPresentation([{ id: "edge", role: "edge", trace: true, element: node as unknown as Element }]);
  presentation.animate({ id: "edge", role: "edge", at: 980, duration: 500 }, 2550)();
  expect(animate).toHaveBeenCalledOnce(); expect(node.getTotalLength).not.toHaveBeenCalled();
});
