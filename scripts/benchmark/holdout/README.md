# 五张 Qwen4-Max 首图复核

2026-12-15。冻结生成链路后从公开 Issue 选取五段连续原文。五次生成，共八次上游调用。没有挑选重跑结果。这里的盲测指开发时未见题，评审知道模型身份。没有与其他产品做匿名对照。

运行 `npm run bench:replay -- review --holdout` 可在 `output/benchmark/review` 查看当前渲染器输出。回放用模型返回的标题作意图提示，原始请求的 SHA-256 和来源保存在 [sources.json](sources.json)。复用原模型记录，无需密钥。回放不等于重新生成。

## [投票系统](https://github.com/Veltara-Technologies/votesphere/issues/1) · 主链清楚，素材失衡

视线从前端沿蓝线走到入库，API 是明确的焦点。Redis 和 Node.js 太重，象标偏小。回读线和去重说明挤在同一条边上。

按卡片可用空间和素材填色调整视觉重量。文字基线保持一致。Node.js 仍带重复小字，底部说明依旧太贴线。

## [单机到多可用区](https://github.com/aiarchbootcamp-labs/Cloud-AI-Bootcamp-Cohort3-POD-2/issues/2) · 对照成立，内部难追

双栏能回答迁移前后发生了什么，但两边缺少相同的行锚点。右侧网关分线贴着子网边界，消息队列离调用方太远。左侧橙字提示了风险，却没逐项交代所有单点。

没有实质改善。需要跨视图对齐相同职责，并为风险说明预留独立列。

## [会员订阅时序](https://github.com/RMIT-Full-Stack-Development-2026A/Group7/issues/10) · 首图失败

分阶段的底色和五个参与者都合理。渲染器把多次调用吸到生命线中心和两端，读者无法判断先后。

修复薄矩形生命线的时间坐标和回调绑定，17 条消息各归其位，自调用保留。原稿能读，但参与者图标风格仍杂，跨列消息的文字偏小。

## [选课数据模型](https://github.com/josehorta21/nsc-coursemate/issues/1) · 适合放大审阅

六张表排成两行，橙色关联表让人先看到选课和先修关系。两条指向先修表的边有区分。手写小字不适合密集字段，右上角的数据库图标没有提供新信息。

保留原布局。原任务还要求 Mermaid、SQL 和仓库操作，此处仅评原生绘图。字段和约束属于模型建议，未经数据库验证。

## [事件处理流水线](https://github.com/OpenAgentHQ/repo-heart/issues/43) · 主线最强，支路偏挤

蓝线串起入口、编排、执行和决策。左边查重、右边提供方，能看出主次。编排节点两侧出线密集，日志长线贴近卡片。右上角空白偏多。

未解决支路拥挤。原文指定 flowchart TD，实际交付为自上而下的原生图。
