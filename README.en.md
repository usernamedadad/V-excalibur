<p align="center"><a href="README.md">简体中文</a> · <b>English</b></p>

<p align="center">
  <img src="public/brand/v-excalibur-blue.svg" alt="V-Excalibur logo" width="80" height="86" />
</p>

<h1 align="center">V-Excalibur</h1>

<p align="center"><strong>An AI workspace for freehand drawing</strong></p>

<p align="center">
  <a href="https://v-excalibur.top/">Start drawing</a> &nbsp; / &nbsp;
  <a href="#canvas-walkthrough">Watch demo</a> &nbsp; / &nbsp;
  <a href="#examples">Examples</a> &nbsp; / &nbsp;
  <a href="#quick-start">Quick start</a> &nbsp; / &nbsp;
  <a href="docs/README.md">Docs</a>
</p>

![V-Excalibur](public/readme/cover.png)

## What you can do

- **AI drawing** — describe the connections or upload a sketch or document. Select part of the drawing and review the proposed changes before applying them.
- **Freeform canvas and source diagrams** — draw and edit native Excalidraw shapes, or use Mermaid source to describe flows and relationships.
- **Documents as handwritten notes** — preserve text, code, and tables, then arrange them by section on an editable canvas.
- **Diagram animation** — animate existing connectors or generate native Excalidraw objects with motion, scale, and opacity. Exported SVGs can play independently.
- **Reusable assets and styles** — save your own drawings, switch diagram styles and corner shapes, and export native files, SVG, or PNG.

**No API is needed for manual drawing, Mermaid source viewing and export, document layout, assets, or local projects.** AI features accept your own OpenAI-compatible service or the official Anthropic API.

## Choose a canvas

| Mode | Best suited for |
| --- | --- |
| **Excalidraw** | Architecture and network diagrams, wireframes and web components, terminals, folder trees, data structures, and freeform illustrations. AI can look up library assets or draw with native elements. You can edit the individual elements afterward. |
| **Mermaid** | Flowcharts, sequence diagrams, state diagrams, ER diagrams, and Git diagrams with explicit relationships and editable source. |

## Asset library

Insert a cloud service, a UI control, or a hand-drawn symbol. Each asset stays editable. Ask AI to use a specific component by name, or select a shape and ask for a replacement.

Save a drawing to your personal library and mark it as preferred for AI. To share a set with a team, select items across categories and export an `.excalidrawlib` file. [Using the library](docs/library.md)

## Canvas walkthrough

https://github.com/user-attachments/assets/1f83f80d-6309-44c7-b5d4-6b25672f5bc5

[Download the 39-second demo](https://raw.githubusercontent.com/usernamedadad/V-excalibur/main/public/showcase/overview.mp4) · [English subtitles](public/showcase/overview.en.vtt) · [Open the receipt diagram](https://v-excalibur.top/templates?preview=receipt-ocr)

Follow a receipt from upload to recognition. Watch the fallback service change color, switch to Modern cards, then play the request flow.

## Examples

<table width="100%">
<tr><th width="50%">Receipt OCR architecture</th><th align="center" width="50%">Product launch mind map</th></tr>
<tr><td align="center"><img src="public/showcase/receipt-architecture.png" alt="Receipt OCR architecture" width="480"/></td><td align="center" valign="middle" width="50%"><a href="public/gallery/release-mindmap.png"><img alt="Product launch mind map" src="public/readme/preview-release-mindmap.png" width="480"/></a></td></tr>
<tr><td align="center"><a href="public/showcase/receipt-architecture.excalidraw">Editable file</a></td><td align="center" width="50%"><a href="public/gallery/release-mindmap.excalidraw">Editable file</a></td></tr>
<tr><th align="center" width="50%">Azure AKS microservices</th><th align="center" width="50%">Air-quality monitoring platform</th></tr>
<tr><td align="center" valign="middle" width="50%"><a href="public/gallery/azure-aks.png"><img alt="Azure AKS microservices" src="public/readme/preview-azure-aks.png" width="480"/></a></td><td align="center" valign="middle" width="50%"><a href="public/gallery/air-quality-platform.png"><img alt="Air-quality monitoring platform" src="public/readme/preview-air-quality-platform.png" width="480"/></a></td></tr>
<tr><td align="center" width="50%"><a href="public/gallery/azure-aks.excalidraw">Editable file</a></td><td align="center" width="50%"><a href="public/gallery/air-quality-platform.excalidraw">Editable file</a></td></tr>
<tr><th align="center" width="50%">SpongeBob · Creative drawing</th><th align="center" width="50%">Web shop on Kubernetes</th></tr>
<tr><td align="center" valign="middle" width="50%"><a href="public/templates/cases/sponge-character.png"><img alt="SpongeBob · Creative drawing" src="public/readme/preview-sponge-character.png" width="480"/></a></td><td align="center" valign="middle" width="50%"><a href="public/gallery/kubernetes-shop.svg"><img alt="Web shop on Kubernetes" src="public/readme/preview-kubernetes-shop.svg" width="480"/></a></td></tr>
<tr><td align="center" width="50%"><a href="public/templates/cases/sponge-character.png">Full image</a></td><td align="center" width="50%"><a href="public/gallery/kubernetes-shop.svg">Animated SVG</a> · <a href="public/gallery/kubernetes-shop.excalidraw">Editable file</a></td></tr>
</table>

### Handwritten document layout

Lay out Markdown text, code, and tables as editable handwritten notes.

![Handwritten document layout: Python classes and objects](public/readme/document-notes.png)

[Source Markdown](public/readme/document-notes.md) · [Editable file](public/readme/document-notes.excalidraw)

## Editing, presenting and saving

| Goal | How it works |
| --- | --- |
| Change the look | Switch between hand-drawn, pop art, and modern card styles without another model call. |
| Keep a review focused | Select the relevant shapes. Apply or discard the preview. For multiple changes, choose which groups to keep. Locked shapes stay protected. |
| Present a process | Play the flow along arrows or animate a shape along a path. Export animated SVG for playback outside the editor. |
| Keep an editable copy | Save the Excalidraw file or Mermaid source. Back up your workspace before clearing browser data or switching devices. |

## V-Excalibur MCP · Draw with your coding agent

> Read the upload handler in this project. Draw the path from file selection to storage, including what happens when validation fails.

The Model Context Protocol (MCP) gives your coding agent access to V-Excalibur. The agent follows the code it can read. V-Excalibur merges shared steps, picks symbols from the library, and routes the arrows. You can edit the result in Excalidraw.

### Work on the same canvas

1. Ask the agent to open a live canvas and draw the upload flow. Open the local link it returns.
2. Draw a box named **Manual review** next to the failed validation branch.
3. Tell the agent, “Start at the Manual review box I just added and connect it to a new Notify uploader step.” The new step appears on the same canvas.

This works for wireframes and illustrations too. Change “Pay now” to “Reserve” on a checkout screen. Once the canvas saves, ask the agent to match the heading to your new button and add a note that no payment is due today.

Download the `.excalidraw` file before closing the live session.

### Walk through a complex diagram

| Ask the agent | What you get |
| --- | --- |
| “Which services depend on this queue?” | A trace of the relevant connections on the original graph, with the layout preserved. |
| “Prepare this flow for a design review.” | An offline HTML walkthrough you can share, plus the editable drawing. |
| “Sketch the upload form in its empty, uploading, and failed states.” | A wireframe built from editable shapes and text. |

<table width="100%">
<tr><th width="60%">Algorithm selection guide</th><th width="40%">Mobile wireframes</th></tr>
<tr><td><img src="public/readme/mcp-optim.png" width="100%" alt="Algorithm selection guide"/></td><td><img src="public/readme/mcp-power.png" width="100%" alt="Mobile wireframes"/></td></tr>
<tr><th colspan="2">Omni · Inside a local plugin call</th></tr>
<tr><td colspan="2"><img src="public/readme/mcp-omni.png" width="100%" alt="Omni · Inside a local plugin call"/></td></tr>
</table>

### Connect your agent

With Node.js 22 or 24 and npm installed, send this to an agent that can edit project settings. The local drawing server needs no additional model key.

```text
Set up V-Excalibur MCP for this project only. Preserve my existing MCP servers.
Use stdio and run npx -y https://v-excalibur.top/downloads/v-excalibur-mcp-1.4.4.tgz
If project settings are unavailable, ask before changing global settings.
Verify the drawing tools are available and open a live canvas. Tell me if I need to reconnect.
```

[Client setup and manual installation](https://v-excalibur.top/mcp#install)

## Quick start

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

[Report an issue](https://github.com/usernamedadad/V-excalibur/issues/new) · [Share a drawing](https://github.com/usernamedadad/V-excalibur/issues/new?title=Showcase)

## Documentation

Detailed guides are currently in Chinese:

- [User guide](docs/getting-started.md) · [Writing prompts](docs/prompting.md) · [Asset library](docs/library.md) · [Images and documents](docs/attachments.md) · [Excalidraw styles](docs/excalidraw-styles.md)
- [Model connection](docs/model-reasoning.md) · [Development and architecture](docs/development-and-architecture.md) · [Deployment](docs/deployment-and-experience.md)
- [Documentation index](docs/README.md)

## License

Project code is licensed under [MIT](LICENSE).

Thanks to [Excalidraw](https://github.com/excalidraw/excalidraw), [Mermaid](https://github.com/mermaid-js/mermaid), and the asset contributors. Thanks also to [Next AI Draw.io](https://github.com/dayuanjiang/next-ai-draw-io) for inspiration on AI drawing interactions and library use, and [beautiful-mermaid](https://github.com/lukilabs/beautiful-mermaid) for ideas on Mermaid presentation. Third-party dependencies, fonts, and assets retain their own licenses. See the [asset catalog](public/libraries/catalog.json) and [asset licenses](public/libraries/LICENSE).
