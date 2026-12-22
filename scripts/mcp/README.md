# V-Excalibur MCP

在编程助手里说你想画什么，先收到一张可以打开的共享画布。打开后，图会分批出现在画布上。你可以修改原图，让助手读取你的修改后继续；PNG 不再代替交付画布。

## 接入 / Connect

You need a **local stdio MCP client**, Node.js 22 or 24, npm, and a browser on the same computer as the server. The server does not call a paid model. Your agent uses its own configured model.

```json
{
  "mcpServers": {
    "v-excalibur": {
      "command": "npx",
      "args": ["-y", "https://v-excalibur.top/downloads/v-excalibur-mcp-1.4.6.tgz"]
    }
  }
}
```

只改本项目的 MCP 配置，保留其他服务。若需全局安装，先征得用户同意。重新连接客户端，让它重新读取工具列表。[各客户端安装方式](https://v-excalibur.top/mcp#install)。

For a local build **before release**, run `npm ci --legacy-peer-deps` and `npm run mcp:pack` in the candidate checkout. Install the generated `output/mcp/v-excalibur-mcp-1.4.6.tgz` in a dedicated directory (not over a working install): `npm install --ignore-scripts --prefix ./mcp-install ./output/mcp/v-excalibur-mcp-1.4.6.tgz`. Use the absolute paths to Node and the installed `node_modules/v-excalibur-mcp/scripts/mcp/server.mjs` in the client configuration. Windows uses Edge for the drawing renderer by default; set `CHROME_CHANNEL=chrome` to use installed Chrome. For Linux/macOS, install a compatible Playwright Chromium if needed. This rendering browser is separate from the visible shared canvas.

## 用户会看到什么 / What to expect

1. 正常提需求，例如「读这个项目，画出一次请求从界面到数据库的过程」。不必说“实时”，也不必指定工具名。**同一个项目后续修改已有图时沿用同一会话。**
2. 助手先提供本机画布链接。允许时服务会尝试打开默认浏览器；设置 `MCP_OPEN_BROWSER=0` 可只返回链接。远程容器或远程 stdio 中的 localhost 不一定是你眼前的电脑。
3. 在页面可见且编辑器准备好前不会落笔。客户端如果不能在回复中途展示链接，可以先只发链接；打开后如对话没继续，告诉助手你已打开。**不是所有客户端都能在点击后自动唤醒上一轮对话。**
4. 等待时可离开再回来。进行中的草稿和已保存版本分开，最终只提交一次；取消不覆盖上一版。刷新或短时断连后，保持同一服务与会话即可重连；服务已停止则本机链接失效。修改已完成的图形、松开鼠标并等画布保存，再要求助手接着改。
5. 要保留文件，请在画布中下载可编辑的 `.excalidraw` 原稿。链接不是公开分享地址；停止服务前请保存。仅在用户明确需要 **已有完成版本** 的其他格式时才用导出工具；生成工具不会用 PNG 代替共享画布。

**In English:** Ask for the diagram in ordinary language. The agent starts or reuses a local canvas and shares its URL first. Once a visible editor is ready, the drawing tool presents native scene batches on that canvas, then commits a single editable version. This is not token-by-token model output. A client that shows only final replies may need you to reply once after opening the link. Edits and file exports act on the drawing you already see; downloading is optional.

## Tool contract for clients

- **Open**: call `canvas_start` without constructing a graph; share the returned URL immediately. Reuse the session for the same canvas. No per-client prompt template or paid API is needed.
- **Draw**: `diagram_create` accepts related nodes/edges or named paths; `scene_create` accepts a composed freeform scene (text, shapes, lines, diagrams and searchable library items). Both use the returned `sessionId` and current `baseRevision`. The normal server will not generate a standalone drawing if the session or viewer is missing. Keep the existing layout/illustration plan intact: there is no need to issue a model call per shape.
- **New artwork IDs**: give every new shape its own ID. For an unreferenced duplicate, the server can retain both shapes by assigning a fresh ID. If an arrow, frame or other shape reference makes the target ambiguous, nothing is committed: use the reported element and reference paths to fix the submitted batch, then retry on the same canvas. If the canvas revision has changed meanwhile, read it again. Never guess a target or change a previously saved shape to repair the new batch.
- **Continue**: inspect the canvas using `canvas_read` after a user changes it; use `canvas_edit` with the current revision. A conflict is a reason to read again, not to replace the user's changes. Retries should address the same operation, not duplicate content.
- **Finish**: direct users to their existing canvas; do not print a substitute PNG. Export an identified committed revision only on request. If you enable file writing via `MCP_EXPORT_DIR`, set it to an existing dedicated directory; only new files are created.
- **Tests**: the source checkout keeps the offline replay path for trusted benchmark and gallery scripts separate from ordinary client operation. Do not set internal benchmark or legacy flags in an end-user configuration.

升级前下载原稿、保留原 MCP 配置和旧安装包。要回退，停止候选服务，恢复原客户端启动项后重新连接；旧的安装包未被覆盖。

For a reproducible acceptance check, see `scripts/mcp/live/verify-canvas-first.mjs` in the source repository. A private fixture, an exported image, or a link without a visible browser is not evidence that a user saw incremental drawing.
