import type { EditFixture } from "./types";

export const editFixtures: EditFixture[] = [
  edit("rag-reranker", "rag-zh", "在检索后增加重排序模型", ["文档", "向量库"], ["重排"]),
  edit("rag-lr", "rag-zh", "切换为从左到右布局", ["检索", "LLM"], []),
  edit("micro-cache", "microservices", "为订单服务增加独立缓存", ["订单", "库存", "支付"], ["缓存"]),
  edit("micro-remove", "microservices", "移除支付服务，但保留其他节点位置", ["网关", "订单", "库存"], ["支付"]),
  edit("approval-role", "approval", "在主管和财务之间增加法务审批", ["员工", "主管", "财务"], ["法务"]),
  edit("oauth-error", "oauth", "增加用户拒绝授权的异常分支", ["客户端", "授权服务器"], ["拒绝"]),
  edit("class-field", "class-shop", "给订单增加状态和创建时间字段", ["用户", "商品"], ["状态", "创建时间"]),
  edit("class-rename", "class-shop", "把支付类重命名为支付记录", ["用户", "订单"], ["支付记录"]),
  edit("er-cardinality", "er-school", "将教师与课程调整为多对多", ["教师", "课程"], ["多对多"]),
  edit("sequence-retry", "sequence-checkout", "在支付失败后增加一次重试", ["用户", "库存"], ["重试"]),
  edit("state-refund", "state-order", "增加退款中和已退款状态", ["已支付", "已完成"], ["退款中", "已退款"]),
  edit("mindmap-detail", "mindmap-product", "展开导出分支", ["生成", "编辑"], ["导出"]),
  edit("network-zone", "network-cloud", "增加第三个可用区但锁定网关", ["gateway", "VPC"], ["zone"]),
  edit("density", "dense-25", "切换为概览模式", ["区域", "服务"], []),
  edit("partial-regenerate", "data-platform", "只重新生成指标层，不移动数据源", ["采集", "湖仓"], ["指标"]),
];

function edit(
  id: string,
  baseFixtureId: string,
  instruction: string,
  expectedStableConcepts: string[],
  expectedChangedConcepts: string[],
): EditFixture {
  return { id, baseFixtureId, instruction, expectedStableConcepts, expectedChangedConcepts };
}
