import { expect, it } from "vitest";
import { matchesLibraryTerm } from "./matchTerm";
import { selectLibraryCandidates, relevantLibraryItem } from "./candidates";

it.each([
  ["Design a Logo", "go", false], ["draw an architecture", "c", false],
  ["使用 Go 语言", "go", true], ["Use React and Docker", "react", true],
  ["Use VS Code", "vscode", true], ["Use Visual Studio Code", "visualstudiocode", true],
  ["use Docker-compose", "docker", true], ["用容器平台画图", "容器平台", true],
  ["C++ 和 C#", "c++", true], ["C++ 和 C#", "c#", true],
] as const)("matches explicit terms in %s without unrelated substrings", (prompt, term, expected) => {
  expect(matchesLibraryTerm(prompt, term)).toBe(expected);
});

it("fixes false promotion while retaining the candidate set and explicit name preferences", () => {
  const elements = [{ id: "shape", type: "rectangle", x: 0, y: 0, width: 80, height: 80 }];
  const items = [{ id: "a", name: "Paper", elements }, { id: "z", name: "go", elements }];
  expect(selectLibraryCandidates(items, {}, "设计一个 Logo").map(item => item.name)).toEqual(["Paper", "go"]);
  expect(selectLibraryCandidates(items, {}, "使用 Go").map(item => item.name)).toEqual(["go", "Paper"]);
  expect(relevantLibraryItem({ name: "go" }, "设计 Logo")).toBe(false);
});
