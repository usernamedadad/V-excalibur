<p align="center"><b>简体中文</b> · <a href="README.en.md">English</a></p>

<p align="center">
  <img src="public/brand/v-excalibur-blue.svg" alt="V-Excalibur Logo" width="80" height="86" />
</p>

<h1 align="center">V-Excalibur</h1>

<p align="center"><strong>面向自由绘图的 AI 工作台</strong></p>

<p align="center">
  用 AI 起稿，在 Excalidraw 中自由编辑，用 Mermaid 源码组织关系。<br />
  也能将文档排成手绘笔记，让图形、文字与素材留在同一张画布上。
</p>

<p align="center">
  <a href="https://v-excalibur.top/">在线体验</a> &nbsp; / &nbsp;
  <a href="public/showcase/overview.mp4">画布演示</a> &nbsp; / &nbsp;
  <a href="#案例">案例</a> &nbsp; / &nbsp;
  <a href="#快速开始">快速开始</a> &nbsp; / &nbsp;
  <a href="docs/README.md">使用文档</a>
</p>

![V-Excalibur](public/readme/cover.png)

## 可以做什么

- **AI 绘图**　描述想画的内容，或上传草图与资料。选中局部让 AI 修改，对照原图后再决定是否应用。
- **自由画布与源码绘图**　在 Excalidraw 中手绘、编辑原生图形，或用 Mermaid 源码组织流程和关系。
- **文档变成手绘笔记**　保留正文、代码和表格，按章节重新排进可编辑画布。
- **图表动画**　已有连线可播放流向。Excalidraw 还支持独立对象移动、缩放和透明度动画，可导出动画 SVG。
- **素材与外观复用**　从素材库插入组件，保存自己的图形，一键切换图表风格与框形，导出原生文件、SVG 或 PNG。

**不配置 API，也能自由绘图、查看与导出 Mermaid 源码、排版文档、管理素材和本地项目。** AI 功能支持接入自己的 OpenAI 兼容服务或 Anthropic 官方接口。

## 案例

<table width="100%">
  <tr>
    <td align="center" width="50%"><strong>收据识别架构</strong><br /><img src="public/showcase/receipt-architecture.png" alt="收据识别架构" width="460" /></td>
    <td align="center" width="50%"><strong>捉 Bug 的企鹅</strong><br /><img src="public/readme/penguin-bug-hunt.png" alt="捉 Bug 的企鹅" width="460" /></td>
  </tr>
  <tr>
    <td align="center" width="50%"><strong>产品发布规划</strong><br /><img src="public/readme/preview-release-mindmap.png" alt="产品发布规划" width="460" /></td>
    <td align="center" width="50%"><strong>文档手绘排版</strong><br /><img src="public/readme/document-notes.png" alt="文档手绘排版" width="460" /></td>
  </tr>
</table>

[在工作台浏览更多模板 →](https://v-excalibur.top/templates)

## 和编程 Agent 一起画图

通过模型上下文协议（MCP），你可以在编程工具里使用 V-Excalibur。Agent 读取你授权的项目代码，梳理调用关系，V-Excalibur 在本地 Excalidraw 画布上完成布局和连线。

你可以在图上手动加一个步骤，让 Agent 从这里接着画。讲解复杂流程时，还可以单独高亮一条路径，其他节点保持原位。

[查看演示与接入方式 →](https://v-excalibur.top/mcp)

## 快速开始

### 环境要求

- **Node.js 24.x**（最低 22.13）。文档解析和测试依赖需要较新的 Node.js，建议开发与部署统一使用 24。
- npm，以及支持 IndexedDB 的现代浏览器。

### 安装与启动

```bash
npm ci --legacy-peer-deps
npm run dev
```

在项目目录执行以上命令，打开 <http://localhost:3000>，选择「空白画布」即可开始。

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

[提交问题](https://github.com/usernamedadad/V-excalibur/issues/new) · [分享作品](https://github.com/usernamedadad/V-excalibur/issues/new?title=Showcase)

## 更多文档

- [使用指南](docs/getting-started.md) · [提示词写法](docs/prompting.md) · [素材库](docs/library.md) · [图片与文档](docs/attachments.md) · [EX 外观](docs/excalidraw-styles.md)
- [开发与架构](docs/development-and-architecture.md) · [自行部署](docs/deployment-and-experience.md)
- [完整文档目录](docs/README.md)

## 许可证

项目代码采用 [MIT](LICENSE) 许可证。

感谢 [Excalidraw](https://github.com/excalidraw/excalidraw)、[Mermaid](https://github.com/mermaid-js/mermaid) 及素材作者；也感谢 [Next AI Draw.io](https://github.com/dayuanjiang/next-ai-draw-io) 在 AI 绘图交互与素材使用上的启发，以及 [beautiful-mermaid](https://github.com/lukilabs/beautiful-mermaid) 在 Mermaid 外观设计上提供的启发。第三方依赖、字体与素材保留各自许可；内置素材来源见[素材目录](public/libraries/catalog.json)与[素材许可](public/libraries/LICENSE)。
