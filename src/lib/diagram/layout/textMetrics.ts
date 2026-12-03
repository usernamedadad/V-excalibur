import type { SemanticNode } from "../ir/types";
import type { LayoutTextSection } from "./types";

const DEFAULT_FONT = "Inter, system-ui, sans-serif";
const DEFAULT_LINE_HEIGHT = 1.35;

export interface TextMeasureStyle {
  fontSize: number;
  fontFamily?: string;
  fontWeight?: number;
}

export interface TextBlockOptions extends TextMeasureStyle {
  lineHeight?: number;
  maxWidth?: number;
}

export interface TextBlockMeasurement {
  width: number;
  height: number;
  lines: string[];
  lineHeight: number;
}

export interface SemanticNodeSize {
  width: number;
  height: number;
  sections: LayoutTextSection[];
}

export interface ExcalidrawTextMeasurements {
  containers?: Record<string, TextBlockMeasurement>;
  labels?: Record<string, TextBlockMeasurement>;
  nodes: Record<string, SemanticNodeSize>;
  canvas: Record<string, { label: TextBlockMeasurement; description?: TextBlockMeasurement }>;
}

export type TextWidthMeasurer = (text: string, style: TextMeasureStyle) => number;

export const deterministicTextWidth: TextWidthMeasurer = (text, style) => {
  let units = 0;
  for (const character of Array.from(text)) units += isWideCharacter(character) ? 1 : 0.56;
  const weightFactor = (style.fontWeight || 400) >= 600 ? 1.04 : 1;
  return units * style.fontSize * weightFactor;
};

export function createBrowserTextWidthMeasurer(): TextWidthMeasurer {
  if (typeof document === "undefined") return deterministicTextWidth;
  const context = document.createElement("canvas").getContext("2d");
  if (!context) return deterministicTextWidth;
  return (text, style) => {
    context.font = `${style.fontWeight || 400} ${style.fontSize}px ${style.fontFamily || DEFAULT_FONT}`;
    return context.measureText(text).width;
  };
}

export function measureTextBlock(
  text: string,
  options: TextBlockOptions,
  measureWidth: TextWidthMeasurer = deterministicTextWidth,
): TextBlockMeasurement {
  const style = { fontSize: options.fontSize, fontFamily: options.fontFamily, fontWeight: options.fontWeight };
  const maxWidth = options.maxWidth || Number.POSITIVE_INFINITY;
  const lines = text.split(/\r?\n/).flatMap((line) => wrapLine(line, maxWidth, style, measureWidth));
  const safeLines = lines.length ? lines : [""];
  const lineHeight = options.fontSize * (options.lineHeight || DEFAULT_LINE_HEIGHT);
  return {
    width: Math.min(maxWidth, Math.max(0, ...safeLines.map((line) => measureWidth(line, style)))),
    height: safeLines.length * lineHeight,
    lines: safeLines,
    lineHeight,
  };
}

export function calculateSemanticNodeSize(
  node: SemanticNode,
  measureWidth: TextWidthMeasurer = deterministicTextWidth,
  profile: { lineHeight?: number; includeDescription?: boolean } = {},
): SemanticNodeSize {
  const specialized = specializedNodeSize(node.kind);
  if (specialized) return specialized;
  const title = measureTextBlock(node.label, { fontSize: 16, fontWeight: 600, maxWidth: 320, lineHeight: profile.lineHeight }, measureWidth);
  const memberSections = extractMemberSections(node);
  const sections: LayoutTextSection[] = [{ role: "title", lines: title.lines, height: title.height + 20 }];
  let contentWidth = title.width;

  for (const section of memberSections) {
    const blocks = section.lines.map((line) => measureTextBlock(line, { fontSize: 14, maxWidth: 340, lineHeight: profile.lineHeight }, measureWidth));
    sections.push({
      role: section.role,
      lines: blocks.flatMap((block) => block.lines),
      height: blocks.reduce((sum, block) => sum + block.height, 0) + 16,
      entries: blocks.map((block, index) => ({ text: block.lines.join("\n"), index, height: block.height })),
    });
    contentWidth = Math.max(contentWidth, ...blocks.map((block) => block.width));
  }

  if (profile.includeDescription && node.description) {
    const body = measureTextBlock(node.description, { fontSize: 14, maxWidth: 300, lineHeight: profile.lineHeight }, measureWidth);
    sections.push({ role: "body", lines: body.lines, height: body.height + 16 });
    contentWidth = Math.max(contentWidth, body.width);
  }
  const minWidth = ["class", "entity", "table"].includes(node.kind.toLowerCase()) ? 220 : 160;
  const minHeight = memberSections.length ? 88 : 64;
  return {
    width: Math.ceil(Math.max(minWidth, contentWidth + 36)),
    height: Math.ceil(Math.max(minHeight, sections.reduce((sum, section) => sum + section.height, 0) + 12)),
    sections,
  };
}

function specializedNodeSize(kind: string): SemanticNodeSize | undefined {
  const normalized = kind.toLowerCase();
  if (normalized === "initial" || normalized === "final") return { width: 28, height: 28, sections: [] };
  if (normalized === "fork" || normalized === "join") return { width: 120, height: 12, sections: [] };
  return undefined;
}

function wrapLine(
  line: string,
  maxWidth: number,
  style: TextMeasureStyle,
  measureWidth: TextWidthMeasurer,
): string[] {
  if (!Number.isFinite(maxWidth) || measureWidth(line, style) <= maxWidth) return [line];
  const result: string[] = [];
  let current = "";
  for (const token of tokenizeForWrapping(line)) {
    if (measureWidth(token, style) > maxWidth) {
      for (const character of Array.from(token)) {
        if (current && measureWidth(current + character, style) > maxWidth) {
          result.push(current.trimEnd());
          current = "";
        }
        current += character;
      }
      continue;
    }
    const candidate = current + token;
    if (current && measureWidth(candidate, style) > maxWidth) {
      result.push(current.trimEnd());
      current = token.trimStart();
    } else {
      current = candidate;
    }
  }
  if (current || result.length === 0) result.push(current.trimEnd());
  return result;
}

function tokenizeForWrapping(value: string): string[] {
  return value.match(/[\u3400-\u9fff\uf900-\ufaff]|\s+|[^\s\u3400-\u9fff\uf900-\ufaff]+/gu) || [value];
}

function extractMemberSections(node: SemanticNode): { role: LayoutTextSection["role"]; lines: string[] }[] {
  const data = node.data || {};
  const candidates: [LayoutTextSection["role"], unknown][] = [
    ["attributes", data.attributes],
    ["fields", data.fields || data.columns || data.members],
    ["methods", data.methods || data.operations],
  ];
  return candidates.flatMap(([role, value]) => {
    const lines = normalizeMemberLines(value, role);
    return lines.length ? [{ role, lines }] : [];
  });
}

function normalizeMemberLines(value: unknown, role: LayoutTextSection["role"]): string[] {
  if (!Array.isArray(value)) return [];
  return value.slice(0, 40).map((item) => {
    if (typeof item === "string") return item;
    if (!item || typeof item !== "object") return String(item);
    const record = item as Record<string, unknown>;
    return role === "methods" ? formatMethod(record) : formatField(record);
  });
}

function formatField(record: Record<string, unknown>): string {
  const name = String(record.name || record.label || "member");
  const visibility = visibilityMarker(record.visibility, name);
  const marker = `${record.primaryKey || record.pk ? "PK " : ""}${record.foreignKey || record.fk ? "FK " : ""}`;
  const type = record.type ? `: ${String(record.type)}` : "";
  const nullable = record.nullable === true ? " [nullable]" : "";
  return `${marker}${visibility}${name}${type}${nullable}`;
}

function formatMethod(record: Record<string, unknown>): string {
  const name = String(record.name || record.label || "method");
  const visibility = visibilityMarker(record.visibility, name);
  const parameters = formatParameters(record.parameters || record.params);
  const returnType = record.returnType || record.returns || record.type;
  return `${visibility}${name}(${parameters})${returnType ? `: ${String(returnType)}` : ""}`;
}

function formatParameters(value: unknown): string {
  if (typeof value === "string") return value;
  if (!Array.isArray(value)) return "";
  return value.map((parameter) => {
    if (typeof parameter === "string") return parameter;
    if (!parameter || typeof parameter !== "object") return String(parameter);
    const record = parameter as Record<string, unknown>;
    return `${String(record.name || "param")}${record.type ? `: ${String(record.type)}` : ""}`;
  }).join(", ");
}

function visibilityMarker(value: unknown, name: string): string {
  if (/^[+#~-]\s*/.test(name)) return "";
  const normalized = String(value || "").toLowerCase();
  return ({ public: "+ ", private: "- ", protected: "# ", package: "~ " } as Record<string, string>)[normalized] || "";
}

function isWideCharacter(character: string): boolean {
  const code = character.codePointAt(0) || 0;
  return code >= 0x1100 && (
    code <= 0x115f || code === 0x2329 || code === 0x232a ||
    code >= 0x2e80 && code <= 0xa4cf || code >= 0xac00 && code <= 0xd7a3 ||
    code >= 0xf900 && code <= 0xfaff || code >= 0xfe10 && code <= 0xfe6f ||
    code >= 0xff00 && code <= 0xff60 || code >= 0x1f300
  );
}
