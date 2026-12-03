import { existsSync, readFileSync } from "node:fs";
import { expect, it } from "vitest";

it("removes standalone material/history pages and dangling UI entry points, not saved data APIs", () => {
  expect(existsSync(new URL("../app/assets/page.tsx", import.meta.url))).toBe(false);
  expect(existsSync(new URL("../app/history/page.tsx", import.meta.url))).toBe(false);
  for (const file of ["./AppShell.tsx", "./EditorLayout.tsx", "./AIAssistantPanel.tsx"]) {
    expect(readFileSync(new URL(file, import.meta.url), "utf8")).not.toMatch(/href=[^\n]*(?:\/assets|\/history)|assetPickerOpen|toggleAssetPicker/);
  }
  expect(existsSync(new URL("../app/api/projects/[id]/history/route.ts", import.meta.url))).toBe(true);
});
