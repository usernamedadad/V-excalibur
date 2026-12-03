import { createDiagramDocument } from "../ir/factory";
import type { DiagramDocument, DiagramKind, SemanticEdge, SemanticNode } from "../ir/types";
import type { QualityMetrics } from "../quality/types";
import type { GenerationFixture } from "./types";

export interface QualityRegressionCase {
  id: string;
  domain: string;
  fixture: GenerationFixture;
  document: DiagramDocument;
}

export const qualityRegressionCases: QualityRegressionCase[] = [
  ragCase(),
  saasCase(),
  medicalTriageCase(),
];

export const qualityRegressionBaselines: Record<string, { metrics: QualityMetrics; sceneElementCount: number }> = {
  "rag-complete": {
    metrics: {
      nodeOverlapCount: 0, edgeThroughNodeCount: 0, invalidEndpointCount: 0,
      textOverflowCount: 0, containerOverflowCount: 0, edgeCrossingCount: 0,
      bendCount: 7, labelCollisionCount: 0, alignmentDeviationCount: 0,
      spacingDeviationCount: 0, groupingViolationCount: 0, readingOrderViolationCount: 0,
      spaceUtilization: 0.13879100027107616,
    },
    sceneElementCount: 45,
  },
  "saas-complex": {
    metrics: {
      nodeOverlapCount: 0, edgeThroughNodeCount: 0, invalidEndpointCount: 0,
      textOverflowCount: 0, containerOverflowCount: 0, edgeCrossingCount: 0,
      bendCount: 18, labelCollisionCount: 0, alignmentDeviationCount: 0,
      spacingDeviationCount: 0, groupingViolationCount: 0, readingOrderViolationCount: 2,
      spaceUtilization: 0.13943661971830987,
    },
    sceneElementCount: 38,
  },
  "medical-triage": {
    metrics: {
      nodeOverlapCount: 0, edgeThroughNodeCount: 0, invalidEndpointCount: 0,
      textOverflowCount: 0, containerOverflowCount: 0, edgeCrossingCount: 0,
      bendCount: 6, labelCollisionCount: 0, alignmentDeviationCount: 0,
      spacingDeviationCount: 0, groupingViolationCount: 0, readingOrderViolationCount: 1,
      spaceUtilization: 0.25,
    },
    sceneElementCount: 43,
  },
};

function ragCase(): QualityRegressionCase {
  const document = baseDocument("quality-rag", "architecture", "完整 RAG 知识检索与问答架构");
  document.semantic.containers = [
    { id: "offline", kind: "boundary", label: "离线索引" },
    { id: "online", kind: "boundary", label: "在线问答" },
    { id: "shared", kind: "boundary", label: "共享能力" },
  ];
  document.semantic.nodes = [
    node("sources", "文档与知识源", "source", "offline"),
    node("parse", "解析与清洗", "process", "offline"),
    node("chunk", "语义分块", "process", "offline"),
    node("doc-embedding", "文档向量化", "model", "offline"),
    node("vector-store", "向量数据库", "database", "shared"),
    node("question", "用户问题", "actor", "online"),
    node("query-embedding", "查询向量化", "model", "online"),
    node("retrieve", "混合检索", "process", "online"),
    node("rerank", "结果重排", "model", "online"),
    node("context", "上下文组装", "process", "online"),
    node("llm", "大语言模型", "model", "shared"),
    node("answer", "引用式回答", "output", "online"),
  ];
  document.semantic.edges = [
    edge("rag-1", "sources", "parse"), edge("rag-2", "parse", "chunk"),
    edge("rag-3", "chunk", "doc-embedding"), edge("rag-4", "doc-embedding", "vector-store", "写入索引"),
    edge("rag-5", "question", "query-embedding"), edge("rag-6", "query-embedding", "retrieve"),
    edge("rag-7", "vector-store", "retrieve", "召回"), edge("rag-8", "retrieve", "rerank"),
    edge("rag-9", "rerank", "context"), edge("rag-10", "context", "llm"),
    edge("rag-11", "question", "llm", "问题"), edge("rag-12", "llm", "answer"),
  ];
  return regressionCase("rag-complete", "AI 知识系统", document,
    ["文档", "解析", "分块", "向量数据库", "用户问题", "检索", "上下文", "大语言模型", "回答"],
    [["文档", "解析"], ["解析", "分块"], ["向量数据库", "检索"], ["检索", "上下文"], ["上下文", "大语言模型"], ["大语言模型", "回答"]],
    {
      "文档": ["数据源", "知识源", "知识库", "document", "documents", "document corpus", "knowledge source", "knowledge sources"],
      "解析": ["parse", "parsing", "document ingestion", "ingestion"],
      "分块": ["语义分块", "文本分块", "chunk", "chunking", "text splitter", "text splitting"],
      "向量数据库": ["vector database", "vector store", "vector db"],
      "用户问题": ["用户查询", "user query", "user question", "query input"],
      "检索": ["向量检索", "混合检索", "hybrid retrieval", "retriever", "retrieval"],
      "上下文": ["context builder", "context assembly", "prompt builder"],
      "大语言模型": ["large language model", "llm"],
      "回答": ["最终答案", "引用式回答", "cited answer", "answer with citations", "response with citations", "response"],
    });
}

function saasCase(): QualityRegressionCase {
  const document = baseDocument("quality-saas", "architecture", "多租户 SaaS 平台架构");
  document.semantic.nodes = [
    node("browser", "Web / Mobile 客户端", "client"), node("cdn", "CDN 与 WAF", "gateway"),
    node("gateway", "API Gateway", "gateway"), node("auth", "身份与权限", "service"),
    node("tenant", "租户服务", "service"), node("billing", "计费订阅服务", "service"),
    node("notify", "通知服务", "service"), node("redis", "Redis 缓存", "cache"),
    node("kafka", "Kafka 事件总线", "queue"), node("postgres", "PostgreSQL 集群", "database"),
    node("object", "对象存储", "storage"), node("monitor", "监控与告警", "observability"),
  ];
  document.semantic.edges = [
    edge("saas-1", "browser", "cdn"), edge("saas-2", "cdn", "gateway"),
    edge("saas-3", "gateway", "auth"), edge("saas-4", "gateway", "tenant"),
    edge("saas-5", "gateway", "billing"), edge("saas-6", "tenant", "redis"),
    edge("saas-7", "tenant", "postgres"), edge("saas-8", "tenant", "object"),
    edge("saas-9", "billing", "postgres"), edge("saas-10", "billing", "kafka"),
    edge("saas-11", "kafka", "notify"), edge("saas-12", "gateway", "monitor"),
    edge("saas-13", "tenant", "monitor"), edge("saas-14", "billing", "monitor"),
  ];
  return regressionCase("saas-complex", "多租户软件服务", document,
    ["客户端", "API 网关", "身份", "租户", "计费", "缓存", "数据库", "文件存储", "可观测"],
    [["客户端", "API 网关"], ["API 网关", "身份"], ["API 网关", "租户"], ["租户", "数据库"]],
    {
      "客户端": ["Web 前端应用", "前端应用", "终端用户应用", "租户管理控制台", "web client", "mobile client", "client", "frontend"],
      "CDN": ["content delivery network"],
      "API 网关": ["API Gateway", "api gateway", "gateway"],
      "身份": ["身份认证", "身份认证服务", "认证与授权", "认证与授权服务", "identity", "authentication", "authorization", "auth", "rbac"],
      "租户": ["tenant", "tenant service", "multi-tenant"],
      "计费": ["billing", "subscription", "billing service"],
      "通知": ["notification", "notification service"],
      "缓存": ["共享缓存", "Redis", "redis", "cache"],
      "消息队列": ["Kafka", "kafka", "event bus", "message bus"],
      "数据库": ["租户业务数据库", "PostgreSQL", "postgresql", "postgres", "relational database"],
      "文件存储": ["对象存储", "object storage", "blob storage"],
      "可观测": ["监控", "可观测性", "monitoring", "observability", "metrics and alerts"],
    });
}

function medicalTriageCase(): QualityRegressionCase {
  const document = baseDocument("quality-medical-triage", "flowchart", "急诊分诊与处置流程");
  document.semantic.nodes = [
    node("arrival", "患者到院", "start"), node("register", "登记主诉", "process"),
    node("vitals", "生命体征评估", "process"), node("red-flag", "存在危重征象？", "decision"),
    node("resuscitation", "立即进入抢救区", "process"), node("priority", "分配分诊等级", "process"),
    node("doctor", "医生诊察", "process"), node("tests", "检验与影像检查", "process"),
    node("treatment", "制定并执行治疗", "process"), node("admit", "需要住院？", "decision"),
    node("ward", "住院 / 转科", "end"), node("discharge", "离院与用药指导", "process"),
    node("follow-up", "门诊随访", "end"),
  ];
  document.semantic.edges = [
    edge("triage-1", "arrival", "register"), edge("triage-2", "register", "vitals"),
    edge("triage-3", "vitals", "red-flag"), edge("triage-4", "red-flag", "resuscitation", "是"),
    edge("triage-5", "red-flag", "priority", "否"), edge("triage-6", "resuscitation", "doctor"),
    edge("triage-7", "priority", "doctor"), edge("triage-8", "doctor", "tests"),
    edge("triage-9", "tests", "treatment"), edge("triage-10", "treatment", "admit"),
    edge("triage-11", "admit", "ward", "是"), edge("triage-12", "admit", "discharge", "否"),
    edge("triage-13", "discharge", "follow-up"),
  ];
  return regressionCase("medical-triage", "急诊医疗", document,
    ["患者到达", "分诊评估", "病情分级", "抢救", "医生接诊", "检查", "处置", "住院", "离院"],
    [["患者到达", "分诊评估"], ["病情分级", "抢救"], ["医生接诊", "检查"], ["检查", "处置"], ["处置", "住院"], ["处置", "离院"]],
    {
      "患者到达": ["患者到院", "patient arrival", "arrival"],
      "分诊评估": ["预检分诊", "分诊", "生命体征评估", "生命体征", "triage assessment", "vital signs", "vitals"],
      "病情分级": ["病情分级判定", "危重征象", "分诊等级", "triage level", "acuity level", "triage category"],
      "抢救": ["抢救区", "复苏/抢救室", "resuscitation area", "resuscitation", "emergency bay"],
      "登记": ["登记主诉", "挂号/登记", "registration", "chief complaint", "complaint registration"],
      "医生接诊": ["医生诊察", "优先医生接诊", "优先就诊", "医生问诊", "physician assessment", "doctor assessment", "clinical assessment"],
      "检查": ["检验与影像检查", "辅助检查", "床边/加急检查", "diagnostic testing", "examination"],
      "处置": ["制定并执行治疗", "处置决策", "紧急处置决策", "treatment", "intervention", "disposition"],
      "住院": ["admission", "hospital admission", "inpatient care"],
      "离院": ["discharge", "disposition"],
    });
}

function baseDocument(id: string, kind: Exclude<DiagramKind, "generic">, title: string): DiagramDocument {
  return createDiagramDocument({ id, title, kind, direction: "LR", now: "2026-09-17T00:00:00.000Z" });
}

function node(id: string, label: string, kind: string, parentId?: string): SemanticNode {
  return { id, label, kind, parentId, importance: "primary" };
}

function edge(id: string, sourceId: string, targetId: string, label?: string): SemanticEdge {
  return { id, sourceId, targetId, label, kind: "flow", directed: true, importance: "primary" };
}

function regressionCase(
  id: string,
  domain: string,
  document: DiagramDocument,
  requiredConcepts: string[],
  requiredRelations: [string, string][],
  conceptAliases?: Record<string, string[]>,
): QualityRegressionCase {
  return {
    id,
    domain,
    document,
    fixture: {
      id,
      kind: document.kind as GenerationFixture["kind"],
      locale: "zh",
      prompt: document.intent.title,
      requiredConcepts,
      requiredRelations,
      conceptAliases,
      maxNodes: 30,
    },
  };
}
