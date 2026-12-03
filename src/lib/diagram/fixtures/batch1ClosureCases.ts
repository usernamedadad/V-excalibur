import { createDiagramDocument } from "../ir/factory";
import type { DiagramDocument, SemanticEdge, SemanticNode } from "../ir/types";
import type { QualityMetrics } from "../quality/types";
import type { GenerationFixture } from "./types";

export interface Batch1ClosureCase {
  id: string;
  domain: string;
  document: DiagramDocument;
  fixture: GenerationFixture;
  expectedFeedbackIds: string[];
}

export const batch1ClosureCases: Batch1ClosureCase[] = [
  mixedRootAndModulesCase(),
  deeplyNestedModulesCase(),
  complexFeedbackNetworkCase(),
];

export const batch1ClosureBaselines: Record<string, { metrics: QualityMetrics; sceneElementCount: number }> = {
  "mixed-root-modules": {
    metrics: {
      nodeOverlapCount: 0, edgeThroughNodeCount: 0, invalidEndpointCount: 0,
      textOverflowCount: 0, containerOverflowCount: 0, edgeCrossingCount: 0,
      bendCount: 6, labelCollisionCount: 0, alignmentDeviationCount: 3,
      spacingDeviationCount: 2, groupingViolationCount: 0, readingOrderViolationCount: 1,
      spaceUtilization: 0.191044776119403,
    },
    sceneElementCount: 36,
  },
  "deeply-nested-modules": {
    metrics: {
      nodeOverlapCount: 0, edgeThroughNodeCount: 0, invalidEndpointCount: 0,
      textOverflowCount: 0, containerOverflowCount: 0, edgeCrossingCount: 0,
      bendCount: 2, labelCollisionCount: 0, alignmentDeviationCount: 0,
      spacingDeviationCount: 0, groupingViolationCount: 0, readingOrderViolationCount: 0,
      spaceUtilization: 0.10662224073302791,
    },
    sceneElementCount: 34,
  },
  "complex-feedback-network": {
    metrics: {
      nodeOverlapCount: 0, edgeThroughNodeCount: 0, invalidEndpointCount: 0,
      textOverflowCount: 0, containerOverflowCount: 0, edgeCrossingCount: 0,
      bendCount: 14, labelCollisionCount: 0, alignmentDeviationCount: 4,
      spacingDeviationCount: 0, groupingViolationCount: 0, readingOrderViolationCount: 1,
      spaceUtilization: 0.16930563745887228,
    },
    sceneElementCount: 42,
  },
};

function mixedRootAndModulesCase(): Batch1ClosureCase {
  const document = baseDocument("closure-mixed-root", "混合根节点与模块的边缘计算架构");
  document.semantic.containers = [
    { id: "edge-zone", kind: "zone", label: "边缘服务" },
    { id: "cloud-zone", kind: "zone", label: "云端平台" },
  ];
  document.semantic.nodes = [
    node("device", "现场设备", "client"),
    node("operator", "运维人员", "actor", undefined, "supporting"),
    node("collector", "数据采集器", "service", "edge-zone"),
    node("edge-cache", "边缘缓存", "cache", "edge-zone"),
    node("gateway", "接入网关", "gateway", "cloud-zone"),
    node("analytics", "分析服务", "service", "cloud-zone"),
    node("warehouse", "时序数据仓库", "database", "cloud-zone"),
    node("alert", "告警中心", "service", "cloud-zone", "supporting"),
  ];
  document.semantic.edges = [
    edge("mixed-1", "device", "collector", "遥测数据"),
    edge("mixed-2", "collector", "edge-cache", "本地缓冲"),
    edge("mixed-3", "edge-cache", "gateway", "批量上报"),
    edge("mixed-4", "gateway", "analytics", "事件流"),
    edge("mixed-5", "analytics", "warehouse", "归档"),
    edge("mixed-6", "analytics", "alert", "异常事件"),
    edge("mixed-7", "alert", "operator", "通知"),
    edge("mixed-8", "operator", "gateway", "运维指令", "feedback"),
  ];
  return closureCase(
    "mixed-root-modules",
    "边缘计算",
    document,
    ["现场设备", "边缘服务", "云端平台", "数据采集器", "边缘缓存", "接入网关", "分析服务", "告警中心", "运维人员"],
    [["现场设备", "数据采集器"], ["边缘缓存", "接入网关"], ["分析服务", "告警中心"]],
    ["mixed-8"],
  );
}

function deeplyNestedModulesCase(): Batch1ClosureCase {
  const document = baseDocument("closure-deep-nesting", "多层容器的容器编排平台");
  document.semantic.containers = [
    { id: "platform", kind: "boundary", label: "容器平台" },
    { id: "runtime", kind: "zone", label: "运行时集群", parentId: "platform" },
    { id: "orchestration", kind: "zone", label: "编排控制面", parentId: "runtime" },
    { id: "storage", kind: "zone", label: "持久化服务", parentId: "platform" },
  ];
  document.semantic.nodes = [
    node("developer", "开发者", "actor"),
    node("ingress", "平台入口", "gateway", "platform"),
    node("scheduler", "调度器", "service", "orchestration"),
    node("controller", "控制器", "service", "orchestration"),
    node("worker", "工作节点", "service", "runtime"),
    node("registry", "镜像仓库", "storage", "platform", "supporting"),
    node("volume", "分布式卷", "database", "storage"),
  ];
  document.semantic.edges = [
    edge("deep-1", "developer", "ingress", "提交部署"),
    edge("deep-2", "ingress", "scheduler", "调度请求"),
    edge("deep-3", "scheduler", "controller", "期望状态"),
    edge("deep-4", "controller", "worker", "下发任务"),
    edge("deep-5", "worker", "registry", "拉取镜像"),
    edge("deep-6", "worker", "volume", "挂载数据"),
  ];
  return closureCase(
    "deeply-nested-modules",
    "云原生平台",
    document,
    ["容器平台", "运行时集群", "编排控制面", "持久化服务", "开发者", "平台入口", "调度器", "控制器", "工作节点", "分布式卷"],
    [["开发者", "平台入口"], ["调度器", "控制器"], ["工作节点", "分布式卷"]],
  );
}

function complexFeedbackNetworkCase(): Batch1ClosureCase {
  const document = baseDocument("closure-feedback-network", "持续交付与运行反馈闭环");
  document.semantic.containers = [
    { id: "delivery", kind: "zone", label: "交付流水线" },
    { id: "runtime-zone", kind: "zone", label: "生产运行区" },
    { id: "observability", kind: "zone", label: "可观测与治理" },
  ];
  document.semantic.nodes = [
    node("commit", "代码提交", "source", "delivery"),
    node("build", "构建与测试", "process", "delivery"),
    node("deploy", "渐进式发布", "process", "delivery"),
    node("service", "线上服务", "service", "runtime-zone"),
    node("traffic", "用户流量", "client", "runtime-zone", "supporting"),
    node("metrics", "指标采集", "observability", "observability"),
    node("policy", "发布策略", "service", "observability"),
    node("incident", "事件响应", "service", "observability", "supporting"),
  ];
  document.semantic.edges = [
    edge("feedback-1", "commit", "build", "触发"),
    edge("feedback-2", "build", "deploy", "制品"),
    edge("feedback-3", "deploy", "service", "发布"),
    edge("feedback-4", "traffic", "service", "请求"),
    edge("feedback-5", "service", "metrics", "遥测"),
    edge("feedback-6", "metrics", "policy", "质量信号"),
    edge("feedback-7", "metrics", "incident", "异常"),
    edge("feedback-rollback", "policy", "deploy", "回滚决策", "feedback"),
    edge("feedback-retry", "incident", "build", "修复重试", "feedback"),
    edge("feedback-tune", "incident", "policy", "策略调优", "feedback"),
  ];
  return closureCase(
    "complex-feedback-network",
    "持续交付",
    document,
    ["代码提交", "构建与测试", "渐进式发布", "线上服务", "指标采集", "发布策略", "事件响应"],
    [["代码提交", "构建与测试"], ["线上服务", "指标采集"], ["发布策略", "渐进式发布"]],
    ["feedback-rollback", "feedback-retry", "feedback-tune"],
  );
}

function baseDocument(id: string, title: string): DiagramDocument {
  return createDiagramDocument({ id, title, kind: "architecture", direction: "LR", now: "2026-09-21T00:00:00.000Z" });
}

function node(
  id: string,
  label: string,
  kind: string,
  parentId?: string,
  importance: SemanticNode["importance"] = "primary",
): SemanticNode {
  return { id, label, kind, parentId, importance };
}

function edge(
  id: string,
  sourceId: string,
  targetId: string,
  label: string,
  kind = "flow",
): SemanticEdge {
  return { id, sourceId, targetId, label, kind, directed: true, importance: "primary" };
}

function closureCase(
  id: string,
  domain: string,
  document: DiagramDocument,
  requiredConcepts: string[],
  requiredRelations: [string, string][],
  expectedFeedbackIds: string[] = [],
): Batch1ClosureCase {
  return {
    id,
    domain,
    document,
    expectedFeedbackIds,
    fixture: {
      id,
      kind: "architecture",
      locale: "zh",
      prompt: document.intent.title,
      requiredConcepts,
      requiredRelations,
      maxNodes: 30,
    },
  };
}
