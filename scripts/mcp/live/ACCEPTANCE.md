# Canvas-first MCP acceptance (1.4.6 candidate)

This is a **local release candidate** based on `c22cdf833c2dab2c98799f61699a41145ade78ee`. It does not change hosted services, client installations or the showcase video.

## Contract

A normal request starts or reuses a shared local drawing session. `canvas_start` returns the link without waiting indefinitely for a user; local browser launch is best effort and can be disabled using `MCP_OPEN_BROWSER=0`. A tokenized HTTP GET alone cannot mark the canvas ready. Visible, initialized editors report readiness after a paint opportunity and renew a short lease. New graphs and freeform art cannot bypass it.

Draft packets contain real native elements; the previous committed version remains intact throughout. The editable/visible stream is not token streaming: stdio tools receive complete arguments from the host. The renderer can publish a viable source subset/first graph candidate while completing the remaining local work. Dependency-safe batches are acknowledged by the viewer and committed together only at the end. Existing layout scoring, library matching and final rendering are reused. Some indivisible drawings do not have a useful first subset.

A disconnected viewer cannot acknowledge a new draft. Short interruptions can resume the active operation; a prolonged lack of acknowledgment cancels it without touching the committed scene. Missing or changing revisions cause a read/retry instead of silent replacement. Unsaved local hand edits can recover within the same browser tab and canvas; this is not durable storage for server sessions after the MCP process exits.

## Reproduce without model calls

- `npm run mcp:pack` builds the named candidate. The previous archive remains in `public/downloads/`.
- `npm run mcp:verify` extracts the previous and candidate tarballs into an ignored run directory, invokes real stdio, runs the session/drawing contract tests and loads the live editor in a real headless browser. On Windows it uses Edge by default; on other platforms set `CHROME_CHANNEL` to an installed channel as needed.
- The [fixtures](fixtures/README.md) come from actual earlier runs on public issue briefs, not from a fresh paid model call. One has 224 final semantic graph elements; the other has 96 final freeform artwork elements. Compare labels, types, styles, group/binding references and geometry after normalizing run-specific identifiers. Previously rendered decorative sketch strokes can differ at subpixel-to-few-pixel scale between repeated old runs.
- `npm run test`, `node node_modules/typescript/bin/tsc --noEmit -p scripts/tsconfig.json`, `npm run lint`; `node scripts/mcp/smoke.mjs output/mcp/package/scripts/mcp/server.mjs` for the explicit private benchmark/offline path.

## Acceptance scope

- No standalone create/PNG result. The normal client cannot draw into an absent, unopened or hidden/unready session. An ordinary link preview does not initialize the editor. Genuine editor writes can still be performed by a browser automation that acts as a viewer: this is a readiness handshake, not proof that a human is watching the screen.
- Native pixels change while the server's committed canvas is still empty; both historical chart types are compared with the old release. Repeating the same committed operation does not add a version.
- Two independent sessions, opening a second hash in the same tab, manual browser drawing, reading it through the agent and applying an edit, original file download, explicit PNG export, closing/reopening a tab, cancellation and failed acknowledgments are covered by the acceptance sequence. Hidden-tab visibility is simulated in headless Chromium; visible initialization, browser painting, download and close/reopen are real.
- An isolated Claude Code local configuration connected to the candidate over stdio without an inference call. The user's installed Antigravity/Helium configuration was **not** changed or rerun against this candidate. Its earlier PNG behavior is evidence about 1.4.5, not a 1.4.6 end-to-end client test.
- A client which displays tool results only after finishing its reply may require the user to say that the canvas is open. The server cannot resume a finished model turn by itself. Ordinary streaming is host-independent; model token-level streaming is not claimed. No migration of existing drafts, monitoring, telemetry, automatic deployment or paid model calls are part of this patch.

## Fresh drawing ID recovery

For new scene batches only, an unreferenced repeated shape ID can be renamed without losing either shape. The first ID stays unchanged; later distinct shapes get deterministic unused IDs. Ambiguous references and indistinguishable copies are rejected before the first draft, with input indices for the agent to correct. Local editing does not rename existing elements. This handles an identifier mistake, not a bad composition or every kind of malformed input.

The additional real-browser regression is `node scripts/mcp/live/verify-canvas-id-collision.mjs`. See the fixture README for the old package and baseline options. It includes a real 101-element rejected model response, five separate historical diagrams, draft/commit behavior, and a retry after an ambiguous reference is corrected. No paid model is used.

## Rollback

Before changing a client installation, download any current editable drawing and retain its existing MCP launch configuration. Stop the candidate process, restore the previous launch target and reconnect. The base commit and original 1.4.5 archive are unchanged; local sessions belong to a running process, not to a portable cross-version session database.
