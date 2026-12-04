<p align="center"><b>简体中文</b> · <a href="README.en.md">English</a></p>

<p align="center">
  <img src="public/brand/v-excalibur-blue.svg" alt="V-excalibur Logo" width="80" height="86" />
</p>

<h1 align="center">V-excalibur</h1>

<p align="center"><strong>面向自由绘图的 AI 工作台</strong></p>

<p align="center">
  用 AI 起稿，在 Excalidraw 中自由编辑，用 Mermaid 源码组织关系。<br />
  也能将文档排成手绘笔记，让图形、文字与素材留在同一张画布上。
</p>

<p align="center">
  <a href="https://v-excalibur.top"><b>在线体验 ↗</b></a> &nbsp; / &nbsp;
  <a href="#快速开始"><b>快速开始 ↗</b></a> &nbsp; / &nbsp;
  <a href="#画布演示">画布演示</a> &nbsp; / &nbsp;
  <a href="#案例">案例</a> &nbsp; / &nbsp;
  <a href="docs/README.md">使用文档</a>
</p>

---

如果你也是一个 **Excalidraw 游戏的爱好者**，喜欢随手画、反复改，也希望 AI 能帮忙起稿和调整，欢迎试试这个项目。让 AI 画出草稿，再继续自由编辑、复用素材。
<p align="center"><em>Now, step up your V-Excalibur game.</em></p>

<p align="center"><sub>⭐ 喜欢这个项目，欢迎点个 Star。期待你的<a href="https://github.com/usernamedadad/V-excalibur/issues/new">反馈</a>和<a href="https://github.com/usernamedadad/V-excalibur/issues/new?title=%E4%BD%9C%E5%93%81%E5%88%86%E4%BA%AB">作品</a>，也欢迎<a href="https://github.com/usernamedadad/V-excalibur/compare">一起把它做得更好</a>。</sub></p>

![V-excalibur 功能概览：自由画布、AI 辅助、文档排版、源码绘图、素材复用与本地工作区](public/brand/readme-overview-v3.png)

<p align="center"><sub>项目概念插画；实际画布操作见下方演示。</sub></p>

## ✨ 可以做什么

- **AI 起稿与修改**：用自然语言、图片或资料生成图表，继续对话修改，也能选中 EX 图形局部调整。
- **自由画布与源码绘图**：在 Excalidraw 中手绘、编辑原生图形，或用 Mermaid 源码组织流程和关系。
- **文档变成手绘笔记**：保留正文、代码和表格，按章节重新排进可编辑画布。
- **图表动画**：已有连线可播放流向；Excalidraw 还支持独立对象移动、缩放和透明度动画，可导出动画 SVG。
- **素材与外观复用**：保存自己的图形，一键切换图表风格与框形，导出原生文件、SVG 或 PNG。

**不配置 API，也能自由绘图、查看与导出 Mermaid 源码、排版文档、管理素材和本地项目。** AI 功能支持接入自己的 OpenAI 兼容服务或 Anthropic 官方接口。

## 为什么选择 V-excalibur

**把资料整理、AI 起稿、手动修改和动态演示放在同一个网页里。** 你可以让 AI 画出系统草稿，选中数据库换成素材，再切换整图风格；也可以把一篇文档直接排成保留正文、代码和表格的手绘笔记。

| 你关心的事 | V-excalibur | Excalidraw 官方 MCP（开源 App / Plus） | Excalidraw 网页 AI / Plus |
| --- | --- | --- | --- |
| 使用流程 | 网页内对话、选区 AI 修改与手动编辑 | 在 AI 客户端中连接 MCP，用现有对话上下文绘图；可打开编辑器 | 在官方白板中生成并继续编辑 |
| 资料处理 | 文档、图片、链接作为绘图参考；原文也能直接排成可编辑手绘笔记 | 由宿主 AI 读取资料，再调用绘图工具 | 文字生成图表，也可借助 Agent / MCP 使用外部资料 |
| 素材与外观 | 内置与个人素材供 AI 复用；一键切换整图风格和框形 | 通过 AI 指令生成、调整画布内容 | 公共与个人素材库、画布样式编辑 |
| Mermaid 怎么用 | 独立源码模式，可持续修改、预览、切换外观与导出 | Plus MCP 可从 Mermaid 或语义描述生成图表 | 将 Mermaid 转为可编辑的 Excalidraw 图元 |
| 演示与交付 | 连线流向、对象动画，可导出独立播放的动画 SVG | 开源 App 支持流式绘图展示；Plus 支持演示稿与逐步显现 | Plus 支持帧演示，以及 PDF / PPTX 导出 |
| 模型与工作区 | 免登录试用内置模型（限额）或接入自己的 API；本地项目与备份，可自行部署 | 使用宿主 AI 客户端的模型；Plus MCP 可管理云工作区 | 免费版预设 AI；Plus 支持 BYOK、云保存与团队协作 |

如果你希望在画图时随时调用 AI、复用自己的素材，并把图稿继续做成笔记或动态演示，可以直接从 V-excalibur 开始。

对比依据：截至 2026-12-04 的官方公开资料。[开源 MCP App](https://github.com/excalidraw/excalidraw-mcp) 与 [Plus MCP](https://plus.excalidraw.com/docs/mcp) 是不同入口，Plus 的图表与演示能力见[工具说明](https://plus.excalidraw.com/docs/mcp/tools)；网页 AI 及模型配置见[官方介绍](https://plus.excalidraw.com/ai)。

## 选哪种画布

| 模式 | 适合的图与创作方式 |
| --- | --- |
| **Excalidraw** | 架构与网络拓扑、UI 线框与网页组件、终端、目录树、数据结构和自由图解。AI 可以查库复用素材，也可以组合原生图形绘制，生成后可逐个调整。 |
| **Mermaid** | 流程图、时序图、状态图、ER 图、Git 图等关系明确的图表，适合通过源码维护结构和切换外观。 |

无论是讨论系统方案、准备课程与知识分享，还是反复修改一张图，都可以按自己的表达方式选择画布。

## 素材库

内置 1,332 项可编辑素材，涵盖云平台、开发工具、界面组件与专业符号。可以手动插入，也可以让 AI 按需使用。自己的图形可保存为个人素材；缺少图标时，也能重绘参考截图或导入原生图稿。详见[素材库指南](docs/library.md)。

## 画布演示

https://github.com/user-attachments/assets/f3fc15cc-9425-424c-82b3-b24373602b62

[演示与操作指南](docs/README.md)

## 案例

案例使用 **Qwen4-Max** 测试出图，仅供效果参考。

<table width="100%"><tr><th align="center" width="50%">Azure AKS 微服务架构</th><th align="center" width="50%">城市空气质量监测平台</th></tr>
<tr><td align="center" valign="middle" width="50%"><a href="public/gallery/azure-aks.png"><img alt="Azure AKS 微服务架构" src="public/readme/preview-azure-aks.png" width="480"/></a></td><td align="center" valign="middle" width="50%"><a href="public/gallery/air-quality-platform.png"><img alt="城市空气质量监测平台" src="public/readme/preview-air-quality-platform.png" width="480"/></a></td></tr>
<tr><td align="center" width="50%"><a href="public/gallery/azure-aks.excalidraw">可编辑文件</a></td><td align="center" width="50%"><a href="public/gallery/air-quality-platform.excalidraw">可编辑文件</a></td></tr>
<tr><th align="center" width="50%">海绵宝宝 · 创意绘图</th><th align="center" width="50%">Kubernetes 网店部署</th></tr>
<tr><td align="center" valign="middle" width="50%"><a href="public/templates/cases/sponge-character.png"><img alt="海绵宝宝 · 创意绘图" src="public/readme/preview-sponge-character.png" width="480"/></a></td><td align="center" valign="middle" width="50%"><a href="public/gallery/kubernetes-shop.svg"><img alt="Kubernetes 网店部署" src="public/readme/preview-kubernetes-shop.svg" width="480"/></a></td></tr>
<tr><td align="center" width="50%"><a href="public/templates/cases/sponge-character.png">查看大图</a></td><td align="center" width="50%"><a href="public/gallery/kubernetes-shop.svg">流向动画</a> · <a href="public/gallery/kubernetes-shop.excalidraw">可编辑文件</a></td></tr>
<tr><th align="center" width="50%">文件上传组件</th><th align="center" width="50%">产品发布规划思维导图</th></tr>
<tr><td align="center" valign="middle" width="50%"><a href="public/templates/cases/upload-widget.png"><img alt="文件上传组件" src="public/readme/preview-upload-widget.png" width="480"/></a></td><td align="center" valign="middle" width="50%"><a href="public/gallery/release-mindmap.png"><img alt="产品发布规划思维导图" src="public/readme/preview-release-mindmap.png" width="480"/></a></td></tr>
<tr><td align="center" width="50%"><a href="public/templates/cases/upload-widget.png">查看大图</a></td><td align="center" width="50%"><a href="public/gallery/release-mindmap.excalidraw">可编辑文件</a></td></tr>
</table>

### 文档手绘排版

将 Markdown 的正文、代码和表格排成可编辑的手绘笔记。

![文档手绘排版：Python 类与对象](public/readme/document-notes.png)

[原始 Markdown](public/readme/document-notes.md) · [可编辑文件](public/readme/document-notes.excalidraw)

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
