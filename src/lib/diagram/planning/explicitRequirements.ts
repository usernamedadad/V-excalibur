import type { DiagramDiagnostic, DiagramDocument, DiagramKind } from "../ir/types";

export interface ExplicitRequirement {
  text: string;
  scope: "entity" | "action" | "any";
  sourceQuote: string;
  description?: string;
}

export interface ExplicitRequirementBudget {
  maxItems?: number;
  maxItemChars?: number;
}

// Only unambiguous positive lists are extracted. This is not a general language parser.
const NON_MANDATORY = /不要|不需要|不包括|不包含|无需|可选|例如|比如|示例|任选|或者|\b(?:not|exclude|optional|example|such as|either|or)\b/i;
const ENTITY_LIST = /节点|模块|实体|参与者|角色|对象|组件|\b(?:nodes|modules|entities|participants|actors|objects|components|classes)\b/i;
const ACTION_LIST = /步骤|流程|操作|阶段|环节|\b(?:steps|process|operations|stages|workflow)\b/i;
const PRESENTATION = /布局|配色|字号|字体|圆角|横向|纵向|从左到右|从上到下|\b(?:layout|font|color|colour|rounded|horizontal|vertical|theme)\b/i;

export function extractExplicitRequirements(
  prompt: string, kind: DiagramKind, budget: ExplicitRequirementBudget = {},
): ExplicitRequirement[] {
  const maxItems = budget.maxItems ?? 32;
  const maxChars = budget.maxItemChars ?? 96;
  const requirements: ExplicitRequirement[] = [];
  const text = prompt.replace(/```[\s\S]*?```/g, "");
  const lines = text.split(/\r?\n/);
  let heading = "";
  let bullets: string[] = [];
  const collect = (header: string, items: string[], quote: string) => {
    if (NON_MANDATORY.test(header) || PRESENTATION.test(header) || items.length < 2
      || items.some((item) => NON_MANDATORY.test(item))) return;
    const scope = classifyScope(header, kind);
    for (const raw of items) {
      const item = raw.trim().replace(/^[\s“”"'`*]+|[\s。.;；“”"'`*]+$/g, "");
      if (!item || PRESENTATION.test(item) || /[()[\]{}<>]/.test(item)
        || item.length > maxChars || requirements.length >= maxItems) continue;
      const described = scope !== "action" ? item.match(/^([^:：]+)[:：](.+)$/) : null;
      const label = described?.[1].trim() ?? item;
      const description = described?.[2].trim();
      if (!requirements.some((entry) => entry.text === label && entry.scope === scope && entry.description === description)) {
        requirements.push({ text: label, scope, sourceQuote: quote, ...(description ? { description } : {}) });
      }
    }
  };
  const flush = () => { collect(heading, bullets, `${heading}\n${bullets.join("\n")}`); bullets = []; };
  for (const line of lines) {
    if (line.trim().startsWith(">")) { flush(); heading = ""; continue; }
    const bullet = line.match(/^\s*(?:[-*]\s+|\d+[.)、]\s*)(.+)$/);
    if (bullet) { bullets.push(bullet[1]); continue; }
    flush();
    heading = line.trim() || heading;
    for (const sentence of line.split(/[。！？!?;；]|\.(?:\s+|$)/)) {
      const match = sentence.match(/^([^:：]+)[:：]([^:：]+)$/);
      if (!match || !/[、,，]/.test(match[2]) || /[()[\]{}<>]/.test(match[2])) continue;
      collect(match[1], splitList(match[2]), sentence.trim());
    }
  }
  flush();
  return requirements;
}

export function evaluateExplicitRequirements(
  requirements: ExplicitRequirement[], document: DiagramDocument,
): DiagramDiagnostic[] {
  const { nodes, containers, edges } = document.semantic;
  const entities = [...nodes, ...containers].map((element) => element.label);
  const actions = document.kind === "sequence" ? edges.map((edge) => edge.label || "")
    : [...nodes.map((node) => node.label), ...edges.map((edge) => edge.label || "")];
  return requirements.filter((requirement) => {
    const labels = requirement.scope === "entity" ? entities : requirement.scope === "action" ? actions
      : [...entities, ...edges.map((edge) => edge.label || "")];
    const visible = requirement.description
      ? [...nodes, ...containers].some(element => hasVisiblePhrase(element.label, requirement.text)
        && (hasVisiblePhrase(element.label, `${requirement.text}：${requirement.description}`)
          || hasVisiblePhrase(String(("description" in element ? element.description : undefined) ?? element.data?.description ?? ""),
            requirement.description!)))
      : labels.some((label) => hasVisiblePhrase(label, requirement.text));
    const returnPayload = requirement.text.match(/^(?:返回\s*|return\s+(?:the\s+)?)(.+)$/i)?.[1];
    const typedReturn = requirement.scope !== "entity" && returnPayload && edges.some((edge) =>
      edge.kind === "return" && edge.directed && hasVisiblePhrase(edge.label || "", returnPayload));
    return !visible && !typedReturn;
  }).map((requirement) => ({
    code: "semantic-explicit-requirement-unverified",
    severity: "warning",
    message: `用户明确列举的“${requirement.text}”尚无可核对的可见表达。请检查是否遗漏或仅换了说法；保留原意并在合适的${requirement.description ? "对象标题及对应说明" : requirement.scope === "entity" ? "对象标签" : "节点或消息标签"}中表达，不以 assumptions${requirement.description ? "" : "、description"} 或隐含执行代替，也不要重复堆砌节点。`,
  }));
}

function classifyScope(header: string, kind: DiagramKind): ExplicitRequirement["scope"] {
  // The nearest list marker matters: a sentence can name participants before listing actions.
  const parts = header.split(/[，,]/);
  const tail = parts.at(-1) || header;
  if (ACTION_LIST.test(tail)) return "action";
  if (ENTITY_LIST.test(tail)) return "entity";
  return kind === "sequence" ? "action" : "any";
}

function splitList(text: string): string[] {
  return text.split(/[、,，]/).flatMap((part) => part.trim().replace(/^(?:and\s+|以及|和)/i, "")
    .split(/\s+(?:and|then)\s+|以及|和/));
}

function hasVisiblePhrase(label: string, phrase: string): boolean {
  if (/^[a-z\d\s-]+$/i.test(phrase)) {
    const words = (value: string) => value.toLowerCase().replace(/[^a-z\d]+/g, " ").trim();
    return ` ${words(label)} `.includes(` ${words(phrase)} `);
  }
  const normalize = (value: string) => value.toLowerCase().replace(/[\s\p{P}\p{S}]+/gu, "");
  return normalize(label).includes(normalize(phrase));
}
