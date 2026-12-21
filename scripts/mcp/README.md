# V-Excalibur MCP

通过 MCP（模型上下文协议），编程 Agent 可以把它从代码中读到的关系画在本地 Excalidraw 画布上。你可以移动组件、改写文字或画几笔，再让 Agent 读取最新改动，在原图上继续画。

## 接入编程工具

打开[接入页面](https://v-excalibur.top/mcp#install)，复制通用安装提示词交给有本机执行权限的 Agent。也可以选择客户端，复制对应的命令或配置。完成后重新连接客户端。

### 从旧版升级

将现有 MCP 启动命令中的安装包地址换成本页的 1.4.5 地址，保留其他参数和环境变量，重新连接客户端并刷新工具列表。使用本地安装目录时，先在原目录更新安装包。升级前请先下载实时画布原稿。

1.4.5 可以按名称匹配内置素材，并与网页端共用新图的标签、连线和区域框处理。实时画布逐步显示关系图、原型和插画。开始编辑时，动画会立即结束。Agent 可以读取你保存的修改，在同一张图上接着画。旧脚本的兼容设置见下文。

## 在同一张画布上接着画

1. 打开项目，告诉 Agent 要追踪的功能。比如「打开实时画布，读当前项目，画出一次请求从页面到数据库的过程」。
2. 打开 Agent 返回的本地链接。移动一个服务，或者在画布上添加一个步骤。
3. 等画布保存后，在同一会话里说「把我刚移动的服务和它的入边标成蓝色」或「给我新加的步骤接上邮件通知」。
4. 点击「下载原稿」保存 .excalidraw 文件。结束会话前先保存，实时链接仅在本地服务运行期间有效。

Agent 负责读取获准访问的代码。MCP 服务负责绘图，不需要单独配置模型密钥。Agent 使用哪个模型、会向模型发送哪些内容，取决于客户端配置。

## 手动安装独立包

下载 [MCP 1.4.5](https://v-excalibur.top/downloads/v-excalibur-mcp-1.4.5.tgz)，在下载目录运行以下命令。需要 Node.js 22 或 24 和 npm。

```sh
npm install -g ./v-excalibur-mcp-1.4.5.tgz
```

在 MCP 客户端中选择 stdio，命令填 `v-excalibur-mcp`。Windows 默认用 Edge，其他系统可设置 `CHROME_CHANNEL=chrome` 使用已安装的 Chrome。需要写文件时，把 `MCP_EXPORT_DIR` 设为现有目录的绝对路径。首次安装需要获取 playwright-core。绘制和导出在本机完成。

也可以在源码目录执行 `npm run mcp:pack`，从 `output/mcp/` 获取安装包。

## 从代码到关系图

梳理主流程和分支时，Agent 可以用 `diagram_create` 的 `paths` 参数提交路径。相同的节点会自动合并。例如，下面两条路径共用一个入口和一个服务。

```json
{
  "paths": [
    ["Mobile app", "Catalog", "PostgreSQL"],
    ["Mobile app", "Catalog", "Object storage"]
  ],
  "symbols": [{"node":"Catalog","role":"Search engine"}]
}
```

两条路径自动合并成四个节点、三条连线。相同名称共享一个节点，重名的独立服务请加上各自所属模块。业务名称和图标语义可以分开指定。代理会收到 PNG、图标选择、关系数据和版本号，可以继续修改或导出原稿。

| 代理要完成的工作 | V-Excalibur 提供的能力 |
| --- | --- |
| 从代码梳理系统 | 从路径直接成图，自动生成 ID、排版、绑定。复杂的边标签和事件类型可用 `diagram_create` 单独指定 |
| 核对素材是否合适 | `scene_search` 返回可编辑候选及预览，支持中英文别名 |
| 核对图是否表达了原关系 | `diagram_trace` 只传 `revision` 查看该版本和检查结果，加上 `from` 高亮链路 |

- **画一次，回答多种问题。** 用 `diagram_trace` 从故障节点反查上游，或单独高亮两点间的有向最短路径。其他部分留在原位，切换视角不用重新找节点。
- **把图直接发给同事。** 单个 HTML 支持左右键切换讲解步骤、点击放大、下载当前 PNG 和完整原稿。接收者只需浏览器。文件包含整个场景，淡化不等于脱敏。
- **把修改权交还给评审者。** 在已有图稿上按依赖分组预览变更，标记越界影响，保护锁定元素，只合并明确接受的组。

## 自由绘图

画界面线框图、教学示意图或插画时，让 Agent 调用 `scene_create`。它接受带坐标的原生图形，素材可直接传 `type: "library"`、`name`、位置和尺寸。名称唯一匹配时使用内置素材，无法确定时保留带文字的可编辑框。需要指定某个图标时，可用 `scene_search` 查找 `libraryItemId`。单独调用即可得到 PNG、质量检查和可保存为 .excalidraw 的 scene。

**实时画布**支持同样的自由绘图。用 `canvas_start` 返回的 `sessionId` 和 `revision` 分别填写 `scene_create` 的 `sessionId` 和 `baseRevision`，一次提交完整图稿。新内容会出现在已有内容下方，返回的 PNG 仅预览本次新增部分。把新的 `revision` 传给 `diagram_export` 可导出整张画布的 PNG 或 Excalidraw 原稿。

**在手动修改后继续绘图**。在浏览器里移动组件、改字、删线或用画笔勾出轮廓，保存后直接告诉 Agent 下一步想改什么。Agent 用一次 `canvas_read` 取得当前原稿、预览和自上次写入以来的净变化，再用一次 `canvas_edit` 在原图上完成局部修改。已有图形沿用原来的 ID。

- `userChanges` 列出新增、删除、字段变化（旧值和新值）、图层顺序和画布背景变化。它记录最终差异，不记录每次鼠标操作。长路径在文本摘要中采样，完整点列保留在结构化原稿里。
- 同一批可以组合 `changes`、`add`、`remove` 和 `background`。坐标以画布为准，路径点相对于起点。用 `from` 和 `to` 指定箭头两端的形状 ID。删除形状会一起移除仍依附它的标签和箭头。
- 用户仍在编辑、版本已变化或操作影响锁定图元时，整批拒绝。发生冲突后读取最新版本再调整。

关系图统一用 `diagram_create`。传入 `sessionId` 和 `baseRevision` 会画到实时画布，省略两者则生成离线图。从已有框接出一个新框时，只需调用一次 `canvas_edit`，传入 `sessionId` 和 `extend: {anchorLabel, newLabel}`。动画在浏览器内播放，点击、滚轮或键盘操作会立即结束动画。

1.4.5 默认提供 12 个工具。离线原稿用 `scene_review` 审阅，传入明确接受的分组 ID（`accept`）才会返回合并后的原稿。使用旧脚本时，设置 `MCP_LEGACY_TOOLS=1` 并重连即可恢复 `diagram_from_paths`、`diagram_view`、`canvas_add`、`canvas_extend` 和 `scene_apply`。

## 让主体本身表达含义

默认的 `sketch` 用手绘主体、图下标题和分区组织画面。`diagram_create` 可传 `paths` 快速整理路径，或传 `nodes` 和 `edges` 指定分区、局部绘图和连线方向。两种输入任选一种。需要统一卡片时传 `"style":"cards"`，省略分区、笔画和端口。

```json
{
  "title": "Review queue",
  "nodes": [
    {"id":"in","label":"Requests","role":"Message queue"},
    {"id":"check","label":"Review","drawing":"person"},
    {"id":"out","label":"Approved","drawing":[
      {"type":"ellipse","x":15,"y":5,"width":70,"height":70,"backgroundColor":"#b7efd7"},
      {"type":"line","x":30,"y":40,"points":[[0,0],[14,14],[40,-16]],"strokeWidth":4}
    ]}
  ],
  "sections":[{"title":"Intake","rows":[["in"]]},{"title":"Decision","rows":[["check","out"]]}],
  "edges":[{"from":"in","to":"check"},{"from":"check","to":"out","emphasis":"focus"}]
}
```

- 每个节点的 `drawing` 可选内置手绘主题，或在 100 × 80 的局部画板上组合最多 40 个椭圆、矩形、菱形和折线。折线的点相对起点，首点为 `[0,0]`。优先级为 `drawing`、明确指定的 `asset`、通用角色、名称匹配。设 `drawing:null` 清除手动绘图。
- 省略 `sections` 时按关系自动分层。指定分区时，每个节点 ID 必须恰好出现一次。每行从左向右排列，空标题隐藏边框。修改分区成员时，随 `diagram_revise` 一起传入完整分区。传空数组恢复自动布局。
- 连线可用 `fromSide` 和 `toSide` 指定入口和出口。检查 `layouts[0].missingLabels` 中从零开始的边序号，必要时缩短文字或调整走线。导出 `json` 可保存分区、笔画和连线意图。

## 可复现的公开需求

在源码仓库运行 `node scripts/mcp/gallery.mjs output/mcp/new-gallery`，使用新的输出目录。示例由代理按公开需求整理为关系和笔画，输出 Excalidraw 原稿、PNG 和可重放 JSON。原需求中指定的 Mermaid 格式和文档交付范围不在这些示例内。

- [Omni #6](https://github.com/Fall1ar/Omni/issues/6) 展示本地插件与独立服务的边界。
- [triage4s #70](https://github.com/pavanvamsi3/triage4s/issues/70) 展示两种输入来源和校验回程。
- [SafaiOS #150](https://github.com/TheVicky1/Safai_OS/issues/150) 把上报、核验、超时复核和积分结算合在一张流程图中。

## Connect from source

Use Node 24. Install development dependencies with `npm ci --legacy-peer-deps`. Install Edge on Windows or set `CHROME_CHANNEL` to an installed Chrome channel. On Linux and macOS you can also install the Playwright Chromium build with `npx playwright-core install chromium`. Add the following entry to the client's MCP configuration and replace the directory with the repository root.

```json
{
  "mcpServers": {
    "v-excalibur": {
      "command": "node",
      "args": ["--import", "tsx", "scripts/mcp/server.ts"],
      "cwd": "/absolute/path/to/V-excalibur",
      "env": { "CHROME_CHANNEL": "chrome", "MCP_EXPORT_DIR": "/existing/export/folder" }
    }
  }
}
```

Remove the channel override for Edge on Windows. For clients without `cwd`, use a launcher that changes to this repository before running `npm run --silent mcp`. Set `MCP_EXPORT_DIR` to an existing output directory to enable file creation. Only new files are created. Without it the server returns JSON or PNG in the tool response. It cannot read a user's files by path. The MCP client itself may share tool results with its model.

## Agent-assisted installation from a checkout

1. Check for Node.js 22 or 24 and npm. From the intended source checkout, run npm run mcp:pack to make output/mcp/v-excalibur-mcp-1.4.5.tgz; use that file, not an older website download.
2. Install with npm install --ignore-scripts --prefix <user-owned-install-directory> ./output/mcp/v-excalibur-mcp-1.4.5.tgz. Use a dedicated folder. Resolve the installed node_modules/v-excalibur-mcp/scripts/mcp/server.mjs and node executable to absolute paths.
3. Register a local stdio server named v-excalibur using the node executable and installed script as its sole argument. Keep other configuration unchanged. On Windows the renderer uses Edge by default; the optional CHROME_CHANNEL setting can point to Chrome. Set MCP_EXPORT_DIR only when file exports are needed.
4. Reconnect, call canvas_start and open the returned local URL in a full browser tab or the client’s built-in browser. Call diagram_create with sessionId and baseRevision to publish App → API → DB. Only report success once the editable graph appears.

## Try it

> 用 V-Excalibur 画一个构建流水线。GitHub 触发构建，成功后发布到 Kubernetes，失败时通知 Slack。先看素材，再画图。检查连线，给我预览和可编辑文件。

1. Call `scene_search` with `{"query":"Kubernetes Ingress","preview":true}`. It returns up to 12 asset IDs and an optional sheet showing the first six. Use an exact ID to specify artwork. Unknown or ambiguous labels stay plain. Use `"asset":"none"` to force text.
2. Call `diagram_create` with this graph. Inspect its PNG and check `quality`, especially `captionOverlaps`, `conflicts` and `restored`. A zero count does not validate the meaning of the drawing.

```json
{
  "title": "Build & release",
  "nodes": [
    {"id":"repo","label":"GitHub"},
    {"id":"build","label":"Build","role":"Build service","detail":"Run tests","emphasis":"focus"},
    {"id":"deploy","label":"Kubernetes"},
    {"id":"notify","label":"Slack"}
  ],
  "edges": [
    {"from":"repo","to":"build","label":"push"},
    {"from":"build","to":"deploy","label":"passed"},
    {"from":"build","to":"notify","kind":"event","label":"failed"}
  ]
}
```

3. Use `diagram_revise` with the returned `revision` and `"direction":"down"`. It creates a separate revision. Optional `upsert` merges fields by ID, `remove` drops nodes and their incident links, and `edges` replaces the whole edge list. `diagram_trace` with only `revision` recalls any of the last 12 versions in this process. The limit is 40 nodes and 72 links. The graph API supports distinct endpoints, so draw self-loops manually.
4. Use `diagram_export` with the chosen `revision` and `format` of `excalidraw` or `png`. Supply `basename` only for disk export. Save the native file for manual editing. Export `json` for later use with `diagram_create` in a fresh session. This graph preserves intent and recomputes geometry.
5. For existing drawings, pass the complete JSON values as `original` and `candidate` to `scene_review`. The optional `scope` is an array of element IDs. Show the groups to the user, then call `scene_review` again with the same inputs and explicit `accept` group IDs. An empty array preserves the original. Pass the returned scene to `scene_inspect` as `scene`.

## Ship a walkthrough

Use the revision returned in step 2. Run `diagram_trace` with `{"revision":"…","from":"deploy","upstream":true}` to see everything that can reach production. With a destination, the tool follows one shortest route in edge input order. Events are directed and `both` works in either direction. Unreachable requests fail explicitly.

Pass this to `diagram_export` with a fresh basename in the configured directory.

```json
{
  "revision": "<revision from diagram_create>",
  "format": "html",
  "basename": "release",
  "steps": [
    {"title":"Release","from":"repo","to":"deploy"},
    {"title":"Build failure","from":"repo","to":"notify"}
  ]
}
```

Up to eight views share the original layout. The offline file includes the complete editable scene. Review it before sharing. Use the arrow keys to switch paths and click to zoom.

Run `node scripts/mcp/smoke.mjs` to exercise the offline tools through a real stdio client, open the walkthrough offline and verify that the download retains the original scene.

Run `node scripts/mcp/example.mjs <new-directory> [installed-server.mjs]` from the repository to regenerate the two-entry architecture diagram and offline walkthrough.
