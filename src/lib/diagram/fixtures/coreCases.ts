import type { GenerationFixture } from "./types";

export const coreGenerationFixtures: GenerationFixture[] = [
  fixture("rag-zh", "architecture", "zh", "展示 RAG 的离线索引与在线问答流程", ["文档", "分块", "向量库", "检索", "重排", "LLM"]),
  fixture("rag-en", "data-pipeline", "en", "Explain RAG as an editable data pipeline", ["documents", "embedding", "vector store", "retriever", "LLM"]),
  fixture("microservices", "architecture", "zh", "绘制包含网关、订单、库存、支付和消息队列的微服务架构", ["网关", "订单", "库存", "支付", "消息队列"]),
  fixture("agent-system", "architecture", "zh", "绘制带规划器、工具调用、记忆和审核节点的 Agent 系统", ["规划器", "工具", "记忆", "审核"]),
  fixture("data-platform", "data-pipeline", "zh", "展示采集、流处理、湖仓、指标层和 BI 的数据平台", ["采集", "流处理", "湖仓", "指标", "BI"]),
  fixture("approval", "swimlane", "zh", "按员工、主管、财务三个角色画报销审批流程", ["员工", "主管", "财务"]),
  fixture("incident", "flowchart", "en", "Create an incident response flow with severity decisions and escalation", ["incident", "severity", "escalation"]),
  fixture("oauth", "sequence", "zh", "展示 OAuth 2.0 授权码模式的交互时序", ["用户", "客户端", "授权服务器", "资源服务器"]),
  fixture("commerce", "architecture", "en", "Draw an e-commerce architecture with cache, queue and observability", ["cache", "queue", "observability"]),
  fixture("etl", "data-flow", "zh", "将数据库和日志数据清洗后写入数仓并提供分析", ["数据库", "日志", "清洗", "数仓", "分析"]),
  fixture("cicd", "flowchart", "zh", "展示从提交代码到灰度发布和回滚的 CI/CD 流程", ["提交", "测试", "构建", "灰度", "回滚"]),
  fixture("support", "swimlane", "en", "Map support triage across customer, support and engineering", ["customer", "support", "engineering"]),
  fixture("iot", "architecture", "zh", "绘制设备、边缘网关、MQTT、规则引擎和时序库的 IoT 架构", ["设备", "网关", "MQTT", "规则引擎", "时序库"]),
  fixture("mlops", "data-pipeline", "en", "Show an MLOps pipeline from data validation to monitoring", ["validation", "training", "registry", "deployment", "monitoring"]),
  fixture("zero-trust", "network", "zh", "绘制零信任网络访问拓扑", ["身份", "策略", "代理", "资源"]),
];

function fixture(
  id: string,
  kind: GenerationFixture["kind"],
  locale: GenerationFixture["locale"],
  prompt: string,
  requiredConcepts: string[],
): GenerationFixture {
  return { id, kind, locale, prompt, requiredConcepts, requiredRelations: [], maxNodes: 25 };
}
