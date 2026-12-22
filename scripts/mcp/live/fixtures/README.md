# Historical first-canvas regression inputs

These are unchanged native input payloads previously produced for public GitHub issues by the project's December 18 MCP benchmark. They are fixed replay fixtures, not new model output. The regression scripts do not call a model.

- historical-picker.json: semantic graph, benchmark review18-json/picker.graph.json; source https://github.com/SRH-AI-AUTOMATION-GARBAGE-PICKERS/The-garbage-picker/issues/24. SHA-256 49A095FD4245E9A5CC13092A99ED17BD90A2F5FCAC0AF66F48BCEA97B8E5CA99.
- historical-optimizer.json: positioned freeform artwork, benchmark review18-free/optim.graph.json; source https://github.com/deng-group/MLE4217_5219_book/issues/22. SHA-256 CCA7CFDFDE936B49F08DDDE76000B9CA415DFF57FFC85FF9393641294DC92726.

capture-canvas-first-baseline.mjs invokes the 1.4.5 release tarball via real stdio and writes final native scenes to ignored output/qa-baseline145/reference.json. verify-canvas-first.mjs invokes the new server via real stdio and opens only a headless browser. It compares those same inputs' native final text/style/element order/binding/group relationships and geometric fields (including arrow points) against the independently captured baseline. Random ID namespaces and timestamps are intentionally excluded; absolute numeric tolerance is 0.5 pixels, except 2 pixels for coordinate/dimension/point variation in randomized decorative graph artwork (not text, bindings, node positions, or arrow geometry). The user-facing graph is not regenerated in another model.

The hidden-page test explicitly simulates document visibility in Chromium because headless tabs do not behave uniformly. It is separate from the ordinary visible real-browser initialization and actual canvas pixel test.
