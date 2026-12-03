import { afterEach, describe, expect, it, vi } from "vitest";
import { createDiagramDocument } from "../ir/factory";
import { buildLayoutGraph } from "./buildLayoutGraph";
import { layoutDiagram } from "./layoutEngine";

function createTestDocument() {
  const document = createDiagramDocument({ id: "diagram", title: "RAG", kind: "architecture", direction: "LR" });
  document.semantic.nodes = [
    { id: "query", kind: "input", label: "用户问题" },
    { id: "retrieve", kind: "service", label: "检索服务" },
    { id: "context", kind: "data", label: "相关上下文" },
    { id: "llm", kind: "service", label: "大语言模型" },
  ];
  document.semantic.edges = [
    { id: "e1", kind: "request", sourceId: "query", targetId: "retrieve", directed: true },
    { id: "e2", kind: "result", sourceId: "retrieve", targetId: "context", directed: true },
    { id: "e3", kind: "context", sourceId: "context", targetId: "llm", directed: true },
  ];
  return document;
}

afterEach(() => vi.unstubAllGlobals());

describe("layoutDiagram", () => {
  it("produces deterministic coordinates for the same semantic graph", async () => {
    const graph = buildLayoutGraph(createTestDocument());
    const first = await layoutDiagram(graph, { preferWorker: false });
    const second = await layoutDiagram(graph, { preferWorker: false });

    expect(first.nodes.map(({ id, x, y }) => ({ id, x, y })))
      .toEqual(second.nodes.map(({ id, x, y }) => ({ id, x, y })));
    expect(first.edges.every((edge) => edge.points.length >= 2)).toBe(true);
  });

  it("preserves locked positions from a previous layout", async () => {
    const document = createTestDocument();
    document.constraints.locks = [{ elementId: "retrieve", position: true }];
    const previous = buildLayoutGraph(createTestDocument());
    const node = previous.nodes.find((item) => item.id === "retrieve")!;
    node.x = 321;
    node.y = 123;

    const result = await layoutDiagram(buildLayoutGraph(document, previous), { preferWorker: false });
    const locked = result.nodes.find((item) => item.id === "retrieve");

    expect(locked).toMatchObject({ x: 321, y: 123, positionLocked: true });
  });

  it("uses native dimensions only when the size lock is set", () => {
    const document = createTestDocument();
    const previous = buildLayoutGraph(document);
    const edited = previous.nodes.find((item) => item.id === "retrieve")!;
    edited.width = 340;
    edited.height = 110;
    const unlocked = buildLayoutGraph(document, previous).nodes.find((item) => item.id === "retrieve")!;
    document.constraints.locks = [{ elementId: "retrieve", size: true }];
    const locked = buildLayoutGraph(document, previous).nodes.find((item) => item.id === "retrieve")!;

    expect(unlocked.width).not.toBe(340);
    expect(locked).toMatchObject({ width: 340, height: 110 });
  });

  it("moves a 25-node graph to a worker when one is available", async () => {
    const graph = buildLayoutGraph(createTestDocument());
    graph.nodes = Array.from({ length: 25 }, (_, index) => ({ ...graph.nodes[0], id: `node_${index}` }));
    const postMessage = vi.fn();
    class FakeWorker {
      onmessage: ((event: MessageEvent) => void) | null = null;
      onerror: ((event: ErrorEvent) => void) | null = null;
      postMessage(value: unknown) {
        postMessage(value);
        queueMicrotask(() => this.onmessage?.({ data: { success: true, graph } } as MessageEvent));
      }
      terminate() {}
    }
    vi.stubGlobal("Worker", FakeWorker);

    const result = await layoutDiagram(graph);

    expect(postMessage).toHaveBeenCalledOnce();
    expect(result).toBe(graph);
  });
});
