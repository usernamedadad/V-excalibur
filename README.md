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

## 为什么选择 V-excalibur

**换风格不用重新生成，换图标可以选中后让 AI 替换，文档能保留全文排成笔记，动画能导出后独立播放。** 这些操作都有现成入口，可以直接用上面的案例体验。

| 好在哪 | V-excalibur 的具体体验 | 官方 AI / MCP 的对应方式 |
| --- | --- | --- |
| **整图换风格，不再花一次模型调用** | 手绘、浓彩漫画、波普、简洁、现代卡片一键切换，也能统一圆角或直角；在本地完成，继续编辑原图 | 官方画布可编辑图形样式，MCP 可按指令调整图形 |
| **AI 改图时，直接复用你的素材** | 选中数据库，让 AI 换成素材库图标；自己的图形也能存为素材并设为 AI 优先使用，反复画同类图时直接复用 | 官方有公共与个人素材库；MCP 通过所连接的 AI 客户端调用绘图工具 |
| **文档直接变笔记，保留全文和代码** | Markdown、源码、DOCX 可按章节排成可编辑手绘笔记，保留正文、代码、表格；这一步不需要调用 AI | 官方 AI 介绍侧重从描述或资料生成图表；MCP 由宿主 AI 理解资料后绘图 |
| **图能动，导出后也能播放** | 播放连线流向，让对象沿路径移动、缩放或淡入淡出；导出动画 SVG 后可独立播放，用于解释过程 | 开源 MCP App 可流式展示绘图过程；Plus 支持演示稿与逐步显现 |
| **接自己的模型，无需 Plus 订阅** | 直接配置 OpenAI 兼容服务或 Anthropic 官方 API；已确认支持的模型可切换思考模式，也有免登录限额试用入口 | 官方网页 BYOK 属于 Plus；开源 MCP App 则使用宿主客户端的模型 |

对比参考官方[网页 AI 介绍](https://plus.excalidraw.com/ai)、[开源 MCP App](https://github.com/excalidraw/excalidraw-mcp) 与 [Plus MCP 工具说明](https://plus.excalidraw.com/docs/mcp/tools)，核对日期为 2026-12-04。开源 MCP App 与 Plus MCP 是不同入口。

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
