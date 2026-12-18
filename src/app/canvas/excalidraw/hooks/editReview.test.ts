import { describe, expect, it, vi } from "vitest";
import { editChanges, waitForEditReview, type EditReview } from "./editReview";

describe("edit review", () => {
  const changes = new Map([["new", "added"], ["edge", "modified"], ["title", "removed"]] as const);
  it("compares live elements by ID including bindings without counting editor bookkeeping or shadows", () => {
    const card = { id: "card", type: "rectangle", x: 20, version: 1, index: "a0" };
    const edge = { id: "edge", type: "arrow", startBinding: { elementId: "card" } };
    const label = { id: "title", type: "text", text: "Old" };
    expect(editChanges([card, edge, label, { id: "gone", type: "line", isDeleted: true }], [
      { ...card, index: "a1", seed: 10, version: 2, versionNonce: 99, updated: 129, isDeleted: false },
      { ...edge, startBinding: null },
      { ...label, isDeleted: true },
      { id: "new", type: "text" },
      { id: "vex-style-shadow-card", type: "rectangle", customData: {
        vexStyleDecoration: { version: 1, ownerId: "card" },
      } },
    ])).toEqual(changes);
  });

  it("previews the edited scene first, allows comparison and ignores late clicks after applying", async () => {
    const preview = vi.fn();
    let review!: EditReview;
    const decision = waitForEditReview(new AbortController().signal, changes, preview, value => { review = value; });
    expect(review.original).toBe(false);
    review.show(true);
    expect(review.original).toBe(true);
    review.apply();
    review.show(false);
    await expect(decision).resolves.toBeUndefined();
    expect(preview.mock.calls).toEqual([[false], [true]]);
  });

  it("rejects pending and pre-cancelled decisions on discard or unmount", async () => {
    const controller = new AbortController();
    const preview = vi.fn();
    let review!: EditReview;
    const decision = waitForEditReview(controller.signal, changes, preview, value => { review = value; });
    controller.abort();
    review.apply();
    review.show(true);
    await expect(decision).rejects.toMatchObject({ name: "AbortError" });
    await expect(waitForEditReview(controller.signal, changes, preview, vi.fn())).rejects.toMatchObject({ name: "AbortError" });
    expect(preview).toHaveBeenCalledTimes(1);
  });

  it("propagates a scene conflict during comparison and blocks subsequent approval", async () => {
    let review!: EditReview;
    const decision = waitForEditReview(new AbortController().signal, changes, original => {
      if (original) throw new Error("scene changed");
    }, value => { review = value; });
    review.show(true);
    review.apply();
    await expect(decision).rejects.toThrow("scene changed");
  });
});
