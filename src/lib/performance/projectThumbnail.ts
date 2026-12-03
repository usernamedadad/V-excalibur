import type { ProjectRecord } from "../shared/types";
import { sanitizeMermaidCode } from "../mermaidUtils";
import { thumbnailResults } from "./renderCaches";
import { mermaidDiagramConfig } from "../mermaidAppearance";
import { enqueueMermaidRender } from "../mermaidRenderQueue";
import { renderMermaidDiagram } from '../renderMermaidDiagram';

let mermaidModulePromise: Promise<typeof import("mermaid")["default"]> | null = null;
let excalidrawModulePromise: Promise<typeof import("@excalidraw/excalidraw")> | null = null;

function loadMermaid() {
  if (!mermaidModulePromise) {
    mermaidModulePromise = import("mermaid").then(({ default: mermaid }) => {
      return mermaid;
    }).catch((error: unknown) => { mermaidModulePromise = null; throw error; });
  }
  return mermaidModulePromise;
}

function loadExcalidraw() {
  if (!excalidrawModulePromise) excalidrawModulePromise = import("@excalidraw/excalidraw")
    .catch((error: unknown) => { excalidrawModulePromise = null; throw error; });
  return excalidrawModulePromise;
}

export function renderProjectThumbnail(project: ProjectRecord): Promise<string> {
  const mode = project.lastMode;
  const content = mode === "mermaid" ? project.mermaidCode : mode === "drawio"
    ? project.diagramDocument?.projections.drawio : project.excalidrawData;
  // Content guards against manual geometry edits with an unchanged semantic revision.
  const key = JSON.stringify([project.id, mode, project.updatedAt, content, project.mermaidAppearance]);
  return thumbnailResults.get(key, () => render(project));
}

async function render(project: ProjectRecord): Promise<string> {
  if (project.lastMode === "mermaid" && project.mermaidCode) {
    if (typeof document !== 'undefined') return (await renderMermaidDiagram(project.mermaidCode,project.mermaidAppearance || 'studio')).svg;
    const mermaid = await loadMermaid();
    const { svg } = await enqueueMermaidRender(async () => {
      mermaid.initialize(mermaidDiagramConfig(project.mermaidAppearance || "studio") as Parameters<typeof mermaid.initialize>[0]);
      return mermaid.render(`project-thumb-${project.id.replace(/[^a-zA-Z0-9_-]/g, "")}`, sanitizeMermaidCode(project.mermaidCode!));
    });
    return svg;
  }
  if (project.lastMode === "excalidraw" && project.excalidrawData?.elements?.length) {
    const { exportToSvg } = await loadExcalidraw();
    const svg = await exportToSvg({
      elements: project.excalidrawData.elements as Parameters<typeof exportToSvg>[0]["elements"],
      appState: { viewBackgroundColor: String(project.excalidrawData.appState?.viewBackgroundColor || '#ffffff'), exportBackground: true },
      files: (project.excalidrawData.files || {}) as Parameters<typeof exportToSvg>[0]["files"],
      exportPadding: 20, skipInliningFonts: true, reuseImages: true,
    });
    return svg.outerHTML;
  }
  return "";
}
