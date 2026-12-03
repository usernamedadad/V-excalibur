import { expect, it } from "vitest";
import { mermaidPresentation } from "./mermaidPresentation";



function svg(duplicate = false) {
  const node = { id: "flowchart-input-0" };
  const edge = { id: duplicate ? "input" : "e1" };
  return { querySelectorAll: (selector: string) => selector === "g.node" ? [node]
    : selector === "path.flowchart-link" ? [edge] : [{ id: "work" }] } as unknown as SVGSVGElement;
}
it("reveals the complete Mermaid SVG without depending on internal IDs or synthetic node/edge phases", () => {
  expect(mermaidPresentation(svg(), "flowchart LR\nA-->B").items).toEqual([
    { id: "mermaid:flowchart", role: "node" },
  ]);
  expect(mermaidPresentation(svg(true), "flowchart LR\nA-->B").items).toEqual([{ id: "mermaid:flowchart", role: "node" }]);
  expect(mermaidPresentation(svg(), "sequenceDiagram\nA->>B:Hi").items).toEqual([{ id: "mermaid:sequenceDiagram", role: "node" }]);
});
