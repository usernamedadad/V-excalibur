import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createDiagramDocument } from "../ir/factory";
import { evaluateLayoutGraph } from "../quality/repair";
import { buildLayoutGraph } from "./buildLayoutGraph";
import { compileDiagramLayout } from "./compileLayout";
import { runCompileWorker } from "./compileWorkerClient";
import type { CompileWorkerResponse } from "./compileWorkerProtocol";
import type { DiagramDocument } from "../ir/types";

class TestWorker {
  static instances: TestWorker[] = [];
  static failConstruction = false;
  onmessage: ((event: MessageEvent<CompileWorkerResponse>) => void) | null = null;
  onerror: ((event: { message: string }) => void) | null = null;
  onmessageerror: (() => void) | null = null;
  terminate = vi.fn();
  postMessage = vi.fn();
  constructor(public url: URL) {
    if (TestWorker.failConstruction) throw new Error("Worker blocked");
    TestWorker.instances.push(this);
  }
  send(data: CompileWorkerResponse) { this.onmessage?.({ data } as MessageEvent<CompileWorkerResponse>); }
}

const document = createDiagramDocument({ kind: "flowchart" });
const graph = buildLayoutGraph(document);
const result = { graph, report: evaluateLayoutGraph(graph), passes: 0 };
const profile = { totalMs: 10, stages: [] };

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("Worker", TestWorker);
  TestWorker.instances = [];
  TestWorker.failConstruction = false;
});
afterEach(() => {
  expect(vi.getTimerCount()).toBe(0);
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function expectReleased(worker: TestWorker) {
  expect(worker.terminate).toHaveBeenCalledOnce();
  expect(worker.onmessage).toBeNull();
  expect(worker.onerror).toBeNull();
  expect(worker.onmessageerror).toBeNull();
}

describe("whole diagram compile worker lifecycle", () => {
  it.each([true, false, undefined])("forwards the controlled composition option %s without changing the default", async compositionLayout => {
    const task = runCompileWorker(document, { compositionLayout });
    const worker = TestWorker.instances[0];
    expect(worker.postMessage.mock.calls[0][0].options.compositionLayout).toBe(compositionLayout);
    worker.send({ success: true, result });
    await expect(task).resolves.toEqual(result);
    expectReleased(worker);
  });
  it.each([true, false, undefined])("forwards the exact internal time-layout option %s without enabling it by default", async timeLaneLayout => {
    const task = runCompileWorker(document, { timeLaneLayout });
    const worker = TestWorker.instances[0];
    expect(worker.postMessage.mock.calls[0][0].options.timeLaneLayout).toBe(timeLaneLayout);
    worker.send({ success: true, result });
    await expect(task).resolves.toEqual(result);
    expectReleased(worker);
  });
  it("uses a whole-compile worker by default and forwards serializable options", async () => {
    const controller = new AbortController();
    const onProfile = vi.fn();
    const textMeasurements = { nodes: {}, canvas: {} };
    const task = compileDiagramLayout(document, {
      signal: controller.signal, onProfile, search: { candidateLimit: 3 }, routing: { clearance: 12 }, previous: graph,
      textMeasurements, canvasPresentation: true,
    });
    const worker = TestWorker.instances[0];
    expect(worker.url.pathname).toContain("diagramCompile.worker.ts");
    const sent = worker.postMessage.mock.calls[0][0];
    expect(sent.options).toMatchObject({ preferWorker: false, profile: true, search: { candidateLimit: 3 }, previous: graph });
    expect(sent.options).not.toHaveProperty("signal");
    expect(sent.options).not.toHaveProperty("onProfile");
    expect(sent.options.textMeasurements).toEqual(textMeasurements);
    expect(sent.options.canvasPresentation).toBe(true);
    worker.send({ success: true, result, profile });
    await expect(task).resolves.toEqual(result);
    expect(onProfile).toHaveBeenCalledWith(profile);
    controller.abort();
    expectReleased(worker);
  });

  it("does not allocate for an already cancelled task", async () => {
    const controller = new AbortController();
    controller.abort();
    await expect(runCompileWorker(document, { signal: controller.signal })).rejects.toMatchObject({ name: "AbortError" });
    expect(TestWorker.instances).toHaveLength(0);
  });

  it("terminates running computation and rejects late completion after cancel", async () => {
    const controller = new AbortController();
    const onProfile = vi.fn();
    const task = runCompileWorker(document, { signal: controller.signal, onProfile });
    const worker = TestWorker.instances[0];
    const late = worker.onmessage;
    controller.abort();
    late?.({ data: { success: true, result, profile } } as unknown as MessageEvent<CompileWorkerResponse>);
    await expect(task).rejects.toMatchObject({ name: "AbortError" });
    expect(onProfile).not.toHaveBeenCalled();
    expectReleased(worker);
  });

  it("terminates running computation on its configurable deadline", async () => {
    const task = runCompileWorker(document, { compileTimeoutMs: 50 });
    const rejected = expect(task).rejects.toMatchObject({ name: "TimeoutError" });
    vi.advanceTimersByTime(50);
    await rejected;
    expectReleased(TestWorker.instances[0]);
  });

  it.each([0, -1, NaN, Infinity])("rejects an invalid deadline before allocation: %s", async compileTimeoutMs => {
    await expect(runCompileWorker(document, { compileTimeoutMs })).rejects.toThrow("Invalid compile timeout");
    expect(TestWorker.instances).toHaveLength(0);
  });

  it.each(["error", "messageerror", "response-error"])("releases resources after %s", async kind => {
    const task = runCompileWorker(document, {});
    const worker = TestWorker.instances[0];
    if (kind === "error") worker.onerror?.({ message: "Worker crashed" });
    if (kind === "messageerror") worker.onmessageerror?.();
    if (kind === "response-error") worker.send({ success: false, message: "Compile failed" });
    await expect(task).rejects.toBeInstanceOf(Error);
    expectReleased(worker);
  });

  it("releases resources if postMessage fails to clone the request", async () => {
    // Force a synchronous clone failure through a non-cloneable getter.
    const badDocument = { ...document, get intent(): DiagramDocument["intent"] { throw new Error("Clone failed"); } };
    const OriginalWorker = TestWorker;
    vi.stubGlobal("Worker", class extends OriginalWorker {
      postMessage = vi.fn(data => { void data.document.intent; });
    });
    const task = runCompileWorker(badDocument, {});
    await expect(task).rejects.toThrow("Clone failed");
    expectReleased(TestWorker.instances[0]);
  });

  it("surfaces constructor failure without allocating timers", async () => {
    TestWorker.failConstruction = true;
    await expect(runCompileWorker(document, {})).rejects.toThrow("Worker blocked");
  });

  it("cleans up even when the profiling consumer throws", async () => {
    const task = runCompileWorker(document, { onProfile: () => { throw new Error("Consumer error"); } });
    TestWorker.instances[0].send({ success: true, result, profile });
    await expect(task).rejects.toThrow("Consumer error");
    expectReleased(TestWorker.instances[0]);
  });
});
