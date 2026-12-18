# 内置绘图模型实测

2026-12-15。在同一阿里云兼容接口使用本机测试密钥，两边均检查请求中的 `enable_thinking: true`、`reasoning_effort: low` 和 36,000 token 上限。每题保留第一轮结果。允许应用本身的工具调用和自动修正，每题上限三次上游请求，240 秒超时。下表按完成耗时计秒，含查库与纠错，不含浏览器导出。

**保留 Qwen4-Max。** 七题中 Qwen 完成六题，DeepSeek 完成四题。最后三题双方均完成，DeepSeek 在房产和理赔上更快，Qwen 在应用上云更快。样本量不足以推断总体胜率，没有核实实际账单。

| 需求 | Qwen4-Max | DeepSeek V4.1 Flash 1214 | Qwen 审阅 | DeepSeek 审阅 |
| --- | ---: | ---: | --- | --- |
| [river](https://github.com/ford-at-home/james-river-dashboard/issues/184) | 126.3 | 未完成 | 图层先后可读。长横排使服务说明撞在一起，数据源图标暗示了未要求的产品。未达发布标准。 | 思考阶段耗尽服务端输出预算，未见首批图元。 |
| [listys](https://github.com/ljaviertovar/listys-web-app/issues/130) | 67.2 | 94.2 | 异步流水线易辨认。多种颜色竞争视线，备用 OCR 的线压住标签，主体过于分散。 | 分区和 OCR 主备关系明确，但边界上方的线挤在一起，日志式小字过多，回写箭头绕远。 |
| [forge](https://github.com/ronaldarroyowatson/CourseForge/issues/9) | 未完成 | 未完成 | 首批图元等待超过三分钟，触及本次测试 240 秒时限。没有完整成图。 | 虽然出现了部分图元，输出未能完成。不可当作成功首图。 |
| [resort](https://github.com/alexeve05/Unspoken_Cues_Capstone/issues/11) | 76.3 | 未完成 | 前端、后端、外部和未来状态区分清楚。数据库文字压图标，虚线标签贴边，左下留白过多。 | 输出未完成。等待接近两分钟才出现部分图元。 |
| [claims](https://github.com/new-world-coder/claim-center/issues/6) | 111.9 | 94.2 | 主链、事务发件箱、分流、死信及灾备都能追踪。右端多分支仍挤在一起，缩略时图例太小。 | 主链简洁，消费者分流清楚，底部注释过重。部分托管服务被压缩为文字，信息密度不均。 |
| [cloud](https://github.com/kerfaiyass54/personal-blog/issues/40) | 51.4 | 64.8 | 平台服务与应用职责区分好。身份和消息线拥挤，独立的决策记录卡片割裂画面。替换托管数据库需要业务方确认。 | 读图顺序自然，右侧三个依赖便于比较。省略了部分职责，把托管服务当作兼容实现，服务替代需验证。 |
| [estate](https://github.com/AlbertZubovic/estatecore/issues/13) | 58.0 | 27.4 | 主线和模块层次清楚。通用外部系统图标重复，部署线穿过模块边界，部分业务模块是推断。 | 安全域明确。前端图标叠放，右下外部系统距离偏远。长产品名在原版出现断词。 |

前四题先在自带密钥模式测试，又按内置策略同题重测，使用通用提示。后三题首次使用内置策略，房产、应用上云命中了精简架构提示，理赔需求带明确样式要求，保留通用路径。输入取自公开 Issue 的连续原文，交付范围仅为原生图稿。评审知道模型身份。没有匿名跨产品对照。可查阅[请求来源、输入摘要、状态与上游请求数](runs.json)。

## README 收据识别图

这是单独的提示复测，未计入七题。相同的收据需求改用精简架构提示后，Qwen 用时 67.5 秒，DeepSeek 用时 28.7 秒。Qwen 将主备 OCR 分开展示，主线更容易追踪。后续使用相同记录重放，改进小尺寸深色图标、卡片排版、区域标题与正文可读性。写回和暂存路径仍有一处交叉。[查看可编辑文件](../../../public/showcase/receipt-architecture.excalidraw)。

```sh
node scripts/benchmark/replay.mjs receipt scripts/benchmark/models/receipt
```

回放使用模型返回的标题作为意图，重用现有记录，无需密钥。实测脚本另支持 `DIAGRAM_EFFORT=shared-low`，模型通过 `DIAGRAM_MODEL` 指定为 `qwen4-max` 或 `deepseek-v4.1-flash-1214`。实测会产生供应商调用，详见[基准说明](../README.md)。
