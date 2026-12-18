<p align="center"><a href="README.md">简体中文</a> · <b>English</b></p>

<p align="center">
  <img src="public/brand/v-excalibur-blue.svg" alt="V-Excalibur logo" width="80" height="86" />
</p>

<h1 align="center">V-Excalibur</h1>

<p align="center"><strong>An AI workspace for freeform drawing</strong></p>

<p align="center">
  Draft with AI, edit freely in Excalidraw, and describe relationships with Mermaid source.<br />
  Turn documents into handwritten notes, with shapes, text, and reusable assets on one canvas.
</p>

<p align="center">
  <a href="https://v-excalibur.top/">Start drawing</a> &nbsp; / &nbsp;
  <a href="public/showcase/overview.mp4">Watch demo</a> &nbsp; / &nbsp;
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

## Examples

<table width="100%">
  <tr>
    <td align="center" width="50%"><strong>Receipt OCR architecture</strong><br /><img src="public/showcase/receipt-architecture.png" alt="Receipt OCR architecture" width="460" /></td>
    <td align="center" width="50%"><strong>Bug-catching penguin</strong><br /><img src="public/readme/penguin-bug-hunt.png" alt="Bug-catching penguin" width="460" /></td>
  </tr>
  <tr>
    <td align="center" width="50%"><strong>Product launch mind map</strong><br /><img src="public/readme/preview-release-mindmap.png" alt="Product launch mind map" width="460" /></td>
    <td align="center" width="50%"><strong>Handwritten notes</strong><br /><img src="public/readme/document-notes.png" alt="Handwritten notes" width="460" /></td>
  </tr>
</table>

[Browse templates in the workbench →](https://v-excalibur.top/templates)

## Draw with a coding agent

V-Excalibur connects to your coding agent through the Model Context Protocol (MCP). The agent reads the code you give it access to. V-Excalibur lays out the diagram and connects the shapes on a local Excalidraw canvas.

You can draw a step by hand and ask the agent to continue from it. For a walkthrough, highlight one path without moving the rest of the diagram.

[Watch the demo and connect your agent →](https://v-excalibur.top/mcp)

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
