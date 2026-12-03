import { describe, expect, it } from "vitest";
import { genericDiagramPlugin } from "./generic";
import { DiagramPluginRegistry } from "./registry";
import type { DiagramKind } from "../ir/types";

describe("DiagramPluginRegistry", () => {
  it("falls back to the generic plugin", () => {
    const registry = new DiagramPluginRegistry();

    expect(registry.get("unknown" as DiagramKind).kind).toBe("generic");
  });

  it("registers the first structural grammar family", () => {
    const registry = new DiagramPluginRegistry();

    expect(registry.get("flowchart").kind).toBe("flowchart");
    expect(registry.get("architecture").kind).toBe("architecture");
    expect(registry.get("data-flow").kind).toBe("data-flow");
    expect(registry.get("data-pipeline").kind).toBe("data-pipeline");
    expect(registry.get("class").kind).toBe("class");
    expect(registry.get("er").kind).toBe("er");
    expect(registry.get("sequence").kind).toBe("sequence");
    expect(registry.get("state").kind).toBe("state");
    expect(registry.get("activity").kind).toBe("activity");
    expect(registry.get("mindmap").kind).toBe("mindmap");
    expect(registry.get("organization").kind).toBe("organization");
    expect(registry.get("network").kind).toBe("network");
    expect(registry.get("bpmn").kind).toBe("bpmn");
  });

  it("rejects duplicate registrations", () => {
    const registry = new DiagramPluginRegistry();

    expect(() => registry.register(genericDiagramPlugin)).toThrow(/already registered/);
  });

  it("lists registered plugins without exposing internal storage", () => {
    const registry = new DiagramPluginRegistry();
    const plugins = registry.list();
    plugins.length = 0;

    expect(registry.has("generic")).toBe(true);
  });
});
