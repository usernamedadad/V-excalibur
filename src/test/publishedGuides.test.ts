import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { mcpVersion } from "../../scripts/mcp/version";

const read = (file: string) => readFileSync(file, "utf8");
const guides = ["README.md", "README.en.md"];

describe("published walkthroughs and installation links", () => {
  it("embeds the same GitHub film in both READMEs", () => {
    const videos = guides.map(file =>
      read(file).match(/^https:\/\/github\.com\/user-attachments\/assets\/[\da-f-]+/gm)
    );
    expect(videos[0]).toBeTruthy();
    expect(videos[1]).toEqual(videos[0]);
  });

  it.each(["overview", "mcp"])("keeps translated %s cues on the same timeline", film => {
    const cues = (locale: string) =>
      read(`public/showcase/${film}.${locale}.vtt`).match(/^[\d:.]+ --> [\d:.]+/gm);
    expect(cues("en")).toBeTruthy();
    expect(cues("zh")).toEqual(cues("en"));
  });

  it("points every setup guide at the shipped MCP archive", () => {
    const archive = `v-excalibur-mcp-${mcpVersion}.tgz`;
    expect(existsSync("public/downloads/" + archive)).toBe(true);
    for (const file of [...guides, "scripts/mcp/README.md"]) {
      const packages = read(file).match(/v-excalibur-mcp-[\d.]+\.tgz/g);
      expect([...new Set(packages)], file).toEqual([archive]);
    }
  });
});
