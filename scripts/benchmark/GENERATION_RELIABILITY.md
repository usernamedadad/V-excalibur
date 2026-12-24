# Generation reliability: release checks

A 200 response only means an event stream opened. Success means an accepted terminal event: a completed drawing, or a non-empty reply on a native request which explicitly allows replies. No terminal event is not success. Client cancellation and timeouts have different outcomes. A stop after a terminal event must preserve that event's result.

| Risk | Reproducible check / release condition |
| --- | --- |
| Response drops immediately, socket closes, no terminator | Hosted native endpoint with a recorded-shape fixture: one recovery maximum before a drawable mutation, tool turn, substantive output or long delay. Repeated failure must never publish a success. The same visitor task is used, but a real second provider request has its own budget reservation and can incur cost. |
| HTTP 401, 429, 503, substantial or partly painted output | No transport replay, no silent model substitution, no commit of the partial drawing. Leave BYOK requests under their owner's control; never restart on user cancellation or expiry. |
| Chat vs. drawing accounting, client closes immediately, chunk boundaries | Validate the original bytes, reply capability, non-empty reply, fragmented/multiline data, final event at EOF, observed final outcome and exactly one settlement. |
| Duplicate send, late output, canceled or refreshed page | In a real browser test both SDK canvas contents and IndexedDB after interrupts. Restore the last saved draft and resubmittable prompt; do not create phantom history. |
| Quota exhaustion, tab change and delayed save | Inject storage failure/delay into an isolated browser database. Do not falsely claim an edit was saved, overwrite a new draft from an old request, or drop another tab's chat entry. |
| Model formatting, diagram layout and billing | Existing repair, frozen renderer/field benchmark and ledger suites remain mandatory. Do not weaken validation, shed arrows, or increase budgets to make a test green. |

The CI workflow runs the unit/route suites, frozen baseline/field replays and isolated headless editor checks on pushes and PRs. New provider models and changes to streaming, limits, persistence or editing should also exercise the relevant cases before release. The fixtures require no model key and no live user data.

For a production incident, compare anonymous final task outcome, terminal stage, provider attempt count and elapsed time. An early provider EOF is different from a socket read failure or an internal response lacking a terminal event. Never record prompts, model output, canvas contents or credentials. Older records without the terminal subtype cannot be retrospectively assigned a root cause. If no new traffic exists, report “no sample,” not “100% success.” Do not use production customers as fault fixtures or silently replay paid requests.
