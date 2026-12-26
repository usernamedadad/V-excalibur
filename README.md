<p align="center"><b>简体中文</b> · <a href="README.en.md">English</a></p>

<p align="center">
  <img src="public/brand/v-excalibur-blue.svg" alt="V-Excalibur Logo" width="80" height="86" />
</p>

<h1 align="center">V-Excalibur</h1>

<p align="center"><strong>面向自由绘图的 AI 工作台</strong></p>

<p align="center">
  <a href="https://v-excalibur.top/">在线体验</a> &nbsp; / &nbsp;
  <a href="#画布演示">画布演示</a> &nbsp; / &nbsp;
  <a href="#案例">案例</a> &nbsp; / &nbsp;
  <a href="#快速开始">快速开始</a> &nbsp; / &nbsp;
  <a href="docs/README.md">使用文档</a>
</p>

![V-Excalibur](public/readme/cover.png)

## 可以做什么

- **AI 绘图**　描述想画的内容，或上传草图与资料。可以直接问 AI 图里的内容，也可以选中局部让它修改。
- **自由画布与源码绘图**　在 Excalidraw 中手绘、编辑原生图形，或用 Mermaid 源码组织流程和关系。
- **文档变成手绘笔记**　保留正文、代码和表格，按章节重新排进可编辑画布。
- **图表动画**　已有连线可播放流向。Excalidraw 还支持独立对象移动、缩放和透明度动画，可导出动画 SVG。
- **素材与外观复用**　从素材库插入组件，保存自己的图形，一键切换图表风格与框形，导出原生文件、SVG 或 PNG。

**不配置 API，也能自由绘图、查看与导出 Mermaid 源码、排版文档、管理素材和本地项目。** AI 功能支持接入自己的 OpenAI 兼容服务或 Anthropic 官方接口。

## 选哪种画布

| 模式 | 适合的图与创作方式 |
| --- | --- |
| **Excalidraw** | 架构与网络拓扑、UI 线框与网页组件、终端、目录树、数据结构和自由图解。AI 可以查库复用素材，也可以组合原生图形绘制，生成后可逐个调整。 |
| **Mermaid** | 流程图、时序图、状态图、ER 图、Git 图等关系明确的图表，适合通过源码维护结构和切换外观。 |

## 素材库

从画布右上角打开素材库，可以直接插入云服务图标、界面组件和手绘符号。插入后仍能拆开编辑。也可以在描述中点名某个组件，或选中已有图形让 AI 替换。

自己画的组件可以保存到「我的素材」，勾选「AI 优先使用此素材」后，绘图助手会优先考虑它。想和团队共用一套图标，可以跨分类选择，导出为 `.excalidrawlib` 素材包。[素材库指南](docs/library.md)

## 画布演示

https://github.com/user-attachments/assets/1f83f80d-6309-44c7-b5d4-6b25672f5bc5

[下载视频 · 39 秒](https://raw.githubusercontent.com/usernamedadad/V-excalibur/main/public/showcase/overview.mp4) · [中文字幕](public/showcase/overview.zh.vtt) · [打开演示中的收据架构图](https://v-excalibur.top/templates?preview=receipt-ocr)

从上传收据到识别结果，先画出完整流程，再选中备用服务改成橙色。接着切换到「现代卡片」，沿箭头播放请求的流向。

## 案例

<table width="100%">
<tr><td align="center" width="50%"><a href="public/gallery/studio/cloud-delivery.png"><img src="public/gallery/studio/cloud-delivery.png" alt="AWS 生产环境部署架构" width="100%"/></a><br/><a href="public/gallery/studio/cloud-delivery.png">AWS 生产环境部署架构</a></td><td align="center" width="50%"><a href="public/gallery/studio/mcp-renderer.png"><img src="public/gallery/studio/mcp-renderer.png" alt="网页画布 × 编程助手：共用原生渲染器" width="100%"/></a><br/><a href="public/gallery/studio/mcp-renderer.png">网页画布 × 编程助手：共用原生渲染器</a></td></tr>
<tr><td align="center" width="50%"><a href="public/readme/gallery-registration-login.png"><img src="public/readme/gallery-registration-login.png" alt="用户注册与登录流程" width="100%"/></a><br/><a href="public/readme/gallery-registration-login.png">用户注册与登录流程</a></td><td align="center" width="50%"><a href="public/readme/gallery-installation-journey.png"><img src="public/readme/gallery-installation-journey.png" alt="文档安装、配置与使用旅程" width="100%"/></a><br/><a href="public/readme/gallery-installation-journey.png">文档安装、配置与使用旅程</a></td></tr>
<tr><td align="center" width="50%"><a href="public/readme/mcp-optim.png"><img src="public/readme/mcp-optim.png" alt="优化算法：失败案例与算法选择" width="100%"/></a><br/><a href="public/readme/mcp-optim.excalidraw">优化算法：失败案例与算法选择</a></td><td align="center" width="50%"><a href="public/readme/gallery-lightbulb-laser-staged.svg"><img src="public/readme/gallery-lightbulb-laser-staged.svg" alt="灯泡与激光 · 动画" width="100%"/></a><br/>灯泡与激光 · 动画 · <a href="public/readme/gallery-lightbulb-laser-original.png">原图</a></td></tr>
<tr><td align="center" width="50%"><a href="public/readme/gallery-receipt-ocr-platform.png"><picture><source media="(prefers-reduced-motion: reduce)" srcset="public/readme/gallery-receipt-ocr-platform.png"/><img src="public/readme/gallery-receipt-ocr-native-flow.svg" alt="收据 OCR 平台架构总览" width="100%"/></picture></a><br/><a href="public/readme/gallery-receipt-ocr-platform.png">收据 OCR 平台架构总览</a></td><td align="center" width="50%"><a href="public/templates/cases/sponge-character.png"><img src="public/readme/preview-sponge-character.png" alt="海绵宝宝 · 自由绘图" width="100%"/></a><br/><a href="public/templates/cases/sponge-character.png">海绵宝宝 · 自由绘图</a></td></tr>
</table>

**动画示例**　[Kubernetes 网店流向动画](public/gallery/studio/kubernetes-shop.svg) · [可编辑原稿](public/gallery/studio/kubernetes-shop.excalidraw) · [DDoS 对象动画](public/gallery/studio/ddos-objects.svg)

### 文档手绘排版

将 Markdown 的正文、代码和表格排成可编辑的手绘笔记。

<img src="public/readme/cache.png" alt="缓存旁路模式" width="480"/>

[原始 Markdown](public/readme/cache.md) · [可编辑文件](public/readme/cache.excalidraw)

## 编辑、演示与保存

| 想做什么 | 在工作台里怎么做 |
| --- | --- |
| 给同一张图换个风格 | 在顶部切换手绘、波普或现代卡片等风格，也能统一圆角和直角。切换外观不消耗模型额度。 |
| 只改图里的一部分 | 选中图形并说明改法。普通修改自动保存，可在对应回复下撤销或恢复。可能误删内容时会先请你确认。锁定的图形会受到保护。 |
| 给别人讲清流程 | 播放箭头流向，或让对象沿路径移动、缩放、淡入淡出。导出动画 SVG 后可以独立播放。 |
| 留下能继续改的原稿 | 导出 Excalidraw 原稿或 Mermaid 源码。换设备、清理浏览器数据前，在「我的项目」中备份工作区。 |

## V-Excalibur MCP · 和编程 Agent 一起画图

直接告诉 Agent 你想画什么。打开本地画布链接可以看它逐步绘图，切到后台也能继续。你可以手动修改，再让 Agent 读取最新画布接着画。关闭会话前可下载原稿。

https://github.com/user-attachments/assets/72603ccd-cb10-4366-8171-e227e97b4103

### 让 Agent 帮你安装

本机需要 Node.js 22 或 24 和 npm。把下面这段话发给能修改项目配置的 Agent。绘图服务在本机运行，无需另配模型密钥。

```text
请只为当前项目接入 V-Excalibur MCP，保留已有的 MCP 配置。
使用 stdio，启动命令为 npx -y https://v-excalibur.top/downloads/v-excalibur-mcp-1.4.7.tgz
如果只能修改全局配置，先问我。接入后检查绘图工具是否可用，打开实时画布。
如果需要我重新连接客户端，请告诉我怎么做。
```

[查看各客户端配置与手动安装步骤](https://v-excalibur.top/mcp#install)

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
