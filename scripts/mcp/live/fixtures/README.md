# Historical first-canvas regression inputs

These are unchanged native input payloads previously produced for public GitHub issues by the project's December 18 MCP benchmark. They are fixed replay fixtures, not new model output. The regression scripts do not call a model.

- historical-picker.json: semantic graph, benchmark review18-json/picker.graph.json; source https://github.com/SRH-AI-AUTOMATION-GARBAGE-PICKERS/The-garbage-picker/issues/24. SHA-256 49A095FD4245E9A5CC13092A99ED17BD90A2F5FCAC0AF66F48BCEA97B8E5CA99.
- historical-optimizer.json: positioned freeform artwork, benchmark review18-free/optim.graph.json; source https://github.com/deng-group/MLE4217_5219_book/issues/22. SHA-256 CCA7CFDFDE936B49F08DDDE76000B9CA415DFF57FFC85FF9393641294DC92726.

capture-canvas-first-baseline.mjs invokes the 1.4.5 release tarball via real stdio and writes final native scenes to ignored output/qa-baseline145/reference.json. verify-canvas-first.mjs invokes the new server via real stdio and opens only a headless browser. It compares those same inputs' native final text/style/element order/binding/group relationships and geometric fields (including arrow points) against the independently captured baseline. Random ID namespaces and timestamps are intentionally excluded; absolute numeric tolerance is 0.5 pixels, except 2 pixels for coordinate/dimension/point variation in randomized decorative graph artwork (not text, bindings, node positions, or arrow geometry). The user-facing graph is not regenerated in another model.

The hidden-page test explicitly simulates document visibility in Chromium because headless tabs do not behave uniformly. It is separate from the ordinary visible real-browser initialization and actual canvas pixel test.

## Duplicate-ID real input regression (December 22)

- historical-power.json: positioned freeform benchmark review18-free/power.graph.json, public issue https://github.com/chinonsomartins/PowerGuard/issues/5. SHA-256 D9A717465FD69B7A812D6BC5E752EF5D7FDB4B4092BD0AEC49EB96BCFB58134C.
- historical-states.json: positioned freeform benchmark review18-free/states.graph.json, public issue https://github.com/jmmana/WarUI/issues/3068. SHA-256 C1DD71EB99DDD1FB4AADFD5B9CD926DFE1B47CE07FB88D77DBC8BBE8A49E5D08.
- historical-yew.json: semantic graph benchmark review18-json/yew.graph.json, public issue https://github.com/yewstack/yew/issues/1915. SHA-256 AB7A11E71842F5567E82941BDEF86F53A518B2F6B4C48D1253A2755FDF70FC82.
- qwen-optimizer-collision.json: unchanged 101-element output from real December 22 Qwen retest of the public Optimization issue described above. Input indexes 14 (rectangle) and 30 (text) both use cB, and no authored element references that ID. SHA-256 3C273EFA0EBAFA5AE07C901DA9CD8FE9D7842CD6E7B8F996841FC28466403890.

verify-canvas-id-collision.mjs launches real stdio clients for each extracted version, an actual headless browser, and replays five historical cases. The old package also replays only a manually corrected copy of the collision input (index 30 uniquely renamed), with which the actual candidate repair is compared. To use already-captured baseline, set QA_ID_USE_BASELINE=1. Set QA_ID_OLD_ENTRY and QA_CANDIDATE_ENTRY to the old/new extracted entrypoints as necessary. For capture alone QA_ID_BASELINE_ONLY=1. The output cache is ignored.

The historical 1.4.6 package must be extracted from parent candidate commit 04adeeb8df17588764d9c37479bc913f7d16d78c, path public/downloads/v-excalibur-mcp-1.4.6.tgz (SHA-256 972C99628E8F8F7356411A0A19808D1472629B2156B647696943CAC6B18E514C). Do not use the same-named tarball in the current patch checkout as the baseline; do not commit a duplicate release tarball. This matters because the patch may keep the same release version while being reviewed.
