import { describe, expect, it } from "vitest";
import { calculateSemanticNodeSize, measureTextBlock } from "./textMetrics";

describe("text metrics", () => {
  it("accounts for wide CJK glyphs deterministically", () => {
    const chinese = measureTextBlock("用户请求", { fontSize: 16 });
    const latin = measureTextBlock("user", { fontSize: 16 });

    expect(chinese.width).toBeGreaterThan(latin.width);
  });

  it("wraps long labels and increases height", () => {
    const singleLine = measureTextBlock("short label", { fontSize: 16, maxWidth: 240 });
    const wrapped = measureTextBlock("This is a much longer label that needs multiple lines", {
      fontSize: 16,
      maxWidth: 120,
    });

    expect(wrapped.lines.length).toBeGreaterThan(1);
    expect(wrapped.height).toBeGreaterThan(singleLine.height);
  });

  it("reserves editable member rows for class and ER nodes", () => {
    const basic = calculateSemanticNodeSize({ id: "a", kind: "class", label: "User" });
    const detailed = calculateSemanticNodeSize({
      id: "b",
      kind: "class",
      label: "User",
      data: { attributes: ["+ id: UUID", "+ email: string"], methods: ["+ login(): Session"] },
    });

    expect(detailed.height).toBeGreaterThan(basic.height);
    expect(detailed.sections).toHaveLength(3);
  });

  it("preserves UML visibility, method parameters and ER field constraints in editable lines", () => {
    const classNode = calculateSemanticNodeSize({
      id: "service",
      kind: "class",
      label: "AccountService",
      data: {
        attributes: [{ name: "repository", type: "Repository", visibility: "private" }],
        methods: [{
          name: "find",
          visibility: "public",
          parameters: [{ name: "id", type: "UUID" }],
          returnType: "Account",
        }],
      },
    });
    const entity = calculateSemanticNodeSize({
      id: "account",
      kind: "entity",
      label: "account",
      data: { fields: [{ name: "owner_id", type: "UUID", primaryKey: true, foreignKey: true, nullable: true }] },
    });

    expect(classNode.sections.find((section) => section.role === "attributes")?.lines)
      .toEqual(["- repository: Repository"]);
    expect(classNode.sections.find((section) => section.role === "methods")?.lines)
      .toEqual(["+ find(id: UUID): Account"]);
    expect(entity.sections.find((section) => section.role === "fields")?.lines)
      .toEqual(["PK FK owner_id: UUID [nullable]"]);
  });

  it("uses compact professional geometry for state terminals and activity synchronization bars", () => {
    expect(calculateSemanticNodeSize({ id: "start", kind: "initial", label: "开始" }))
      .toMatchObject({ width: 28, height: 28, sections: [] });
    expect(calculateSemanticNodeSize({ id: "fork", kind: "fork", label: "并行" }))
      .toMatchObject({ width: 120, height: 12, sections: [] });
  });
});
