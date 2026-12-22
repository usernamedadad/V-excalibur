# Workbench-mode replay: scope and connector clearance

The web workbench preserves the model's initial composition. Use `--workbench` to pass that same option to the offline browser renderer. The default is unchanged; neither command below contacts a model.

```sh
npm run bench:replay -- check-field --workbench --field
npm run bench:replay -- check-holdout --workbench --holdout
```

The output folder contains each editable scene, a PNG exported after official Excalidraw restore, and a report with pairs of affected element IDs. This is browser rendering of recorded responses, **not** fresh model generation.

## Frozen geometry comparison, 2026-12-22

Both sides use the same nine field and five holdout recordings and workbench mode. Baseline: `1fd7ac3`. Aggregate counts:

| Metric | Baseline | Candidate |
|---|---:|---:|
| Scene elements / arrows / bound arrows | 1397 / 196 / 170 | 1397 / 196 / 170 |
| Arrow path over unrelated text | 7 | 0 |
| Arrow path through unrelated node | 4 | 0 |
| Conflicting connector pairs (crossing, overlap or crowded terminals) | 12 | 7 |
| Detached bound endpoints | 0 | 0 |
| Arrow caption on another node | 2 | 2 |

The general line-over-node count is 16 → 12: the other twelve marks are drawing strokes/table dividers, not arrows. All original element IDs and text, arrowheads and endpoint IDs are retained. Eight arrows changed geometry; non-text node bounds did not move. No case increased its conflict count. In the event pipeline specifically, 27 arrows remained; text hits 3 → 0, arrow/node hits 3 → 0, conflicts 4 → 1. These cases are evidence of a bounded routing change, not a guarantee for every layout.

## Model instructions

The structured first-draft contract asks for the requested scope, not a fixed number of nodes. A plain swimlane prioritizes responsibility and handoffs; explicitly requested BPMN still gets formal notation guidance. API-boundary tests verify brief and detailed hiring prompts, an unrelated workflow and an illustration, without rewriting user text or calling a paid model. The archived hiring screenshot is not a native response recording; this experiment does **not** claim improved hiring images from an actual model rerun.
