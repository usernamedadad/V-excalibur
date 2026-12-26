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

- **AI drawing** — describe your idea or upload a sketch or document. Ask questions about the drawing or select a part for the AI to edit.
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
<tr><td align="center" width="50%"><a href="public/gallery/studio/cloud-delivery.png"><img src="public/gallery/studio/cloud-delivery.png" alt="AWS Production Deployment Architecture" width="100%"/></a><br/><a href="public/gallery/studio/cloud-delivery.png">AWS Production Deployment Architecture</a></td><td align="center" width="50%"><a href="public/gallery/studio/mcp-renderer.png"><img src="public/gallery/studio/mcp-renderer.png" alt="Web Canvas × Coding Agent: Shared Native Renderer" width="100%"/></a><br/><a href="public/gallery/studio/mcp-renderer.png">Web Canvas × Coding Agent: Shared Native Renderer</a></td></tr>
<tr><td align="center" width="50%"><a href="public/readme/gallery-registration-login.png"><img src="public/readme/gallery-registration-login.png" alt="User Registration &amp; Login Flow" width="100%"/></a><br/><a href="public/readme/gallery-registration-login.png">User Registration &amp; Login Flow</a></td><td align="center" width="50%"><a href="public/readme/gallery-installation-journey.png"><img src="public/readme/gallery-installation-journey.png" alt="Document Installation, Setup &amp; Usage" width="100%"/></a><br/><a href="public/readme/gallery-installation-journey.png">Document Installation, Setup &amp; Usage</a></td></tr>
<tr><td align="center" width="50%"><a href="public/readme/mcp-optim.png"><img src="public/readme/mcp-optim.png" alt="Optimization: Failure Modes &amp; Algorithm Selection" width="100%"/></a><br/><a href="public/readme/mcp-optim.excalidraw">Optimization: Failure Modes &amp; Algorithm Selection</a></td><td align="center" width="50%"><a href="public/readme/gallery-lightbulb-laser-staged.svg"><img src="public/readme/gallery-lightbulb-laser-staged.svg" alt="Lightbulbs vs. Laser · Animated" width="100%"/></a><br/>Lightbulbs vs. Laser · Animated · <a href="public/readme/gallery-lightbulb-laser-original.png">Original image</a></td></tr>
<tr><td align="center" width="50%"><a href="public/readme/gallery-receipt-ocr-platform.png"><picture><source media="(prefers-reduced-motion: reduce)" srcset="public/readme/gallery-receipt-ocr-platform.png"/><img src="public/readme/gallery-receipt-ocr-native-flow.svg" alt="Receipt OCR Platform — Architecture Overview" width="100%"/></picture></a><br/><a href="public/readme/gallery-receipt-ocr-platform.png">Receipt OCR Platform — Architecture Overview</a></td><td align="center" width="50%"><a href="public/templates/cases/sponge-character.png"><img src="public/readme/preview-sponge-character.png" alt="SpongeBob · Freehand drawing" width="100%"/></a><br/><a href="public/templates/cases/sponge-character.png">SpongeBob · Freehand drawing</a></td></tr>
</table>

**Animations**　[Kubernetes traffic flow](public/gallery/studio/kubernetes-shop.svg) · [Editable file](public/gallery/studio/kubernetes-shop.excalidraw) · [DDoS object animation](public/gallery/studio/ddos-objects.svg)

### Handwritten document layout

Lay out Markdown text, code, and tables as editable handwritten notes.

<img src="public/readme/cache.png" alt="Cache-aside notes in Chinese" width="480"/>

[Source Markdown](public/readme/cache.md) · [Editable file](public/readme/cache.excalidraw)

## Editing, presenting and saving

| Goal | How it works |
| --- | --- |
| Change the look | Switch between hand-drawn, pop art, and modern card styles without another model call. |
| Edit part of a drawing | Select shapes and describe the change. Ordinary edits save automatically. Undo or restore them under the corresponding reply. You’ll be asked to confirm potential unintended deletions. Locked shapes stay protected. |
| Present a process | Play the flow along arrows or animate a shape along a path. Export animated SVG for playback outside the editor. |
| Keep an editable copy | Save the Excalidraw file or Mermaid source. Back up your workspace before clearing browser data or switching devices. |

## V-Excalibur MCP · Draw with your coding agent

Ask your coding agent for a diagram. Open the local canvas link to watch it take shape, or let it finish in the background. Change a shape by hand, then ask the agent to continue on the same canvas. Download the editable file before closing the session.

https://github.com/user-attachments/assets/72603ccd-cb10-4366-8171-e227e97b4103

### Connect your agent

With Node.js 22 or 24 and npm installed, send this to an agent that can edit project settings. The local drawing server needs no additional model key.

```text
Set up V-Excalibur MCP for this project only. Preserve my existing MCP servers.
Use stdio and run npx -y https://v-excalibur.top/downloads/v-excalibur-mcp-1.4.7.tgz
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
