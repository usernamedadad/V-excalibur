import type { DiagramDiagnostic } from "../ir/types";

export interface PlanningRepairBudget {
  maxAttempts: number;
  maxDiagnosticItems: number;
  maxDiagnosticChars: number;
  modelTimeoutMs: number;
  maxPlanContextChars: number;
}

export const DEFAULT_PLANNING_REPAIR_BUDGET: Readonly<PlanningRepairBudget> = Object.freeze({
  maxAttempts: 2, maxDiagnosticItems: 12, maxDiagnosticChars: 6000, modelTimeoutMs: 180_000,
  maxPlanContextChars: 48_000,
});

/** Keep the browser's overall deadline beyond the server's bounded model attempts. */
export function planningClientTimeoutMs(budget: PlanningRepairBudget = DEFAULT_PLANNING_REPAIR_BUDGET): number {
  return budget.maxAttempts * budget.modelTimeoutMs + 15_000;
}

export function resolvePlanningRepairBudget(overrides: Partial<PlanningRepairBudget> = {}): PlanningRepairBudget {
  const budget = { ...DEFAULT_PLANNING_REPAIR_BUDGET, ...overrides };
  for (const [key, value] of Object.entries(budget)) {
    if (!Number.isSafeInteger(value) || value < 1) throw new Error(`Invalid planning repair budget: ${key}`);
  }
  return budget;
}

// These findings cannot establish meaning deterministically. A model may investigate,
// but unchanged or synonymous wording remains unverified until reviewed.
const REVIEW_CODES = new Set([
  "semantic-explicit-requirement-unverified", "semantic-relation-role-unverified",
  "semantic-relation-direction-unverified", "semantic-conflicting-relation-role",
  "semantic-disconnected-components", "semantic-detached-module",
  "flowchart-unreachable-branch", "flowchart-no-exit-path",
  "semantic-read-result-unverified",
  "semantic-generic-output-label",
]);

export function repairDisposition(diagnostic: DiagramDiagnostic): "structural-repair" | "semantic-review" {
  return REVIEW_CODES.has(diagnostic.code) ? "semantic-review" : "structural-repair";
}

export function repairInstructions(diagnostics: DiagramDiagnostic[], budget: PlanningRepairBudget): string[] {
  let remaining = budget.maxDiagnosticChars;
  const result: string[] = [];
  for (const diagnostic of diagnostics.slice(0, budget.maxDiagnosticItems)) {
    const ids = diagnostic.elementIds?.length ? ` elements=${JSON.stringify(diagnostic.elementIds)}` : "";
    const item = `[${repairDisposition(diagnostic)}] ${diagnostic.code}${ids}: ${diagnostic.message}`;
    // Never truncate JSON/IDs or a warning halfway and present it as complete evidence.
    if (item.length > remaining) continue;
    result.push(item);
    remaining -= item.length;
  }
  return result;
}
