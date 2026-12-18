<p align="center"><b>简体中文</b> · <a href="README.en.md">English</a></p>

[![V-Excalibur](public/readme/cover.png)](https://v-excalibur.top/)


<p align="center">
  <a href="https://v-excalibur.top/"><b>在线绘图 ↗</b></a> &nbsp; · &nbsp;
  <a href="public/showcase/overview.mp4"><b>观看演示</b></a> &nbsp; · &nbsp;
  <a href="#快速开始">本地运行</a> &nbsp; · &nbsp;
  <a href="#案例">案例</a> &nbsp; · &nbsp;
  <a href="docs/README.md">文档</a>
</p>

[![从一句话到收据架构图，局部修改、切换风格与流向演示](public/showcase/overview.png)](public/showcase/overview.mp4)

[试画这只企鹅 ↗](https://v-excalibur.top/?template=debugging-penguin) · [下载可编辑原图](public/showcase/penguin.excalidraw) · [回放复杂架构案例](scripts/benchmark/field/README.md) · [五张新需求的首图复核](scripts/benchmark/holdout/README.md)

## ✨ 可以做什么

- **AI 绘图**：描述节点和关系，或上传草图与资料。AI 逐步画出图形和连线。
- **自由画布与源码绘图**：在 Excalidraw 中手绘、编辑原生图形，或用 Mermaid 源码组织流程和关系。
- **文档变成手绘笔记**：保留正文、代码和表格，按章节重新排进可编辑画布。
- **图表动画**：已有连线可播放流向；Excalidraw 还支持独立对象移动、缩放和透明度动画，可导出动画 SVG。
- **素材与外观复用**：保存自己的图形，一键切换图表风格与框形，导出原生文件、SVG 或 PNG。

**不配置 API，也能自由绘图、查看与导出 Mermaid 源码、排版文档、管理素材和本地项目。** AI 功能支持接入自己的 OpenAI 兼容服务或 Anthropic 官方接口。

## 选哪种画布

| 模式 | 适合的图与创作方式 |
| --- | --- |
| **Excalidraw** | 架构与网络拓扑、UI 线框与网页组件、终端、目录树、数据结构和自由图解。AI 可以查库复用素材，也可以组合原生图形绘制，生成后可逐个调整。 |
| **Mermaid** | 流程图、时序图、状态图、ER 图、Git 图等关系明确的图表，适合通过源码维护结构和切换外观。 |

无论是讨论系统方案、准备课程与知识分享，还是反复修改一张图，都可以按自己的表达方式选择画布。

## 素材库

内置 1,420 项可编辑素材，涵盖云平台、开发工具、界面组件与专业符号。可以手动插入，也可以让 AI 按需使用。自己的图形可保存为个人素材；缺少图标时，也能重绘参考截图或导入原生图稿。详见[素材库指南](docs/library.md)。

点击「打包素材」，跨分类选择常用组件，导出一个可复用的 `.excalidrawlib` 素材包。

## 为什么用 V-Excalibur MCP

**你和 Agent 操作的是同一张画布。** 让 OpenCode 读反馈处理代码，画出提交、校验和保存流程。你添一个「人工复核」，再说「从我刚画的人工复核向右接一个邮件通知」。

[![OpenCode × V-Excalibur MCP](public/showcase/mcp-demo.jpg)](public/showcase/mcp-demo.mp4)

| 同一个任务 | [Excalidraw 官方 MCP](https://github.com/excalidraw/excalidraw-mcp) | V-Excalibur MCP |
| --- | --- | --- |
| 画出 Web 和 App 共用的后端 | Agent 在 `create_view` 中描述图元、位置和箭头 | Agent 提供 `Web → API → DB` 和 `App → API → DB`，自动合并为四个节点、三条连线 |
| 给同事讲解 | 在支持 MCP Apps 的对话里看绘制过程，全屏交互编辑 | 从 API 反查上游，在原布局高亮两条路径，导出可切换路径的离线 HTML |
| 继续改图 | 在画布中调整图形 | 保留关系数据，Agent 可以修改关系、复查预览，也能交付原生 Excalidraw 文件 |

[观看 OpenCode 与画布实时协作](public/showcase/mcp-demo.mp4) · [按客户端安装](https://v-excalibur.top/mcp#install) · [下载离线演示](public/downloads/architecture.html) · [本地安装与验证](scripts/mcp/README.md)

在 Codex、Claude Code、Cursor 或 Antigravity 中打开项目，把这句话交给有本机执行权限的 Agent。

> 请按本仓库 scripts/mcp/README.md 安装 V-Excalibur MCP，保留其他服务的配置。连接后画出网页和 Agent 各自如何生成图稿，高亮共用的渲染器。给我 PNG、可编辑原稿和离线演示。

| 两条路径共用一个渲染器 | 只讲 Agent 如何导出文件 |
| --- | --- |
| [![完整架构](public/readme/agent-architecture.png)](public/readme/agent-architecture.excalidraw) | [![高亮路径](public/readme/mcp-path-1.png)](public/downloads/architecture.html) |

[![市政工单的上报、清运、复核与结算](public/readme/mcp-safai.png)](public/readme/mcp-safai.excalidraw)

[市政工单需求](https://github.com/TheVicky1/Safai_OS/issues/150) · [本地插件架构](public/readme/mcp-omni.png) · [模型调用与校验](public/readme/mcp-triage.png) · [复现三张图](scripts/mcp/gallery.mjs)

沿箭头追踪上下游，切换路径时整张图保持原位。导出离线 HTML，收件人可以逐条查看路径、下载原稿。

[接入 MCP 并试跑发布链路 →](scripts/mcp/README.md)

### 用 MCP 画讲义和产品原型

| 优化算法选择指南 | PowerGuard 移动端原型 |
| --- | --- |
| [![Optimization](public/readme/mcp-optim.png)](public/readme/mcp-optim.png) | [![PowerGuard](public/readme/mcp-power.png)](public/readme/mcp-power.png) |
| [↓ Optimization.excalidraw](public/readme/mcp-optim.excalidraw) | [↓ PowerGuard.excalidraw](public/readme/mcp-power.excalidraw) |

## 案例

### 一张收据从上传到识别

[![收据识别架构](public/showcase/receipt-architecture.png)](public/showcase/receipt-architecture.png)

[在工作台打开](https://v-excalibur.top/templates?preview=receipt-ocr) · [下载原稿](public/showcase/receipt-architecture.excalidraw) · [原始需求](https://github.com/ljaviertovar/listys-web-app/issues/130)

<table width="100%"><tr><th align="center" width="50%">Azure AKS 微服务架构</th><th align="center" width="50%">城市空气质量监测平台</th></tr>
<tr><td align="center" valign="middle" width="50%"><a href="public/gallery/azure-aks.png"><img alt="Azure AKS 微服务架构" src="public/readme/preview-azure-aks.png" width="480"/></a></td><td align="center" valign="middle" width="50%"><a href="public/gallery/air-quality-platform.png"><img alt="城市空气质量监测平台" src="public/readme/preview-air-quality-platform.png" width="480"/></a></td></tr>
<tr><td align="center" width="50%"><a href="https://v-excalibur.top/templates?preview=azure-aks">打开模板</a> · <a href="public/gallery/azure-aks.excalidraw">可编辑文件</a></td><td align="center" width="50%"><a href="https://v-excalibur.top/templates?preview=air-quality-platform">打开模板</a> · <a href="public/gallery/air-quality-platform.excalidraw">可编辑文件</a></td></tr>
<tr><th align="center" width="50%">海绵宝宝 · 创意绘图</th><th align="center" width="50%">Kubernetes 网店部署</th></tr>
<tr><td align="center" valign="middle" width="50%"><a href="public/templates/cases/sponge-character.png"><img alt="海绵宝宝 · 创意绘图" src="public/readme/preview-sponge-character.png" width="480"/></a></td><td align="center" valign="middle" width="50%"><a href="public/gallery/kubernetes-shop.svg"><img alt="Kubernetes 网店部署" src="public/readme/preview-kubernetes-shop.svg" width="480"/></a></td></tr>
<tr><td align="center" width="50%"><a href="public/templates/cases/sponge-character.png">查看大图</a></td><td align="center" width="50%"><a href="public/gallery/kubernetes-shop.svg">流向动画</a> · <a href="https://v-excalibur.top/templates?preview=kubernetes-shop">打开模板</a> · <a href="public/gallery/kubernetes-shop.excalidraw">可编辑文件</a></td></tr>
<tr><th align="center" width="50%">文件上传组件</th><th align="center" width="50%">产品发布规划思维导图</th></tr>
<tr><td align="center" valign="middle" width="50%"><a href="public/templates/cases/upload-widget.png"><img alt="文件上传组件" src="public/readme/preview-upload-widget.png" width="480"/></a></td><td align="center" valign="middle" width="50%"><a href="public/gallery/release-mindmap.png"><img alt="产品发布规划思维导图" src="public/readme/preview-release-mindmap.png" width="480"/></a></td></tr>
<tr><td align="center" width="50%"><a href="public/templates/cases/upload-widget.png">查看大图</a></td><td align="center" width="50%"><a href="https://v-excalibur.top/templates?preview=release-mindmap">打开模板</a> · <a href="public/gallery/release-mindmap.excalidraw">可编辑文件</a></td></tr>
</table>

### 文档手绘排版

将 Markdown 的正文、代码和表格排成可编辑的手绘笔记。

![文档手绘排版：Python 类与对象](public/readme/document-notes.png)

[原始 Markdown](public/readme/document-notes.md) · [可编辑文件](public/readme/document-notes.excalidraw)

## 哪些操作需要模型

| 任务 | 是否调用模型 |
| --- | --- |
| 打开原生模板副本、拖动图形、切换风格与框形、播放流向、导出 | 无需模型 |
| 将 Markdown、源码或 DOCX 原文排成手绘笔记 | 无需模型 |
| 根据文字生成图表，修改选区，用自己的素材替换节点 | 需要模型 |
| 在 Excalidraw 文字修改完成后切换原图与修改稿、应用或放弃 | 无额外调用 |

已有图稿也能继续修改。在 Excalidraw 中选中局部，描述改动，比较原图和修改稿后再决定是否应用。[操作指南](docs/getting-started.md#核对-ai-改动)

[提交问题](https://github.com/usernamedadad/V-excalibur/issues/new) · [分享作品](https://github.com/usernamedadad/V-excalibur/issues/new?title=Showcase) · [参与开发](docs/development-and-architecture.md)

<a id="快速开始"></a>

## 🚀 快速开始

### 环境要求

- **Node.js 24.x**（最低 22.13）。文档解析和测试依赖需要较新的 Node.js，建议开发与部署统一使用 24。
- npm，以及支持 IndexedDB 的现代浏览器。

### 安装与启动

```bash
npm ci --legacy-peer-deps
npm run dev
```

在项目目录执行以上命令，打开 <http://localhost:3000>，选择 **打开空白画布**即可开始。

使用 AI 时，从侧边栏进入 **设置 → 模型**，接入自己的 API，然后输入需求并发送。模型连接、附件导入与备份操作见[使用指南](docs/getting-started.md)。

## 本地开发

```bash
npm run dev             # 开发服务，默认端口 3000
npm test                # 自动测试
npx tsc --noEmit        # 类型检查
npm run lint            # ESLint



npm run build           # 生产构建
```

技术栈：Next.js 15、React 19、TypeScript、Tailwind CSS 4、Zustand、Dexie、Excalidraw 与 Mermaid。测试使用 Vitest 和 fake-indexeddb。

欢迎提交问题与改进。反馈生成效果时，请附提示词、模型名称及截图或脱敏的图文件；涉及交互的修改请同时验证编辑、撤销、导出与保存重开。请勿提交 API Key、真实环境文件或浏览器认证数据。

## 部署

支持 Node.js 与 Docker 部署。运行方式和配置见[自行部署指南](docs/deployment-and-experience.md)。

## 更多文档

- [使用指南](docs/getting-started.md) · [提示词写法](docs/prompting.md) · [素材库](docs/library.md) · [图片与文档](docs/attachments.md) · [EX 外观](docs/excalidraw-styles.md)
- [开发与架构](docs/development-and-architecture.md) · [自行部署](docs/deployment-and-experience.md)
- [完整文档目录](docs/README.md)

## 许可证

项目代码采用 [MIT](LICENSE) 许可证。

感谢 [Excalidraw](https://github.com/excalidraw/excalidraw)、[Mermaid](https://github.com/mermaid-js/mermaid) 及素材作者；也感谢 [Next AI Draw.io](https://github.com/dayuanjiang/next-ai-draw-io) 在 AI 绘图交互与素材使用上的启发，以及 [beautiful-mermaid](https://github.com/lukilabs/beautiful-mermaid) 在 Mermaid 外观设计上提供的启发。第三方依赖、字体与素材保留各自许可；内置素材来源见[素材目录](public/libraries/catalog.json)与[素材许可](public/libraries/LICENSE)。
