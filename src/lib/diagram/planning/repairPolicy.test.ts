import { describe, expect, it } from "vitest";
import { planningClientTimeoutMs, resolvePlanningRepairBudget } from "./repairPolicy";

describe("planning interaction budget", () => {
  it("keeps the client deadline beyond all bounded server model attempts", () => {
    const budget = resolvePlanningRepairBudget();
    expect(planningClientTimeoutMs(budget)).toBeGreaterThan(budget.maxAttempts * budget.modelTimeoutMs);
    expect(planningClientTimeoutMs(resolvePlanningRepairBudget({ maxAttempts: 3, modelTimeoutMs: 20_000 })))
      .toBe(75_000);
  });
});
