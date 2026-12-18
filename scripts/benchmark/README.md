# Native drawing benchmark

[九张复杂首图与逐张复核](field/README.md) · [MCP 接入与工具对照](../mcp/README.md)

五个公开案例来自 Qwen4-Max。每个案例包含输入、模型返回的绘图记录和调用统计。回放使用浏览器里的 Excalidraw 转换器和项目自带素材。改图还会复用编辑器的依赖分组。

## 无需模型的回放

在仓库根目录安装依赖后运行。Windows 默认使用 Edge。在 Linux 或 macOS 上可将环境变量 `CHROME_CHANNEL` 设为已安装的 `chrome`。

```sh
npm run bench:replay -- candidate
```

打开 `output/benchmark/candidate/` 中的 PNG、原生文件和检查报告。用不同的运行名保留两次结果。默认套件会检查各条连线的起止 ID、丢弃的关系、文字遮挡、连线冲突、缺失引用、改图范围以及 Excalidraw 重新加载图元后的指标。CI 只运行固定记录。

| 场景 | 真实上游请求数 | 第一批图元 | 服务完成 | 验证重点 |
| --- | ---: | ---: | ---: | --- |
| checkout | 2 | 21.2 s | 31.3 s | 两个判断和失败分支，9 条连线 |
| events | 2 | 27.9 s | 36.0 s | Kafka 分发，6 条连线 |
| shop | 2 | 64.9 s | 87.8 s | 15 个素材实例，13 条连线 |
| rename | 1 | 2.4 s | 2.4 s | 只改选中的备货文字 |
| restyle | 1 | 5.5 s | 6.2 s | 修改标题和库存服务背景，保留 6 条连线 |

时间来自一次服务端采样，包含工具调用。第一批图元到达后，浏览器还需要排版。短片对生成过程加速，并对输入和镜头做了编排。

### 同一份网店记录的两次排版

| 检查项 | 原排版 | 新排版 |
| --- | ---: | ---: |
| 文字重叠 | 1 | 0 |
| 连线经过文字 | 7 | 0 |
| 连线经过无关节点 | 4 | 0 |
| 交叉、共线或端点过近的连线对 | 6 | 0 |
| 保留起止绑定的业务连线 | 13 | 13 |

[原排版](shop-before.png) · [新排版](shop-after.png) · [原始绘图记录](cases/shop.records.json) · [原生文件](../../public/showcase/shop.excalidraw)

图标内部的箭头不计入业务连线。几何检查使用测量边界，跳过曲线、旋转连线和自动转折线。遮挡报告最多保留 50 个问题。检查可以发现回归。仍需人工核对需求是否遗漏、阅读顺序、标签可读性和视觉层次。这个案例参与了开发，不能据此推断陌生任务或跨模型排名。

## 实时运行

实时模式使用环境变量 `DASHSCOPE_API_KEY`，只向阿里云北京的 Qwen4-Max 发送单个公开案例。每次运行最多发送三次上游请求，含工具往返与重试，可能计费。指定未使用的运行名。评测不会读取浏览器中的项目或个人素材。

```sh
npm run bench:live -- events trial
npm run bench:replay -- trial-render output/benchmark/trial-events
```

自定义记录不使用固定套件的图元 ID 断言。贡献新案例时，请附最小提示词、预期关系和脱敏后的实际图稿。请勿附上 API Key、原始请求头或私有图稿。

## Web 与 MCP 双入口检查

使用公开需求的 JSON 数组。每项包含 `name`、`prompt` 和来源链接 `source`。使用新标签保留第一次输出。下列 live 命令会请求阿里云 Qwen4-Max 并产生费用。密钥依次读取项目 .env.local 的 DASHSCOPE_API_KEY、北京 DashScope 接入点的 LLM_API_KEY、进程的 DASHSCOPE_API_KEY。

```powershell
$env:DIAGRAM_CASES = 'output/benchmark/field18.json'
$env:DIAGRAM_EFFORT = 'low'
npm run bench:live -- picker fresh-web
npm run bench:replay -- fresh-preview output/benchmark/fresh-web-picker
npm run mcp:pack
node scripts/benchmark/mcp-live.mjs $env:DIAGRAM_CASES output/mcp/package/scripts/mcp/server.mjs fresh-mcp picker
$env:DIAGRAM_TOOL = 'scene_create'
node scripts/benchmark/mcp-live.mjs $env:DIAGRAM_CASES output/mcp/package/scripts/mcp/server.mjs fresh-art states
```

网页评测直接调用生成路由，再用浏览器渲染原始事件。MCP 评测读取工具的输入规范，由模型返回 JSON 参数，测试程序只调用预选的 diagram_create 或 scene_create。它不验证第三方 Agent 的自主工具选择。复查时同时查看原始输入、图稿、质量报告和前端实际显示，记录缺失标签、错误关系、手动重试和失败，避免只统计成功样本。
