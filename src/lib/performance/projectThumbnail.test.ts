import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ProjectRecord } from "../shared/types";
const renderers = vi.hoisted(() => ({
  png: vi.fn(async (options: Parameters<typeof import('@excalidraw/excalidraw').exportToBlob>[0]) =>
    new Blob(['preview'], { type: options.mimeType })),
  mermaid: vi.fn(async () => ({ svg: "mermaid-svg" })),
  excalidraw: vi.fn(async () => ({ outerHTML: "excalidraw-svg" })), drawio: vi.fn(async () => "drawio-svg") }));
vi.mock("mermaid", () => ({ default: { initialize: vi.fn(), render: renderers.mermaid } }));
vi.mock("@excalidraw/excalidraw", () => ({ exportToSvg: renderers.excalidraw, exportToBlob: renderers.png }));
vi.mock("../diagram/renderers/drawio/thumbnail", () => ({ renderDrawioThumbnail: renderers.drawio }));
import { renderDraftPreview, renderProjectThumbnail } from "./projectThumbnail";
import { thumbnailResults } from "./renderCaches";

const project = (mode: ProjectRecord["lastMode"]): ProjectRecord => ({
  id: "preview", name: "Preview", createdAt: "fixed", updatedAt: "fixed", direction: "LR", lastMode: mode,
  mermaidCode: "graph LR; A-->B", excalidrawData: { elements: [{ id: "a", x: 0 }] },
});

describe("versioned native thumbnail results", () => {
  beforeEach(() => { thumbnailResults.clear(); vi.clearAllMocks(); });
  it("shares native render results across remounts, without ignoring same-revision geometry edits", async () => {
    const document = project("excalidraw");
    expect(await renderProjectThumbnail(document)).toBe("excalidraw-svg");
    await renderProjectThumbnail(structuredClone(document));
    expect(renderers.excalidraw).toHaveBeenCalledOnce();
    document.excalidrawData!.elements![0].x = 40;
    await renderProjectThumbnail(document);
    expect(renderers.excalidraw).toHaveBeenCalledTimes(2);
    expect(renderers.mermaid).not.toHaveBeenCalled();
    expect(renderers.drawio).not.toHaveBeenCalled();
  });
  it("invalidates Mermaid content and retries failed rendering", async () => {
    const document = project("mermaid");
    renderers.mermaid.mockRejectedValueOnce(Error("offline"));
    await expect(renderProjectThumbnail(document)).rejects.toThrow("offline");
    await renderProjectThumbnail(document);
    await renderProjectThumbnail(structuredClone(document));
    expect(renderers.mermaid).toHaveBeenCalledTimes(2);
    document.mermaidCode = "graph TD; B-->C";
    await renderProjectThumbnail(document);
    expect(renderers.mermaid).toHaveBeenCalledTimes(3);
    expect(renderers.excalidraw).not.toHaveBeenCalled();
  });
  it("keeps archived XML out of active rendering without loading an editor", async () => {
    const { createDiagramDocument } = await import("../diagram/ir/factory");
    const document = project("drawio");
    document.diagramDocument = createDiagramDocument();
    document.diagramDocument.projections.drawio = { semanticRevision: 0, updatedAt: "fixed", xml: "<mxGraphModel/>" };
    await Promise.all([renderProjectThumbnail(document), renderProjectThumbnail(structuredClone(document))]);
    expect(renderers.drawio).not.toHaveBeenCalled();
    document.diagramDocument.projections.drawio.xml = "<mxGraphModel grid='1'/>";
    await renderProjectThumbnail(document);
    expect(renderers.drawio).not.toHaveBeenCalled();
    expect(renderers.excalidraw).not.toHaveBeenCalled();
    expect(renderers.mermaid).not.toHaveBeenCalled();
  });
});

it('bounds the history bitmap, omits deleted shapes, and retains the Mermaid SVG path', async () => {
  const scene = project('excalidraw');
  scene.excalidrawData!.elements!.push({ id:'removed', isDeleted:true });
  expect((await renderDraftPreview(scene))?.type).toBe('image/png');
  const [options] = renderers.png.mock.calls[0];
  expect(options.elements.map((element: { id: string }) => element.id)).toEqual(['a']);
  expect(options.getDimensions!(5000, 5000)).toMatchObject({ width:660, height:660 });
  expect(options.getDimensions!(5000, 200).width).toBeLessThanOrEqual(1228);
  expect(scene.excalidrawData!.elements).toHaveLength(2);
  expect((await renderDraftPreview(project('mermaid')))?.type).toBe('image/svg+xml');
});
