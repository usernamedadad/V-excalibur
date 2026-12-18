<p align="center"><a href="README.md">简体中文</a> · <b>English</b></p>

[![V-Excalibur](public/readme/cover.png)](https://v-excalibur.top/)


<p align="center">
  <a href="https://v-excalibur.top/"><b>Start drawing ↗</b></a> &nbsp; · &nbsp;
  <a href="public/showcase/overview.mp4"><b>Watch the demo</b></a> &nbsp; · &nbsp;
  <a href="#quick-start">Run locally</a> &nbsp; · &nbsp;
  <a href="#examples">Examples</a> &nbsp; · &nbsp;
  <a href="docs/README.md">Docs (Chinese)</a>
</p>

[![Draw, edit, restyle and animate a receipt workflow](public/showcase/overview.png)](public/showcase/overview.mp4)

[Try the penguin prompt ↗](https://v-excalibur.top/?template=debugging-penguin) · [Download the editable drawing](public/showcase/penguin.excalidraw) · [Replay the architecture examples](scripts/benchmark/field/README.md) · [Five new requests and first-draft reviews](scripts/benchmark/holdout/README.md)

## ✨ What you can do

- **AI drawing**. Describe the connections or upload a sketch or document. Watch shapes and connectors appear on the canvas.
- **Freeform canvas and source diagrams**: draw and edit native Excalidraw shapes, or use Mermaid source to describe flows and relationships.
- **Documents as handwritten notes**: preserve text, code, and tables, then arrange them by section on an editable canvas.
- **Diagram animation**: animate existing connectors or generate native Excalidraw objects with motion, scale, and opacity. Exported SVGs can play independently.
- **Reusable assets and styles**: save your own drawings, switch diagram styles and corner shapes, and export native files, SVG, or PNG.

**No API is needed for manual drawing, Mermaid source viewing and export, document layout, assets, or local projects.** AI features accept your own OpenAI-compatible service or the official Anthropic API.

## Choose a canvas

| Mode | Best suited for |
| --- | --- |
| **Excalidraw** | Architecture and network diagrams, wireframes and web components, terminals, folder trees, data structures, and freeform illustrations. AI can look up library assets or draw with native elements. You can edit the individual elements afterward. |
| **Mermaid** | Flowcharts, sequence diagrams, state diagrams, ER diagrams, and Git diagrams with explicit relationships and editable source. |

For explaining a system, preparing learning material, or refining a diagram over time, choose the canvas that fits how you want to work.

## Asset library

Browse cloud platforms, development tools, interface components, and professional symbols. Insert built-in assets or save your own drawings for reuse. If an icon is missing, redraw a reference image or import an editable drawing and save it as a personal asset. See the [asset guide](docs/library.md).

Search by product or bilingual alias. Select assets across searches and export a reusable `.excalidrawlib` pack.

## Why V-Excalibur MCP?

**Draw with your agent on one canvas.** Let OpenCode read the feedback handler. Draw a review step by hand, then ask “Add an email notification to the right of my review step.”

[![OpenCode × V-Excalibur MCP](public/showcase/mcp-demo.jpg)](public/showcase/mcp-demo.mp4)

| Task | [Official Excalidraw MCP](https://github.com/excalidraw/excalidraw-mcp) | V-Excalibur MCP |
| --- | --- | --- |
| Draw a shared backend | The agent describes shapes, positions and arrows in `create_view` | `Web → API → DB` and `App → API → DB` become four nodes and three connections |
| Explain dependencies | Watch the drawing stream in a compatible MCP App and edit in full screen | Trace callers upstream, highlight routes in place and share an offline HTML walkthrough |
| Keep working | Edit the canvas | Keep the graph for further revisions, check a PNG and export an editable Excalidraw file |

[Watch OpenCode and the live canvas](public/showcase/mcp-demo.mp4) · [Client setup](https://v-excalibur.top/mcp#install) · [Download the offline demo](public/downloads/architecture.html) · [Local setup](scripts/mcp/README.md)

Open this repository in a coding agent with local command access and ask:

> Follow scripts/mcp/README.md to install V-Excalibur MCP. Preserve existing servers. Show how the browser and agent generate drawings, highlight their shared renderer and return a PNG, editable scene and offline walkthrough.

| Shared renderer | Agent to local export |
| --- | --- |
| [![Architecture](public/readme/agent-architecture.png)](public/readme/agent-architecture.excalidraw) | [![Trace](public/readme/mcp-path-1.png)](public/downloads/architecture.html) |

[Plugin architecture](public/readme/mcp-omni.png) · [Model calls and validation](public/readme/mcp-triage.png) · [Municipal cleanup](public/readme/mcp-safai.png) · [Reproduce the drawings](scripts/mcp/gallery.mjs)

Trace a dependency without moving the diagram. Export an offline HTML walkthrough with the editable scene included.

[Connect MCP and try the release workflow →](scripts/mcp/README.md)

### More MCP drawings

| Algorithm selection | PowerGuard mobile wireframes |
| --- | --- |
| [![Optimization](public/readme/mcp-optim.png)](public/readme/mcp-optim.png) | [![PowerGuard](public/readme/mcp-power.png)](public/readme/mcp-power.png) |
| [↓ Optimization.excalidraw](public/readme/mcp-optim.excalidraw) | [↓ PowerGuard.excalidraw](public/readme/mcp-power.excalidraw) |

## Examples

### From receipt upload to OCR

[![Receipt OCR](public/showcase/receipt-architecture.png)](public/showcase/receipt-architecture.png)

[Open in the workbench](https://v-excalibur.top/templates?preview=receipt-ocr) · [Download drawing](public/showcase/receipt-architecture.excalidraw) · [Original request](https://github.com/ljaviertovar/listys-web-app/issues/130)

<table width="100%"><tr><th align="center" width="50%">Azure AKS microservices</th><th align="center" width="50%">Air-quality monitoring platform</th></tr>
<tr><td align="center" valign="middle" width="50%"><a href="public/gallery/azure-aks.png"><img alt="Azure AKS microservices" src="public/readme/preview-azure-aks.png" width="480"/></a></td><td align="center" valign="middle" width="50%"><a href="public/gallery/air-quality-platform.png"><img alt="Air-quality monitoring platform" src="public/readme/preview-air-quality-platform.png" width="480"/></a></td></tr>
<tr><td align="center" width="50%"><a href="https://v-excalibur.top/templates?preview=azure-aks">Open template</a> · <a href="public/gallery/azure-aks.excalidraw">Editable file</a></td><td align="center" width="50%"><a href="https://v-excalibur.top/templates?preview=air-quality-platform">Open template</a> · <a href="public/gallery/air-quality-platform.excalidraw">Editable file</a></td></tr>
<tr><th align="center" width="50%">SpongeBob · Creative drawing</th><th align="center" width="50%">Web shop on Kubernetes</th></tr>
<tr><td align="center" valign="middle" width="50%"><a href="public/templates/cases/sponge-character.png"><img alt="SpongeBob · Creative drawing" src="public/readme/preview-sponge-character.png" width="480"/></a></td><td align="center" valign="middle" width="50%"><a href="public/gallery/kubernetes-shop.svg"><img alt="Web shop on Kubernetes" src="public/readme/preview-kubernetes-shop.svg" width="480"/></a></td></tr>
<tr><td align="center" width="50%"><a href="public/templates/cases/sponge-character.png">Full image</a></td><td align="center" width="50%"><a href="public/gallery/kubernetes-shop.svg">Animated SVG</a> · <a href="https://v-excalibur.top/templates?preview=kubernetes-shop">Open template</a> · <a href="public/gallery/kubernetes-shop.excalidraw">Editable file</a></td></tr>
<tr><th align="center" width="50%">File upload component</th><th align="center" width="50%">Product launch mind map</th></tr>
<tr><td align="center" valign="middle" width="50%"><a href="public/templates/cases/upload-widget.png"><img alt="File upload component" src="public/readme/preview-upload-widget.png" width="480"/></a></td><td align="center" valign="middle" width="50%"><a href="public/gallery/release-mindmap.png"><img alt="Product launch mind map" src="public/readme/preview-release-mindmap.png" width="480"/></a></td></tr>
<tr><td align="center" width="50%"><a href="public/templates/cases/upload-widget.png">Full image</a></td><td align="center" width="50%"><a href="https://v-excalibur.top/templates?preview=release-mindmap">Open template</a> · <a href="public/gallery/release-mindmap.excalidraw">Editable file</a></td></tr>
</table>

### Handwritten document layout

Lay out Markdown text, code, and tables as editable handwritten notes.

![Handwritten document layout: Python classes and objects](public/readme/document-notes.png)

[Source Markdown](public/readme/document-notes.md) · [Editable file](public/readme/document-notes.excalidraw)

## When do I need a model?

| Task | Model use |
| --- | --- |
| Open a native template, drag shapes, restyle, play flows or export | None |
| Lay out Markdown, source code or DOCX as handwritten notes | None |
| Generate from a prompt, edit a selection or ask AI to swap in a saved asset | Required |
| Compare, apply or discard a proposed Excalidraw edit | No additional calls |

To refine an existing Excalidraw scene, select a region and describe the change. Compare the proposal with the original before applying it.

[Report a problem](https://github.com/usernamedadad/V-excalibur/issues/new) · [Share a drawing](https://github.com/usernamedadad/V-excalibur/issues/new?title=Showcase) · [Contribute](docs/development-and-architecture.md)

<a id="quick-start"></a>

## 🚀 Quick start

Use **Node.js 24.x** (minimum 22.13), npm, and a modern browser with IndexedDB support.

```bash
npm ci --legacy-peer-deps
npm run dev
```

Open <http://localhost:3000>.

To use AI, connect your own API through **Settings → Models**, then describe what you want to draw and send it. For connection settings, attachments, and backups, see the [user guide (Chinese)](docs/getting-started.md).

## Development

```bash
npm test                # Tests
npx tsc --noEmit        # Type checking
npm run lint            # ESLint
npm run build           # Production build
```

Built with Next.js 15, React 19, TypeScript, Tailwind CSS 4, Zustand, Dexie, Excalidraw, and Mermaid. Tests use Vitest and fake-indexeddb.

Issues and improvements are welcome. For generation feedback, include the prompt, model, and a screenshot or sanitized diagram file. Never submit API keys, real environment files, or browser credentials.

## Deployment

Run with Node.js or Docker. Setup and configuration are described in the [self-hosting guide](docs/deployment-and-experience.md).

## Documentation

Detailed guides are currently in Chinese:

- [User guide](docs/getting-started.md) · [Writing prompts](docs/prompting.md) · [Asset library](docs/library.md) · [Images and documents](docs/attachments.md) · [Excalidraw styles](docs/excalidraw-styles.md)
- [Model connection](docs/model-reasoning.md) · [Development and architecture](docs/development-and-architecture.md) · [Deployment](docs/deployment-and-experience.md)
- [Documentation index](docs/README.md)

## License

Project code is licensed under [MIT](LICENSE).

Thanks to [Excalidraw](https://github.com/excalidraw/excalidraw), [Mermaid](https://github.com/mermaid-js/mermaid), and the asset contributors. Thanks also to [Next AI Draw.io](https://github.com/dayuanjiang/next-ai-draw-io) for inspiration on AI drawing interactions and library use, and [beautiful-mermaid](https://github.com/lukilabs/beautiful-mermaid) for ideas on Mermaid presentation. Third-party dependencies, fonts, and assets retain their own licenses. See the [asset catalog](public/libraries/catalog.json) and [asset licenses](public/libraries/LICENSE).
