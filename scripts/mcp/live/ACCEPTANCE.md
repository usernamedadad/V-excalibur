# Canvas-first MCP acceptance (1.4.7)

Version 1.4.7 keeps the shared canvas editable when the viewer is closed. The browser checks cover foreground previews, background completion and manual arrow direction. The 1.4.5 archive remains the layout baseline.

## Contract

A drawing requires a shared session. A visible editor acknowledges batches to pace the preview. Opening the URL is optional and MCP_OPEN_BROWSER=0 disables automatic browser launch.

Draft packets contain real native elements; the previous committed version remains intact throughout. The editable/visible stream is not token streaming: stdio tools receive complete arguments from the host. The renderer can publish a viable source subset/first graph candidate while completing the remaining local work. A visible viewer acknowledges batches to pace the animation. All batches commit together at the end. Existing layout scoring, library matching and final rendering are reused. Some indivisible drawings do not have a useful first subset.

If the viewer is absent or stops acknowledging previews, drawing can finish in the background. Pending browser edits, revision conflicts and cancellation still block the commit. Keep the server running to reopen the same link.

## Reproduce without model calls

- `npm run mcp:pack` builds the named candidate. The previous archive remains in `public/downloads/`.
- `npm run mcp:verify` extracts the previous and candidate tarballs into an ignored run directory, invokes real stdio, runs the session/drawing contract tests and loads the live editor in a real headless browser. On Windows it uses Edge by default; on other platforms set `CHROME_CHANNEL` to an installed channel as needed.
- The [fixtures](fixtures/README.md) come from actual earlier runs on public issue briefs, not from a fresh paid model call. One has 224 final semantic graph elements; the other has 96 final freeform artwork elements. Compare labels, types, styles, group/binding references and geometry after normalizing run-specific identifiers. Previously rendered decorative sketch strokes can differ at subpixel-to-few-pixel scale between repeated old runs.
- `npm run test`, `node node_modules/typescript/bin/tsc --noEmit -p scripts/tsconfig.json`, `npm run lint`; `node scripts/mcp/smoke.mjs output/mcp/package/scripts/mcp/server.mjs` for the explicit private benchmark/offline path.

## Acceptance scope

- Creation requires a session and base revision. An unopened or hidden canvas can receive a complete drawing. A link preview never counts as a visible editor.
- Native pixels change while the server's committed canvas is still empty; both historical chart types are compared with the old release. Repeating the same committed operation does not add a version.
- Two independent sessions, opening a second hash in the same tab, manual browser drawing, reading it through the agent and applying an edit, original file download, explicit PNG export, closing/reopening a tab, cancellation and failed acknowledgments are covered by the acceptance sequence. Hidden-tab visibility is simulated in headless Chromium; visible initialization, browser painting, download and close/reopen are real.
- These checks use real stdio and a headless browser with recorded inputs. They do not call a model or test a specific desktop client. Clients can deliver the link at the end of the turn without delaying the drawing.

## Fresh drawing ID recovery

For new scene batches only, an unreferenced repeated shape ID can be renamed without losing either shape. The first ID stays unchanged; later distinct shapes get deterministic unused IDs. Ambiguous references and indistinguishable copies are rejected before the first draft, with input indices for the agent to correct. Local editing does not rename existing elements. This handles an identifier mistake, not a bad composition or every kind of malformed input.

The additional real-browser regression is `node scripts/mcp/live/verify-canvas-id-collision.mjs`. See the fixture README for the old package and baseline options. It includes a real 101-element rejected model response, five separate historical diagrams, draft/commit behavior, and a retry after an ambiguous reference is corrected. No paid model is used.

## Rollback

Before changing a client installation, download any current editable drawing and retain its existing MCP launch configuration. Stop the candidate process, restore the previous launch target and reconnect. The 1.4.6 package remains available for rollback; local sessions belong to a running process, not to a portable cross-version session database.
