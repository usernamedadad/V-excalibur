import type { DiagramDiagnostic, DiagramSemanticModel } from "../../ir/types";
import { evaluateSemanticQuality, normalizeSemanticModel } from "../../planning/semanticQuality";
import { genericSemanticSchema } from "../generic";
import { buildRelationshipLayoutGraph } from "../layoutHints";
import { diagnostic } from "../shared";
import type { DiagramKindPlugin } from "../types";

const DEVICE_KINDS = /^(?:device|router|switch|firewall|gateway|server|database|storage|client|endpoint|cloud|load-balancer)$/i;
const LINK_KINDS = /^(?:link|network-link|ethernet|wireless|vpn|tunnel|route|connection)$/i;

export const networkPlugin: DiagramKindPlugin = {
  kind: "network",
  supportLevel: "experimental",
  semanticSchema: genericSemanticSchema,
  normalize(input) {
    const parsed = genericSemanticSchema.safeParse(input);
    if (!parsed.success) return { nodes: [], containers: [], edges: [] };
    const model = normalizeSemanticModel(parsed.data);
    return {
      ...model,
      nodes: model.nodes.map((node) => ({ ...node, kind: normalizeDeviceKind(node.kind) })),
      edges: model.edges.map((edge) => ({ ...edge, kind: normalizeLinkKind(edge.kind) })),
    };
  },
  validate(model) {
    return [...evaluateSemanticQuality(model), ...validateNetwork(model)];
  },
  buildLayoutGraph: buildRelationshipLayoutGraph,
};

function validateNetwork(model: DiagramSemanticModel): DiagramDiagnostic[] {
  const diagnostics: DiagramDiagnostic[] = [];
  const invalidDevices = model.nodes.filter((node) => !DEVICE_KINDS.test(node.kind)).map((node) => node.id);
  if (invalidDevices.length) diagnostics.push(diagnostic("network-invalid-device", "warning", "存在无法识别的网络设备类型", invalidDevices));
  const invalidLinks = model.edges.filter((edge) => !LINK_KINDS.test(edge.kind)).map((edge) => edge.id);
  if (invalidLinks.length) diagnostics.push(diagnostic("network-invalid-link", "warning", "存在无法识别的网络链路类型", invalidLinks));
  if (model.nodes.length >= 8 && model.containers.length === 0) diagnostics.push(diagnostic(
    "network-flat-regions",
    "info",
    "较复杂的网络拓扑尚未表达区域或网络边界",
  ));
  return diagnostics;
}

function normalizeDeviceKind(kind: string): string {
  const normalized = kind.trim().toLowerCase().replace(/[ _]+/g, "-");
  if (/^(?:db|data-store)$/.test(normalized)) return "database";
  if (/^(?:lb|loadbalancer)$/.test(normalized)) return "load-balancer";
  if (/^(?:host|vm|service)$/.test(normalized)) return "server";
  return DEVICE_KINDS.test(normalized) ? normalized : "device";
}

function normalizeLinkKind(kind: string): string {
  const normalized = kind.trim().toLowerCase().replace(/[ _]+/g, "-");
  return LINK_KINDS.test(normalized) ? normalized : "network-link";
}
