import { createDiagramDocument } from "../ir/factory";
import type { DiagramKind, DiagramSemanticModel, SemanticEdge, SemanticNode } from "../ir/types";
import { diagramPluginRegistry } from "../plugins/registry";

const node = (id: string, kind: string, label: string, parentId?: string): SemanticNode =>
  ({ id, kind, label, ...(parentId ? { parentId } : {}) });
const edge = (id: string, sourceId: string, targetId: string, label?: string, kind = "flow"): SemanticEdge =>
  ({ id: `e-${id}`, sourceId, targetId, kind, directed: true, ...(label ? { label } : {}) });

function fixture(kind: DiagramKind, title: string, semantic: DiagramSemanticModel, editNodeId: string) {
  const document = createDiagramDocument({ id: `batch5-${kind}`, kind, title,
    direction: kind === "organization" || kind === "activity" ? "TD" : "LR", now: "2026-10-03T00:00:00.000Z" });
  document.semantic = diagramPluginRegistry.get(kind).normalize(semantic);
  return { id: kind, title, document, editNodeId };
}

/** Finite examples of existing plugins, not domain templates or new quality gates. */
export const batch5LongtailCases = [
  fixture("swimlane", "Equipment request", {
    containers: [{ id: "requester", kind: "lane", label: "Requester" }, { id: "reviewer", kind: "lane", label: "Reviewer" }],
    nodes: [node("submit", "process", "Submit request", "requester"), node("review", "process", "Review request", "reviewer"),
      node("receive", "process", "Receive equipment", "requester")],
    edges: [edge("s-r", "submit", "review"), edge("r-e", "review", "receive")],
  }, "review"),
  fixture("state", "Order lifecycle", {
    containers: [],
    nodes: [node("initial", "initial", ""), node("pending", "state", "Pending payment"), node("paid", "state", "Paid"),
      node("complete", "state", "Completed"), node("cancelled", "state", "Cancelled"), node("final", "final", "")],
    edges: [edge("init", "initial", "pending"), edge("pay", "pending", "paid", "pay"),
      edge("finish", "paid", "complete", "deliver"), edge("cancel", "pending", "cancelled", "cancel"),
      edge("done", "complete", "final"), edge("stop", "cancelled", "final")],
  }, "paid"),
  fixture("activity", "Release activities", {
    containers: [],
    nodes: [node("initial", "initial", ""), node("build", "action", "Build"), node("fork", "fork", ""),
      node("tests", "action", "Run tests"), node("scan", "action", "Security scan"), node("join", "join", ""),
      node("release", "action", "Release"), node("final", "final", "")],
    edges: [edge("init", "initial", "build"), edge("begin", "build", "fork"), edge("test", "fork", "tests"),
      edge("scan", "fork", "scan"), edge("tested", "tests", "join"), edge("scanned", "scan", "join"),
      edge("ready", "join", "release"), edge("done", "release", "final")],
  }, "build"),
  fixture("organization", "Museum organization", {
    containers: [],
    nodes: [node("director", "topic", "Director"), node("curation", "topic", "Curation"),
      node("operations", "topic", "Operations"), node("services", "topic", "Visitor services")],
    edges: [edge("c", "director", "curation"), edge("o", "director", "operations"), edge("s", "director", "services")],
  }, "curation"),
  fixture("data-flow", "Sensor data flow", {
    containers: [],
    nodes: [node("sensor", "external", "Sensor"), node("filter", "process", "Filter readings"),
      node("store", "database", "Reading store"), node("display", "process", "Display readings")],
    edges: [edge("raw", "sensor", "filter", "raw readings", "data"), edge("write", "filter", "store", "filtered readings", "data"),
      edge("view", "store", "display", "stored readings", "data")],
  }, "filter"),
  fixture("data-pipeline", "Analytics pipeline", {
    containers: [],
    nodes: [node("collect", "process", "Collect"), node("clean", "process", "Clean"),
      node("transform", "process", "Transform"), node("load", "database", "Warehouse")],
    edges: [edge("raw", "collect", "clean"), edge("valid", "clean", "transform"), edge("load", "transform", "load")],
  }, "clean"),
  fixture("bpmn", "Employee onboarding", {
    containers: [{ id: "pool", kind: "pool", label: "Onboarding" },
      { id: "hr", kind: "lane", label: "HR", parentId: "pool" },
      { id: "it", kind: "lane", label: "IT", parentId: "pool" },
      { id: "manager", kind: "lane", label: "Manager", parentId: "pool" }],
    nodes: [node("start", "start-event", "Start", "hr"), node("prepare", "user-task", "Prepare records", "hr"),
      node("provision", "service-task", "Provision access", "it"), node("review", "user-task", "Review onboarding", "manager"),
      node("decision", "exclusive-gateway", "Approved?", "manager"), node("approved", "end-event", "Approved", "manager"),
      node("rework", "task", "Revise records", "hr"), node("declined", "end-event", "Declined", "hr")],
    edges: [edge("begin", "start", "prepare"), edge("records", "prepare", "provision"), edge("access", "provision", "review"),
      edge("decide", "review", "decision"), edge("yes", "decision", "approved", "Yes"),
      edge("no", "decision", "rework", "No"), edge("stop", "rework", "declined")],
  }, "prepare"),
];
