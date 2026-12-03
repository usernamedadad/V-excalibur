import { describe, expect, it } from "vitest";
import { enqueueMermaidRender } from "./mermaidRenderQueue";

describe("Mermaid appearance rendering queue", () => {
  it("keeps configuration and rendering atomic when styles change rapidly", async () => {
    const events: string[] = [];
    let release!: () => void;
    const held = new Promise<void>(resolve => { release = resolve; });
    const first = enqueueMermaidRender(async () => { events.push("clear:init"); await held; events.push("clear:render"); });
    const second = enqueueMermaidRender(async () => { events.push("sketch:init", "sketch:render"); });
    await Promise.resolve();
    expect(events).toEqual(["clear:init"]);
    release();
    await Promise.all([first, second]);
    expect(events).toEqual(["clear:init", "clear:render", "sketch:init", "sketch:render"]);
  });
  it("a failed render does not block the next style", async () => {
    await expect(enqueueMermaidRender(async () => { throw new Error("syntax"); })).rejects.toThrow("syntax");
    await expect(enqueueMermaidRender(async () => "next")).resolves.toBe("next");
  });
});
