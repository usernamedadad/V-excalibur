export type FlowPhase = "Ghost" | "Reveal" | "Flow" | "Context" | "Complete";
export type FlowRole = "node" | "edge" | "context";
export interface FlowItem { id: string; role: FlowRole }
export interface FlowCue extends FlowItem { at: number; duration: number }
export interface FlowTimeline {
  duration: number;
  phases: Array<{ phase: FlowPhase; at: number }>;
  cues: FlowCue[];
}

/** Fixed phase budgets; increasing graph size batches items, never extends runtime. */
export function flowTimeline(items: FlowItem[]): FlowTimeline {
  const phases: FlowTimeline["phases"] = [{ phase: "Ghost", at: 0 }];
  const cues: FlowCue[] = [];
  const seen = new Set<string>();
  let at = 180;
  const budgets: Array<[FlowRole, FlowPhase, number]> = [["node", "Reveal", 800], ["edge", "Flow", 1000], ["context", "Context", 450]];
  for (const [role, phase, budget] of budgets) {
    const group = items.filter(item => item.role === role && item.id && !seen.has(item.id));
    if (!group.length) continue;
    phases.push({ phase, at });
    group.forEach((item, index) => {
      if (seen.has(item.id)) return;
      seen.add(item.id);
      const delay = Math.floor(index / Math.max(1, Math.ceil(group.length / 6))) * budget * 0.1;
      cues.push({ ...item, at: at + delay, duration: budget * 0.4 });
    });
    at += budget;
  }
  phases.push({ phase: "Complete", at });
  return { duration: at + 120, phases, cues };
}
