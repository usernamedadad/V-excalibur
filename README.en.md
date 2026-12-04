<p align="center"><a href="README.md">简体中文</a> · <b>English</b></p>

<p align="center">
  <img src="public/brand/v-excalibur-blue.svg" alt="V-excalibur logo" width="80" height="86" />
</p>

<h1 align="center">V-excalibur</h1>

<p align="center"><strong>An AI workspace for freeform drawing</strong></p>

<p align="center">
  Draft with AI, edit freely in Excalidraw, and describe relationships with Mermaid source.<br />
  Turn documents into handwritten notes, with shapes, text, and reusable assets on one canvas.
</p>

<p align="center">
  <a href="https://v-excalibur.top"><b>Try online ↗</b></a> &nbsp; / &nbsp;
  <a href="#quick-start"><b>Quick start ↗</b></a> &nbsp; / &nbsp;
  <a href="#canvas-walkthrough">Walkthrough</a> &nbsp; / &nbsp;
  <a href="#examples">Examples</a> &nbsp; / &nbsp;
  <a href="docs/README.md">Docs (Chinese)</a>
</p>

---

If, like me, you enjoy the **Excalidraw “game”**—drawing, experimenting, and refining a canvas—welcome. Start with an AI draft, then edit freely and reuse your assets. Or skip the model and start with a blank canvas.

<p align="center"><em>Now, step up your V-Excalibur game.</em></p>

<p align="center"><sub>⭐ If you enjoy V-excalibur, a Star is always appreciated. Share your <a href="https://github.com/usernamedadad/V-excalibur/issues/new">feedback</a> or <a href="https://github.com/usernamedadad/V-excalibur/issues/new?title=Showcase">creations</a>, or <a href="https://github.com/usernamedadad/V-excalibur/compare">help make it better</a>.</sub></p>

![V-excalibur overview: freeform canvas, AI assistance, document layout, Mermaid diagrams, reusable assets, and a local workspace](public/brand/readme-overview-v3.png)

<p align="center"><sub>Concept illustration. See the walkthrough below for the actual interface.</sub></p>

## ✨ What you can do

- **AI drafts and revisions**: generate diagrams from descriptions, images, or reference material. Revise through conversation or select native Excalidraw elements for local changes.
- **Freeform canvas and source diagrams**: draw and edit native Excalidraw shapes, or use Mermaid source to describe flows and relationships.
- **Documents as handwritten notes**: preserve text, code, and tables, then arrange them by section on an editable canvas.
- **Diagram animation**: animate existing connectors or generate native Excalidraw objects with motion, scale, and opacity. Exported SVGs can play independently.
- **Reusable assets and styles**: save your own drawings, switch diagram styles and corner shapes, and export native files, SVG, or PNG.

**No API is needed for manual drawing, Mermaid source viewing and export, document layout, assets, or local projects.** AI features accept your own OpenAI-compatible service or the official Anthropic API.

## Why choose V-excalibur?

**Work with reference material, draft with AI, edit by hand, and animate the result in one web workspace.** Draft a system diagram, select its database and replace it with a library asset, then switch the diagram's style. Or turn a document into editable handwritten notes while preserving its text, code, and tables.

| What matters to you | V-excalibur | Official Excalidraw MCP (open-source App / Plus) | Excalidraw web AI / Plus |
| --- | --- | --- | --- |
| Workflow | Chat, selected-element AI edits, and manual drawing in one web app | Connect an AI client and draw from its existing context; open the editor to refine | Generate and refine drawings in the official whiteboard |
| Reference material | Draw from documents, images, and links; also lay out the original document as editable notes | The host AI reads the material and calls drawing tools | Generate diagrams from text; agents / MCP can supply external context |
| Assets and appearance | AI reuse of built-in and personal assets; whole-diagram style and corner controls | Generate and adjust canvas content through AI instructions | Public and personal libraries, plus canvas style controls |
| Mermaid | A dedicated source mode for editing, previewing, styling, and exporting | Plus MCP builds diagrams from Mermaid or semantic descriptions | Convert Mermaid into editable Excalidraw elements |
| Presenting and exporting | Connector flows and object animation, with standalone animated SVG export | Streaming drawing in the open-source App; presentations and stepwise reveals in Plus | Frame presentations and PDF / PPTX export in Plus |
| Models and workspace | Shared models with usage limits and no login, or your own API; local projects, backups, and self-hosting | Use the host AI client's model; Plus MCP can manage a cloud workspace | Preset AI in the free editor; BYOK, cloud storage, and team collaboration in Plus |

Choose V-excalibur when you want AI assistance throughout drawing, reusable personal assets, and a path from a diagram to notes or an animated explainer.

Sources: official public information checked on 2026-12-04. The [open-source MCP App](https://github.com/excalidraw/excalidraw-mcp) and [Plus MCP](https://plus.excalidraw.com/docs/mcp) are separate entry points. See the [Plus tool reference](https://plus.excalidraw.com/docs/mcp/tools) for diagram and presentation features, and the [official AI overview](https://plus.excalidraw.com/ai) for web AI and model configuration.

## Choose a canvas

| Mode | Best suited for |
| --- | --- |
| **Excalidraw** | Architecture and network diagrams, wireframes and web components, terminals, folder trees, data structures, and freeform illustrations. AI can look up library assets or draw with native elements. You can edit the individual elements afterward. |
| **Mermaid** | Flowcharts, sequence diagrams, state diagrams, ER diagrams, and Git diagrams with explicit relationships and editable source. |

For explaining a system, preparing learning material, or refining a diagram over time, choose the canvas that fits how you want to work.

## Asset library

Browse cloud platforms, development tools, interface components, and professional symbols. Insert built-in assets or save your own drawings for reuse. If an icon is missing, redraw a reference image or import an editable drawing and save it as a personal asset. See the [asset guide](docs/library.md).

## Canvas walkthrough

https://github.com/user-attachments/assets/f3fc15cc-9425-424c-82b3-b24373602b62

[English subtitles](public/showcase/product-demo.en.vtt) · [Guide](docs/README.md)

## Examples

These examples were generated with **Qwen4-Max** and are provided for reference.

<table width="100%"><tr><th align="center" width="50%">Azure AKS microservices</th><th align="center" width="50%">Air-quality monitoring platform</th></tr>
<tr><td align="center" valign="middle" width="50%"><a href="public/gallery/azure-aks.png"><img alt="Azure AKS microservices" src="public/readme/preview-azure-aks.png" width="480"/></a></td><td align="center" valign="middle" width="50%"><a href="public/gallery/air-quality-platform.png"><img alt="Air-quality monitoring platform" src="public/readme/preview-air-quality-platform.png" width="480"/></a></td></tr>
<tr><td align="center" width="50%"><a href="public/gallery/azure-aks.excalidraw">Editable file</a></td><td align="center" width="50%"><a href="public/gallery/air-quality-platform.excalidraw">Editable file</a></td></tr>
<tr><th align="center" width="50%">SpongeBob · Creative drawing</th><th align="center" width="50%">Web shop on Kubernetes</th></tr>
<tr><td align="center" valign="middle" width="50%"><a href="public/templates/cases/sponge-character.png"><img alt="SpongeBob · Creative drawing" src="public/readme/preview-sponge-character.png" width="480"/></a></td><td align="center" valign="middle" width="50%"><a href="public/gallery/kubernetes-shop.svg"><img alt="Web shop on Kubernetes" src="public/readme/preview-kubernetes-shop.svg" width="480"/></a></td></tr>
<tr><td align="center" width="50%"><a href="public/templates/cases/sponge-character.png">Full image</a></td><td align="center" width="50%"><a href="public/gallery/kubernetes-shop.svg">Animated SVG</a> · <a href="public/gallery/kubernetes-shop.excalidraw">Editable file</a></td></tr>
<tr><th align="center" width="50%">File upload component</th><th align="center" width="50%">Product launch mind map</th></tr>
<tr><td align="center" valign="middle" width="50%"><a href="public/templates/cases/upload-widget.png"><img alt="File upload component" src="public/readme/preview-upload-widget.png" width="480"/></a></td><td align="center" valign="middle" width="50%"><a href="public/gallery/release-mindmap.png"><img alt="Product launch mind map" src="public/readme/preview-release-mindmap.png" width="480"/></a></td></tr>
<tr><td align="center" width="50%"><a href="public/templates/cases/upload-widget.png">Full image</a></td><td align="center" width="50%"><a href="public/gallery/release-mindmap.excalidraw">Editable file</a></td></tr>
</table>

### Handwritten document layout

Lay out Markdown text, code, and tables as editable handwritten notes.

![Handwritten document layout: Python classes and objects](public/readme/document-notes.png)

[Source Markdown](public/readme/document-notes.md) · [Editable file](public/readme/document-notes.excalidraw)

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
