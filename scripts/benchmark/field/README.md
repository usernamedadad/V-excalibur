# 九张 Qwen4-Max 首图

2026-12-14 至 15 日，经实际流式生成路由请求 Qwen4-Max。九条输入共 16 次上游请求，包含素材工具往返。共得到九份绘图记录。浏览器回放同一份记录，比较排版和素材处理，不重复抽样挑图。

```sh
npm run bench:replay -- inspection --field
```

产物在 `output/benchmark/inspection/`，每例都有 PNG、可编辑的原图和几何报告。可先阅读[运行环境](../README.md)。CI 验证声明的端点、箭头总数、丢弃的关系和恢复后的引用。几何计数按实际结果报告，不代表语义正确。

## 来源和逐张复核

四条取自公开项目的绘图任务，使用原文的连续片段，移除后续文件操作或项目管理要求。表中另五条由公开系统文档整理，包含为评测指定的业务细节，不能当作真实用户原话。没有使用私有会话。以下时间为这一轮实测，单位为秒。

| 案例及来源 | 上游请求 | 首批图元 / 完成 | 逐张检查 |
| --- | ---: | ---: | --- |
| [WeatherWise](https://github.com/mayarkmkhlh/weatherwise/issues/18) | 1 | 8.0 / 14.5 | 需求只要框和箭头，未加装饰图标。原先两处说明压框，扩列后支路对齐。长英文仍拉宽画面。 |
| [FOODLOOP](https://github.com/Cedric-AL/FOODLOOP/issues/7) | 3 | 91.0 / 134.7 | 客户端、服务、第三方分区清楚。支付请求和回调仍与定位路径交叉两次，数据库图形的旧引用已清掉。技术栈需要项目方确认。 |
| [IntelliDoc](https://github.com/viktormandlbauer/intellidoc-platform/issues/12) | 1 | 61.8 / 85.0 | 三层 C4 共用一张纵向画布，文字已让开图标。第二、三层各有一对冲突，缩小阅读仍吃力。 |
| [CloudHunt](https://github.com/nainashee/sandcastle/issues/13) | 2 | 94.1 / 113.8 | 补测。单子节点的子网误作实体，修复后连线绕开说明。只画了一个可用区，地址和状态锁关系需要核对。三根图例箭头无绑定。 |
| [AWS 视频点播](https://docs.aws.amazon.com/solutions/latest/video-on-demand-on-aws/architecture-overview.html) | 3 | 71.2 / 106.1 | 媒体与控制流分层，两个桶可辨。小图标底纹更轻，首行标签偏小，完整图适合横屏。 |
| [Prometheus](https://prometheus.io/docs/introduction/overview/) | 2 | 54.7 / 70.3 | 拉取、推送和告警方向明确。去掉了重复的 Slack 标签。右上角图例仍靠近远端存储。 |
| [Airflow](https://airflow.apache.org/docs/apache-airflow/stable/core-concepts/overview.html) | 2 | 89.4 / 105.5 | 三对冲突已消除。API 到日志区的两条连接仍然紧凑。通用存储使用了特定云厂商图形，不能据此推断部署商。 |
| [Argo Rollouts](https://argo-rollouts.readthedocs.io/en/stable/features/analysis/) | 1 | 206.5 / 231.0 | 成功、回滚和人工暂停都能追踪，去掉了回路多余的折返。等待首批图元过久。 |
| [Stripe](https://docs.stripe.com/billing/subscriptions/webhooks) | 1 | 197.5 / 232.6 | 同步响应与异步处理分区明确。生命线在文字和激活条边缘断开并保留分组。23 条时序箭头使用坐标定位，不随参与者自动移动。 |

## 如何理解结果

前八例不含单列的 CloudHunt。在同一批生成记录上关闭本轮主要修复作对照，箭头总数两边均为 115。箭头说明压框从 13 处降至 0，文字重叠从 2 降至 0，线穿文字从 10 降至 0，线穿节点从 5 降至 0，重新载入后失效引用从 12 降至 0。冲突线对从 9 降至 4。时序图的背景辅助线也计入穿越。各项可能重叠，请勿相加。

CloudHunt 在第一轮优化后追加。首图出现两次线穿文字、五次穿过单组件子网和一次标签压框。修复了单子节点容器的判定。九例都参与过本轮检查或修改，后续应保留为回归集。没有同条件测试其他模型和网站。

公开任务仅随仓库提供绘图记录及简短场景描述，去掉模型过程说明。原文输入的 SHA-256 前十位分别见下表。用项目 Issue 正文从开头截取到下列标记之前，去掉首尾空白。正文若更新，摘要可能不再匹配。

| 输入 | 截止标记 | SHA-256 前缀 |
| --- | --- | --- |
| weather | `Export as` | `fce4dda2d1` |
| foodloop | `### 4.` | `ec23d309d2` |
| intellidoc | `## Tasks` | `1d9551bf6a` |
| cloudhunt | `- [ ] Export` | `28286bcf55` |

如需重新请求模型，文档整理的五例可直接使用 `bench:live`。外部输入可把 `DIAGRAM_CASES` 指向本地 JSON 数组文件，每条包含 `name` 和 `prompt`。仅在明确愿意把该提示发给模型供应商时开启。重跑会产生费用，结果可能变化。
