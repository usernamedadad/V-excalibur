import type { DiagramDiagnostic, SemanticNode } from "../../ir/types";
import { diagnostic } from "../shared";

const VISIBILITY: Record<string, string> = { "+": "public", "-": "private", "#": "protected", "~": "package" };

export function normalizeClassNode(node: SemanticNode): SemanticNode {
  const kind = node.kind.trim().toLowerCase().replace(/[ _]+/g, "-");
  const canonical = ({ abstract: "abstract-class", abstractclass: "abstract-class", enumeration: "enum" } as Record<string, string>)[kind] || kind;
  if (!node.data) return { ...node, kind: canonical };
  const data = { ...node.data };
  for (const [key, alias] of [["attributes", "fields"], ["methods", "operations"]]) {
    const value = data[key] ?? data[alias];
    if (value !== undefined) data[key] = Array.isArray(value) ? value.map(normalizeMember) : value;
  }
  return { ...node, kind: canonical, data };
}

function normalizeMember(value: unknown): unknown {
  if (typeof value === "string") return value.trim();
  if (!value || typeof value !== "object" || Array.isArray(value)) return value;
  const member = { ...value } as Record<string, unknown>;
  if (typeof member.name === "string") member.name = member.name.trim();
  if (typeof member.visibility === "string") {
    const visibility = member.visibility.trim().toLowerCase();
    member.visibility = VISIBILITY[visibility] || visibility;
  }
  return member;
}

export function validateMembers(node: SemanticNode): DiagramDiagnostic[] {
  const diagnostics: DiagramDiagnostic[] = [];
  for (const key of ["attributes", "methods"]) {
    const members = node.data?.[key];
    if (members === undefined) continue;
    if (!Array.isArray(members)) {
      diagnostics.push(diagnostic("class-invalid-member", "warning", "类成员必须是属性或方法列表", [node.id]));
      continue;
    }
    const identities = members.map((member) => memberIdentity(member, key === "methods")).filter(Boolean);
    if (new Set(identities).size !== identities.length) {
      diagnostics.push(diagnostic("class-duplicate-member", "warning", "类中存在重复的属性或方法签名", [node.id]));
    }
    if (members.some(invalidMember)) {
      diagnostics.push(diagnostic("class-invalid-member", "warning", "类成员缺少名称或包含无效可见性", [node.id]));
    }
  }
  return diagnostics;
}

function invalidMember(value: unknown): boolean {
  if (typeof value === "string") return !value.replace(/^[+#~-]\s*/, "").split(/[:(]/)[0].trim();
  if (!value || typeof value !== "object" || Array.isArray(value)) return true;
  const member = value as Record<string, unknown>;
  return typeof member.name !== "string" || !member.name.trim()
    || (member.visibility !== undefined && !["public", "private", "protected", "package"].includes(String(member.visibility)));
}

function memberIdentity(value: unknown, method: boolean): string {
  if (typeof value === "string") {
    const text = value.replace(/^[+#~-]\s*/, "").trim();
    if (!method) return text.split(":")[0].trim();
    // Retain parameter spelling and types: unknown signatures must not collapse overloads.
    const end = text.lastIndexOf(")");
    return end >= 0 ? text.slice(0, end + 1).replace(/\s+/g, "") : text;
  }
  if (!value || typeof value !== "object" || Array.isArray(value)) return "";
  const member = value as Record<string, unknown>;
  if (typeof member.name !== "string" || !member.name.trim()) return "";
  if (!method) return member.name.trim();
  const parameters = member.parameters ?? member.params;
  return `${member.name.trim()}::${JSON.stringify(parameters ?? null)}`;
}
