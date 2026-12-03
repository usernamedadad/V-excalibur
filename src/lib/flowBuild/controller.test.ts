import { afterEach, expect, it, vi } from "vitest";
import { FlowBuildController, type FlowPresentation } from "./controller";
import { flowTimeline } from "./timeline";

afterEach(() => vi.useRealTimers());
it('honors a short presentation timeline without changing default timelines for other editors', () => {
  vi.useFakeTimers();
  const controller = new FlowBuildController('mermaid'), cleanup = vi.fn();
  const ticket = controller.reserve();controller.prepare(ticket);
  const presentation: FlowPresentation = { items: [{ id: 'diagram', role: 'node' }], dispose: vi.fn(), animate: vi.fn(() => cleanup),
    timeline: { duration: 180, phases: [{ phase: 'Reveal', at: 0 }, { phase: 'Complete', at: 180 }],
      cues: [{ id: 'diagram', role: 'node', at: 0, duration: 180 }] } };
  controller.start(ticket, presentation);
  expect(controller.getSnapshot().phase).toBe('Reveal');
  vi.advanceTimersByTime(180);expect(controller.getSnapshot().status).toBe('idle');expect(cleanup).toHaveBeenCalledOnce();
});
it("live builds follow received batches and have no synthetic completion timer", () => {
  vi.useFakeTimers();
  const controller = new FlowBuildController("native");
  const ticket = controller.reserve();
  controller.beginLive(ticket);
  vi.advanceTimersByTime(60_000);
  expect(controller.getSnapshot().status).toBe("preparing");
  controller.applyLive(ticket);
  expect(controller.getSnapshot().status).toBe("playing");
  expect(vi.getTimerCount()).toBe(0);
  controller.stop();
  controller.applyLive(ticket);
  expect(controller.getSnapshot().status).toBe("idle");
});
const fixture = () => {
  const cleanup = vi.fn();
  return { items: [{ id: "node", role: "node" }, { id: "edge", role: "edge" }, { id: "label", role: "context" }],
    animate: vi.fn(() => cleanup), dispose: vi.fn(), cleanup } satisfies FlowPresentation & { cleanup: () => void };
};
it("uses the five fixed phases, stable identities and a bounded duration at any graph size", () => {
  const items = fixture().items;
  expect(flowTimeline(items).phases.map(step => step.phase)).toEqual(["Ghost", "Reveal", "Flow", "Context", "Complete"]);
  expect(flowTimeline(items).duration).toBe(2550);
  const large = Array.from({ length: 1000 }, (_, index) => ({ id: `n-${index}`, role: "node" as const }));
  expect(flowTimeline([...large, ...items]).duration).toBe(2550);
  expect(flowTimeline([...items, ...items]).cues.map(cue => cue.id)).toEqual(["node", "edge", "label"]);
  expect(flowTimeline([{ id: "node", role: "node" }]).phases.map(step => step.phase)).toEqual(["Ghost", "Reveal", "Complete"]);
});
it("completes without data writes and releases every effect, callback and timer", () => {
  vi.useFakeTimers();
  const controller = new FlowBuildController("project"), presentation = fixture();
  const ticket = controller.reserve(); controller.prepare(ticket);
  expect(controller.start(ticket, presentation)).toBe(true);
  expect(controller.getSnapshot().phase).toBe("Ghost");
  vi.advanceTimersByTime(180); expect(controller.getSnapshot().phase).toBe("Reveal");
  vi.advanceTimersByTime(800); expect(controller.getSnapshot().phase).toBe("Flow");
  vi.advanceTimersByTime(1000); expect(controller.getSnapshot().phase).toBe("Context");
  vi.advanceTimersByTime(450); expect(controller.getSnapshot().phase).toBe("Complete");
  vi.advanceTimersByTime(120); expect(controller.getSnapshot().status).toBe("idle");
  expect(presentation.dispose).toHaveBeenCalledOnce(); expect(presentation.cleanup).toHaveBeenCalledTimes(3);
  expect(vi.getTimerCount()).toBe(0); expect(controller.current(ticket)).toBe(false);
});
it("cancel/new generation invalidates late presentation without restoring old final data", () => {
  vi.useFakeTimers();
  const controller = new FlowBuildController("project"), presentation = fixture();
  const old = controller.reserve(); controller.prepare(old); controller.start(old, presentation);
  const next = controller.reserve(); controller.prepare(next);
  const late = fixture(); expect(controller.start(old, late)).toBe(false);
  expect(late.animate).not.toHaveBeenCalled(); expect(late.dispose).toHaveBeenCalledOnce();
  expect(controller.getSnapshot().status).toBe("preparing");
  expect(presentation.cleanup).toHaveBeenCalledTimes(3);
  vi.advanceTimersByTime(5000); expect(controller.getSnapshot().status).toBe("idle"); expect(vi.getTimerCount()).toBe(0);
});
it("reduced motion disposes without playing and cannot replay on ordinary saves", () => {
  vi.useFakeTimers();
  const controller = new FlowBuildController("project"), presentation = fixture();
  const ticket = controller.reserve(); controller.prepare(ticket);
  expect(controller.start(ticket, presentation, true)).toBe(false);
  expect(presentation.animate).not.toHaveBeenCalled(); expect(controller.current(ticket)).toBe(false);
  expect(vi.getTimerCount()).toBe(0);
});
it("rejects duplicate starts without interrupting the current presentation", () => {
  vi.useFakeTimers();
  const controller = new FlowBuildController("project"), presentation = fixture();
  const ticket = controller.reserve(); controller.prepare(ticket); controller.start(ticket, presentation);
  const duplicate = fixture(); expect(controller.start(ticket, duplicate)).toBe(false);
  expect(duplicate.dispose).toHaveBeenCalledOnce(); expect(presentation.dispose).not.toHaveBeenCalled();
  expect(controller.getSnapshot().status).toBe("playing");
  controller.stop(); expect(vi.getTimerCount()).toBe(0);
});
it("cannot leak a preparation timeout when an interaction cancels during notification", () => {
  vi.useFakeTimers();
  const controller = new FlowBuildController("project");
  controller.subscribe(() => { if (controller.getSnapshot().status === "preparing") controller.stop(); });
  expect(controller.prepare(controller.reserve())).toBe(false);
  expect(vi.getTimerCount()).toBe(0);
});
it("owns preparatory subscriptions and releases them on cancel, timeout and scope mismatch", () => {
  vi.useFakeTimers();
  const controller = new FlowBuildController("project"), dispose = vi.fn();
  const ticket = controller.reserve(); controller.prepare(ticket); controller.own(ticket, dispose);
  controller.stop(); expect(dispose).toHaveBeenCalledOnce();
  const other = fixture(); expect(controller.start({ id: ticket.id, scope: "other" }, other)).toBe(false);
  expect(other.dispose).toHaveBeenCalledOnce(); expect(vi.getTimerCount()).toBe(0);
});
it("cleans partial failures and does not leak timers on a synchronous interaction during phase notification", () => {
  vi.useFakeTimers();
  const controller = new FlowBuildController("project"), presentation = fixture();
  presentation.animate.mockImplementationOnce(() => presentation.cleanup).mockImplementationOnce(() => { throw new Error("unsupported effect"); });
  let ticket = controller.reserve(); controller.prepare(ticket);
  expect(controller.start(ticket, presentation)).toBe(false);
  expect(presentation.cleanup).toHaveBeenCalledOnce(); expect(presentation.dispose).toHaveBeenCalledOnce();
  const unsubscribe = controller.subscribe(() => { if (controller.getSnapshot().phase === "Ghost") controller.stop(); });
  ticket = controller.reserve(); controller.prepare(ticket); controller.start(ticket, fixture());
  expect(vi.getTimerCount()).toBe(0); unsubscribe();
});
