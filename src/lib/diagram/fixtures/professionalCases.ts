import type { GenerationFixture } from "./types";

export const professionalGenerationFixtures: GenerationFixture[] = [
  fixture("class-shop", "class", "zh", "绘制用户、订单、商品和支付的 UML 类图", ["用户", "订单", "商品", "支付"]),
  fixture("class-editor", "class", "en", "Model an editor with document, element, command and history classes", ["Document", "Element", "Command", "History"]),
  fixture("er-school", "er", "zh", "绘制学生、课程、教师和选课记录 ER 图，标出主外键", ["学生", "课程", "教师", "选课"]),
  fixture("er-saas", "er", "en", "Create an ER diagram for tenants, users, subscriptions and invoices", ["Tenant", "User", "Subscription", "Invoice"]),
  fixture("sequence-checkout", "sequence", "zh", "展示用户结算、库存预占、支付和订单确认时序", ["用户", "订单", "库存", "支付"]),
  fixture("sequence-stream", "sequence", "en", "Show a streaming chat request with tool calls and cancellation", ["client", "API", "model", "tool"]),
  fixture("state-order", "state", "zh", "绘制订单从待支付到完成或取消的状态图", ["待支付", "已支付", "已完成", "已取消"]),
  fixture("activity-release", "activity", "en", "Create a release activity diagram with parallel tests and approval", ["build", "tests", "approval", "release"]),
  fixture("mindmap-product", "mindmap", "zh", "整理 AI 绘图产品的功能思维导图", ["生成", "编辑", "素材", "导出"]),
  fixture("org-company", "organization", "zh", "绘制研发、产品、设计和市场组织架构", ["研发", "产品", "设计", "市场"]),
  fixture("network-cloud", "network", "en", "Draw a multi-zone cloud network topology", ["VPC", "zone", "gateway", "subnet"]),
  fixture("bpmn-onboarding", "bpmn", "zh", "绘制员工入职 BPMN，包括 HR、IT 和直属主管", ["HR", "IT", "主管"]),
  fixture("long-labels", "architecture", "zh", "绘制包含很长中英文模块名称的内容审核架构", ["内容审核", "人工复核", "Content Moderation"]),
  fixture("compact-small", "flowchart", "en", "A compact five-step password reset flow", ["request", "verify", "reset"]),
  fixture("dense-25", "architecture", "zh", "绘制约 25 个节点的多区域电商平台架构", ["区域", "服务", "数据库", "监控"]),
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
