import { calculateSemanticNodeSize } from "../layout/textMetrics";

export interface MemberLine { index: number; text: string }
type RecordValue = Record<string, unknown>;
const sections = ["attributes", "fields", "methods"];
const visibility: Record<string, string> = { "+": "public", "-": "private", "#": "protected", "~": "package" };

export function memberDataKey(data: RecordValue, section: string): string {
  if (section === "fields") return ["fields", "columns", "members"].find((key) => Array.isArray(data[key])) || section;
  if (section === "methods") return ["methods", "operations"].find((key) => Array.isArray(data[key])) || section;
  return section;
}

/** A semantic-entry text element represents exactly one structured member. */
export function removeMemberEntries(data: RecordValue, section: string, indices: number[]): RecordValue {
  if (!sections.includes(section) || !indices.length) return data;
  const key = memberDataKey(data, section);
  const members = data[key];
  if (!Array.isArray(members)) return data;
  const removed = new Set(indices.map((index) => index % 100));
  return { ...data, [key]: members.filter((_, index) => !removed.has(index)) };
}

/** Reconcile display rows, never replace structured members with their presentation. */
export function syncMemberLines(
  data: RecordValue,
  section: string,
  lines: MemberLine[],
  previous?: MemberLine[],
  perMember = false,
): RecordValue {
  if (!sections.includes(section) || !lines.length) return data;
  const key = memberDataKey(data, section);
  const members = data[key];
  const sorted = [...lines].sort((a, b) => a.index - b.index);
  if (!Array.isArray(members)) return { ...data, [key]: sorted.map((line) => line.text) };
  if (previous && sameLines(sorted, previous)) return data;

  if (perMember) {
    const baseline = new Map((previous || []).map((line) => [line.index, line.text]));
    const updated = [...members];
    for (const line of sorted) {
      const index = line.index % 100;
      if (index >= members.length) continue;
      const before = baseline.get(line.index) ?? memberDisplayLines(members[index], section).join("\n");
      if (line.text === before) continue;
      updated[index] = updateMember(members[index], normalize(line.text), normalize(before), section);
    }
    return { ...data, [key]: updated };
  }

  // Existing renderers index *display rows* (including wrapped continuations).
  // Keep hidden members (>40), missing rows and ambiguous edits intact.
  const spans = members.slice(0, 40).map((member) => memberDisplayLines(member, section));
  const expectedCount = spans.reduce((total, span) => total + span.length, 0);
  if (previous && previous.length !== expectedCount) return data;
  const baseline = previous?.length ? [...previous].sort((a, b) => a.index - b.index) : undefined;
  const base = baseline?.[0].index ?? sorted[0].index;
  const current = new Map(sorted.map((line) => [line.index, line.text]));
  let cursor = 0;
  const updated = [...members];
  spans.forEach((span, index) => {
    const rows = span.map((_, offset) => current.get(baseline?.[cursor + offset]?.index ?? base + cursor + offset));
    cursor += span.length;
    if (rows.some((row) => row === undefined)) return;
    const text = rows.join(" ");
    const original = span.join(" ");
    if (normalize(text) === normalize(original)) return;
    updated[index] = updateMember(members[index], text, original, section);
  });
  return { ...data, [key]: updated };
}

export function memberDisplayLines(member: unknown, section: string): string[] {
  const size = calculateSemanticNodeSize({ id: "member", kind: "class", label: "", data: { [section]: [member] } });
  return size.sections.find((item) => item.role === section)?.lines || [];
}

function sameLines(current: MemberLine[], previous: MemberLine[]): boolean {
  const sorted = [...previous].sort((a, b) => a.index - b.index);
  return current.length === sorted.length && current.every((line, index) =>
    line.index === sorted[index].index && line.text === sorted[index].text);
}

function normalize(text: string): string { return text.trim().replace(/\s+/g, " "); }
function record(value: unknown): value is RecordValue {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

function updateMember(member: unknown, text: string, before: string, section: string): unknown {
  if (typeof member === "string") return text;
  if (!record(member)) return member;
  const parsed = parseMember(text, section);
  const original = parseMember(before, section);
  if (!parsed || !original) return member;
  const result = { ...member };
  for (const [key, value] of Object.entries(parsed)) {
    if (value === original[key]) continue;
    applyChange(result, member, key, value);
  }
  return result;
}

function applyChange(result: RecordValue, member: RecordValue, key: string, value: unknown) {
  const aliases: Record<string, string[]> = {
    name: ["name", "label"], parameters: ["parameters", "params"],
    returnType: ["returnType", "returns", "type"], primaryKey: ["primaryKey", "pk"], foreignKey: ["foreignKey", "fk"],
  };
  const targets = (aliases[key] || [key]).filter((alias) => Object.hasOwn(member, alias));
  if (!targets.length) targets.push(key);
  for (const target of targets) {
    if (key === "parameters") result[target] = updateParameters(member[target], String(value));
    else if (value === undefined) delete result[target];
    else result[target] = value;
  }
}

function parseMember(text: string, section: string): RecordValue | undefined {
  let body = normalize(text);
  const markers = body.match(/^(?:(?:PK|FK)\s+)+/i)?.[0] || "";
  body = body.slice(markers.length);
  const sign = body.match(/^[+#~-]\s*/)?.[0] || "";
  body = body.slice(sign.length);
  const common = { visibility: sign ? visibility[sign.trim()] : undefined };
  if (section === "methods") {
    const match = body.match(/^([^\s():]+)\((.*)\)\s*(?::\s*(.+))?$/);
    if (!match || !balanced(match[2]) || (match[3] && !balanced(match[3]))) return;
    return { ...common, name: match[1], parameters: match[2].trim(), returnType: match[3]?.trim() };
  }
  const nullable = /\s*\[nullable\]$/i.test(body);
  body = body.replace(/\s*\[nullable\]$/i, "");
  const match = body.match(/^([^\s:()[\],]+)(?:\s*:\s*(.+))?$/);
  if (!match || (match[2] && !balanced(match[2]))) return;
  return {
    ...common, name: match[1], type: match[2]?.trim(),
    primaryKey: /\bPK\b/i.test(markers), foreignKey: /\bFK\b/i.test(markers), nullable,
  };
}

function balanced(text: string): boolean {
  const stack: string[] = [];
  const close: Record<string, string> = { ")": "(", "]": "[", "}": "{", ">": "<" };
  for (const character of text) {
    if ("([{<".includes(character)) stack.push(character);
    else if (close[character] && stack.pop() !== close[character]) return false;
  }
  return stack.length === 0;
}

function updateParameters(value: unknown, text: string): unknown {
  if (!Array.isArray(value)) return text;
  const parts = splitParameters(text);
  return parts.map((part, index) => {
    const old = value[index];
    if (!record(old)) return part;
    const parsed = part.match(/^([^\s:]+)(?:\s*:\s*(.+))?$/);
    if (!parsed) return old;
    const result: RecordValue = { ...old, name: parsed[1] };
    if (parsed[2]) result.type = parsed[2].trim();
    else delete result.type;
    return result;
  });
}

function splitParameters(text: string): string[] {
  if (!text.trim()) return [];
  const result: string[] = [];
  let depth = 0;
  let start = 0;
  [...text].forEach((character, index) => {
    if ("([{<".includes(character)) depth += 1;
    if (")]} >".replace(" ", "").includes(character)) depth -= 1;
    if (character !== "," || depth !== 0) return;
    result.push(text.slice(start, index).trim());
    start = index + 1;
  });
  result.push(text.slice(start).trim());
  return result;
}
