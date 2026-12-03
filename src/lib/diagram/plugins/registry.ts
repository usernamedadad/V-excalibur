import type { DiagramKind } from "../ir/types";
import { genericDiagramPlugin } from "./generic";
import { architecturePlugin } from "./architecture";
import { dataFlowPlugin } from "./dataFlow";
import { dataPipelinePlugin } from "./dataPipeline";
import { flowchartPlugin } from "./flowchart";
import { swimlanePlugin } from "./swimlane";
import { classDiagramPlugin } from "./classDiagram";
import { erDiagramPlugin } from "./erDiagram";
import { sequenceDiagramPlugin } from "./sequence";
import { stateDiagramPlugin } from "./state";
import { activityDiagramPlugin } from "./activity";
import { mindmapPlugin } from "./mindmap";
import { organizationPlugin } from "./organization";
import { networkPlugin } from "./network";
import { bpmnPlugin } from "./bpmn";
import { roadmapPlugin } from "./roadmap";
import type { DiagramKindPlugin } from "./types";

export class DiagramPluginRegistry {
  private readonly plugins = new Map<DiagramKind, DiagramKindPlugin>();

  constructor(initialPlugins: DiagramKindPlugin[] = [
    genericDiagramPlugin,
    flowchartPlugin,
    swimlanePlugin,
    architecturePlugin,
    dataFlowPlugin,
    dataPipelinePlugin,
    classDiagramPlugin,
    erDiagramPlugin,
    sequenceDiagramPlugin,
    stateDiagramPlugin,
    activityDiagramPlugin,
    mindmapPlugin,
    organizationPlugin,
    networkPlugin,
    bpmnPlugin,
    roadmapPlugin,
  ]) {
    for (const plugin of initialPlugins) this.register(plugin);
  }

  register(plugin: DiagramKindPlugin): void {
    if (this.plugins.has(plugin.kind)) throw new Error(`Diagram plugin already registered: ${plugin.kind}`);
    if (!plugin.semanticSchema || !plugin.normalize || !plugin.validate || !plugin.buildLayoutGraph) {
      throw new Error(`Diagram plugin is incomplete: ${plugin.kind}`);
    }
    this.plugins.set(plugin.kind, plugin);
  }

  get(kind: DiagramKind): DiagramKindPlugin {
    return this.plugins.get(kind) ?? this.requireGeneric();
  }

  has(kind: DiagramKind): boolean {
    return this.plugins.has(kind);
  }

  list(): DiagramKindPlugin[] {
    return [...this.plugins.values()];
  }

  private requireGeneric(): DiagramKindPlugin {
    const plugin = this.plugins.get("generic");
    if (!plugin) throw new Error("Generic diagram plugin is not registered");
    return plugin;
  }
}

export const diagramPluginRegistry = new DiagramPluginRegistry();
