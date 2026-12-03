/** Reusing a sent message edits only text; sending remains an explicit action. */
export function promptReuseAction(draft: string, prompt: string, busy: boolean): "ignore" | "fill" | "confirm" {
  if (busy || !prompt.trim()) return "ignore";
  return draft.trim() && draft !== prompt ? "confirm" : "fill";
}
