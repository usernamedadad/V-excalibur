import { z } from "zod";
import { recordSchema, skeletonSchema, type NativeRecord } from "./protocol";
import { partialJsonString } from "./notePreview";
import { normalizeSkeleton } from "./normalizeSkeleton";
import { expandFreshSkeleton, expandSkeleton } from './expandSkeleton';
import { invalidConnection } from './connectionFormat';

function stripTrailingCommas(text: string): string {
  let out = '', inString = false, escaped = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inString) {
      out += ch;
      if (escaped) escaped = false;
      else if (ch === '\\') escaped = true;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') { inString = true; out += ch; continue; }
    if (ch === ',') {
      let j = i + 1;
      while (j < text.length && /\s/.test(text[j])) j++;
      if (text[j] === '}' || text[j] === ']') continue;
    }
    out += ch;
  }
  return out;
}

const sceneSchema = z.object({
  note: z.string().min(1).max(1200), title: z.string().min(1).max(120),
  action: z.enum(["create", "replace", "edit"]).optional(),
  removeIds: z.array(z.string().min(1).max(120)).max(2000).optional(),
  elements: z.array(z.preprocess(normalizeSkeleton, skeletonSchema)).max(1500).optional(),
}).strict();
type Phase = "start" | "key" | "colon" | "value" | "afterValue" | "element" | "afterElement" | "done";

// Scan each character once. Only complete JSON values become preview records;
// the full root object is still validated at EOF before a finish is emitted.
export class NativeSceneDecoder {
  private buffer = "";
  private cursor = 0;
  private phase: Phase = "start";
  private key = "";
  private keys = new Set<string>();
  private ids = new Set<string>();
  private tokenStart = -1;
  private stack: string[] = [];
  private inString = false;
  private escaped = false;
  private afterComma = false;
  private ended = false;
  private noteText = "";
  private noteSent = 0;
  private parsedTitle='';
  private fenced=false;
  private fenceClosed=false;
  private jsonStart=0;
  private jsonEnd=-1;
  private actionDeclared=false;
  private beforeAction:NativeRecord[]=[];
  get title(){return this.parsedTitle;}
  private pendingDraftRemovals = new Set<string>();
  private skippingUnknownKey = false;
  private acceptedRecords: NativeRecord[] = [];
  readonly skippedElementErrors: string[] = [];
  constructor(private requireAction = false,private replaceableDraftIds:ReadonlySet<string>=new Set(),
    private readonly freshDrawing = false, private readonly tolerant = false,
    private readonly defaultAction?: "create" | "replace" | "edit") {}

  private expand = (value: unknown) => this.freshDrawing
    ? expandFreshSkeleton(value, this.tolerant)
    : expandSkeleton(value, this.tolerant);

  /** After a failed feed, retain complete validated records from that chunk.
   * The invalid element itself never enters the recoverable draft. */
  drainAcceptedRecords(): NativeRecord[] {
    const records = this.acceptedRecords;
    this.acceptedRecords = [];
    return records;
  }

  drainNoteDelta(): string {
    const partial = this.noteText || (this.key === "note" && this.phase === "value" && this.tokenStart >= 0
      ? partialJsonString(this.buffer.slice(this.tokenStart + 1, this.cursor)).slice(0, 1200) : "");
    const delta = partial.slice(this.noteSent);
    this.noteSent += delta.length;
    return delta;
  }

  feed(text: string, final = false): NativeRecord[] {
    if (this.ended) throw new Error("场景结束后仍有输出");
    this.buffer += text;
    if (this.buffer.length > 2_000_000) throw new Error("模型场景过大");
    const records: NativeRecord[] = this.acceptedRecords = [];
    while (this.cursor < this.buffer.length) {
      if (this.tokenStart >= 0) {
        const value = this.scanValue();
        if (value === undefined) break;
        this.acceptValue(value, records);
        continue;
      }
      const char = this.buffer[this.cursor];
      if (/\s/.test(char)) { this.cursor++; continue; }
      if(this.phase==='start'&&char==='`'&&!this.fenced){
        const rest=this.buffer.slice(this.cursor),header=/^```(?:json)?[ \t]*\r?\n/i.exec(rest);
        if(!header){if(!final&&rest.length<40&&!rest.includes('\n'))break;throw new Error('场景代码块格式无效');}
        this.fenced=true;this.cursor+=header[0].length;continue;
      }
      if(this.phase==='done'&&this.fenced&&!this.fenceClosed){
        const rest=this.buffer.slice(this.cursor);
        if(rest.startsWith('```')){this.cursor+=3;this.fenceClosed=true;continue;}
        if(!final&&'```'.startsWith(rest))break;
        if (this.tolerant) { this.cursor = this.buffer.length; break; }
        throw new Error('场景代码块结尾无效');
      }
      if (this.phase === 'done' && this.tolerant) {
        // Ignore harmless trailing prose/newlines after a complete JSON root object.
        this.cursor = this.buffer.length;
        break;
      }
      if(this.phase==='start')this.jsonStart=this.cursor;
      this.consume(char);
      if((this.phase as Phase)==='done'&&this.jsonEnd<0)this.jsonEnd=this.cursor;
    }
    if (final) {
      if (this.phase !== "done" || this.tokenStart >= 0) throw new Error("模型场景 JSON 不完整，未提交预览");
      if(this.fenced&&!this.fenceClosed&&!this.tolerant)throw new Error('场景代码块未完整结束');
      let value: unknown;
      try {
        const slice = this.buffer.slice(this.jsonStart, this.jsonEnd);
        value = JSON.parse(this.tolerant ? stripTrailingCommas(slice) : slice);
      } catch { throw new Error("模型场景 JSON 无效"); }
      if (value && typeof value === 'object' && !Array.isArray(value)) {
        const obj: Record<string, unknown> = {};
        for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
          if (this.tolerant && !["action", "note", "title", "removeIds", "elements"].includes(k)) continue;
          obj[k] = v;
        }
        if (this.tolerant) {
          if (obj.action === undefined && this.defaultAction) obj.action = this.defaultAction;
          if (obj.note === undefined || obj.note === null) obj.note = '已生成图表';
          if (obj.title === undefined || obj.title === null) obj.title = '未命名图稿';
          if (obj.removeIds === null) obj.removeIds = [];
        }
        if (typeof obj.note === 'string') {
          const trimmed = obj.note.trim();
          obj.note = trimmed ? trimmed.slice(0, 1200) : (this.tolerant ? '已生成图表' : obj.note);
        }
        if (typeof obj.title === 'string') {
          const trimmed = obj.title.trim();
          obj.title = trimmed ? trimmed.slice(0, 120) : (this.tolerant ? '未命名图稿' : obj.title);
        }
        if (Array.isArray(obj.removeIds) && this.tolerant) {
          obj.removeIds = [...new Set(obj.removeIds.filter((id): id is string => typeof id === 'string' && id.length > 0 && id.length <= 120))];
        }
        if (Array.isArray(obj.elements)) {
          if (this.tolerant) {
            const validElements: unknown[] = [];
            const seen = new Set<string>();
            for (const rawElement of obj.elements) {
              try {
                const expanded = this.expand(rawElement);
                const parsed = z.array(skeletonSchema).safeParse(expanded);
                if (!parsed.success) continue;
                const unique = parsed.data.filter(item => {
                  if (seen.has(item.id)) return false;
                  seen.add(item.id);
                  return true;
                });
                validElements.push(...unique);
              } catch { /* Already recorded during streaming scan */ }
            }
            obj.elements = validElements;
          } else {
            obj.elements = obj.elements.flatMap(this.expand);
          }
        }
        value = obj;
      }
      const result = sceneSchema.safeParse(value);
      if (!result.success) throw new Error(`模型场景格式无效：${result.error.issues[0]?.message}`);
      if (this.requireAction && !result.data.action) throw new Error("模型未声明生成或修改操作，原图已保留");
      if (this.tolerant && this.requireAction && !this.actionDeclared && result.data.action) {
        records.push({ type: "action", action: result.data.action });
        this.actionDeclared = true;
        records.push(...this.beforeAction);
        this.beforeAction = [];
      }
      // In JSON mode some providers omit the empty elements array. Accept
      // that omission only for an explicit nonempty removal-only edit;
      // create/replace and an empty/no-op edit keep the full contract.
      if (result.data.elements === undefined && (result.data.action !== 'edit' || !result.data.removeIds?.length || this.freshDrawing))
        throw new Error("Only a removal-only edit may omit elements");
      if (!this.tolerant && result.data.removeIds?.some(id => this.ids.has(id)&&!this.replaceableDraftIds.has(id))) throw new Error("同一元素不能同时更新和删除");
      const removed=[...this.pendingDraftRemovals].filter(id=>!this.ids.has(id));
      if(removed.length)records.push({type:'remove',ids:removed});
      records.push({ type: "finish", title: result.data.title });
      this.ended = true;
    }
    this.acceptedRecords = [];
    return records;
  }

  private consume(char: string) {
    if (this.phase === "start") { this.expect(char, "{"); this.phase = "key"; }
    else if (this.phase === "colon") { this.expect(char, ":"); this.phase = "value"; }
    else if (this.phase === "key") {
      if (char === "}" && (!this.afterComma || this.tolerant)) { this.cursor++; this.phase = "done"; return; }
      this.beginToken(char, '"');
    } else if (this.phase === "value") {
      if (this.skippingUnknownKey) {
        this.beginAnyToken(char);
      } else if (this.key === "elements") {
        this.expect(char, "["); this.phase = "element"; this.afterComma = false;
      } else if (this.tolerant && char === "n" && ["removeIds", "note", "title"].includes(this.key)) {
        this.beginAnyToken(char);
      } else this.beginToken(char, this.key === "removeIds" ? "[" : '"');
    } else if (this.phase === "element") {
      if (char === "]" && (!this.afterComma || this.tolerant)) { this.cursor++; this.phase = "afterValue"; return; }
      this.beginToken(char, "{");
    } else if (this.phase === "afterElement") {
      if (char === "]") { this.cursor++; this.phase = "afterValue"; }
      else { this.expect(char, ","); this.phase = "element"; this.afterComma = true; }
    } else if (this.phase === "afterValue") {
      if (char === "}") { this.cursor++; this.phase = "done"; }
      else { this.expect(char, ","); this.phase = "key"; this.afterComma = true; }
    } else throw new Error("完整场景后包含额外输出");
  }

  private expect(actual: string, expected: string) {
    if (actual !== expected) throw new Error("模型场景 JSON 结构无效");
    this.cursor++;
  }
  private beginToken(char: string, expected: string) {
    if (char !== expected) throw new Error("模型场景 JSON 值类型无效");
    this.tokenStart = this.cursor;
    this.stack = [];
    this.inString = false;
    this.escaped = false;
  }
  private beginAnyToken(char: string) {
    if (!['"', '{', '[', 't', 'f', 'n', '-'].includes(char) && !/[0-9]/.test(char)) {
      throw new Error("模型场景 JSON 值类型无效");
    }
    this.tokenStart = this.cursor;
    this.stack = [];
    this.inString = false;
    this.escaped = false;
  }
  private scanValue(): unknown | undefined {
    const first = this.buffer[this.tokenStart];
    if (first !== '"' && first !== '{' && first !== '[') {
      while (this.cursor < this.buffer.length) {
        const ch = this.buffer[this.cursor];
        if (ch === ',' || ch === '}' || ch === ']' || /\s/.test(ch)) {
          const token = this.buffer.slice(this.tokenStart, this.cursor);
          this.tokenStart = -1;
          try { return JSON.parse(token); } catch { throw new Error("模型场景 JSON 值无效"); }
        }
        this.cursor++;
      }
      return undefined;
    }
    while (this.cursor < this.buffer.length) {
      const char = this.buffer[this.cursor++];
      if (this.inString) {
        if (this.escaped) this.escaped = false;
        else if (char === "\\") this.escaped = true;
        else if (char === '"') this.inString = false;
      } else if (char === '"') this.inString = true;
      else if (char === "{" || char === "[") this.stack.push(char === "{" ? "}" : "]");
      else if (char === "}" || char === "]") {
        if (this.stack.pop() !== char) throw new Error("模型场景 JSON 括号不匹配");
      }
      if (this.stack.length > 20) throw new Error("模型场景嵌套过深");
      if (this.inString || this.stack.length) continue;
      const token = this.buffer.slice(this.tokenStart, this.cursor);
      this.tokenStart = -1;
      try { return JSON.parse(this.tolerant ? stripTrailingCommas(token) : token); } catch { throw new Error("模型场景 JSON 值无效"); }
    }
  }
  private publish(record:NativeRecord,records:NativeRecord[]) {
    if(this.requireAction&&!this.actionDeclared)this.beforeAction.push(record);
    else records.push(record);
  }

  private acceptValue(value: unknown, records: NativeRecord[]) {
    if (this.phase === "key") {
      this.key = String(value);
      const allowed = ["action", "note", "title", "removeIds", "elements"].includes(this.key);
      if (!allowed || this.keys.has(this.key)) {
        if (this.tolerant && !allowed) {
          this.skippingUnknownKey = true;
          this.phase = "colon";
          this.afterComma = false;
          return;
        }
        throw new Error("模型场景包含未知或重复字段");
      }
      this.skippingUnknownKey = false;
      this.keys.add(this.key);
      this.phase = "colon";
      this.afterComma = false;
    } else if (this.skippingUnknownKey) {
      this.skippingUnknownKey = false;
      this.phase = "afterValue";
    } else if (this.phase === "element") {
      const id=value && typeof value==='object' && 'id' in value ? String(value.id).slice(0,80) : '?';
      let expanded: unknown[];
      try { expanded=this.expand(value); }
      catch (error) {
        const message = `模型元素格式无效（${id}）：${error instanceof Error ? error.message : '图元展开失败'}`;
        if (this.tolerant) {
          this.skippedElementErrors.push(message);
          this.phase = "afterElement";
          this.afterComma = false;
          return;
        }
        throw new Error(message);
      }
      const parsed = z.array(skeletonSchema).safeParse(expanded);
      if (!parsed.success) {
        const connectionProblem=invalidConnection(value);
        const firstIssue=parsed.error.issues[0];
        const declarative=value && typeof value==='object' && 'connection' in value;
        const issue=firstIssue?.code==='invalid_union'
          ? firstIssue.errors[declarative ? 1 : 0]?.[0] ?? firstIssue : firstIssue;
        const message = connectionProblem
          ? `模型元素格式无效（${id}）：${connectionProblem}`
          : `模型元素格式无效（${id} · ${issue?.path.join('.')}）：${issue?.message}`;
        if (this.tolerant) {
          this.skippedElementErrors.push(message);
          this.phase = "afterElement";
          this.afterComma = false;
          return;
        }
        throw new Error(message);
      }
      const elements: z.infer<typeof skeletonSchema>[] = [];
      for(const element of parsed.data){
        if (this.ids.has(element.id)) {
          if (this.tolerant) {
            this.skippedElementErrors.push(`重复元素 ID（${element.id}）`);
            continue;
          }
          throw new Error("模型场景包含重复元素 ID");
        }
        this.ids.add(element.id);
        elements.push(element);
      }
      if (this.ids.size > 1500) throw new Error("模型场景元素过多");
      if (elements.length) this.publish({ type: "upsert", elements },records);
      this.phase = "afterElement";
      this.afterComma = false;
    } else {
      if (this.key === "action") {
        if (!this.requireAction&&(this.ids.size || this.keys.has("removeIds"))) throw new Error("模型必须先声明操作再修改场景");
        records.push(recordSchema.parse({ type: "action", action: value }));
        this.actionDeclared=true;records.push(...this.beforeAction);this.beforeAction=[];
      }
      if (this.key === "note") {
        const rawNote = value === null && this.tolerant ? '已生成图表'
          : typeof value === 'string'
            ? (value.trim() ? value.trim().slice(0, 1200) : (this.tolerant ? '已生成图表' : value))
            : value;
        const record = recordSchema.parse({ type: "note", text: rawNote });
        this.noteText = String(rawNote);
        records.push(record);
      }
      if (this.key === "removeIds") {
        const rawIds = this.tolerant && value === null ? []
          : this.tolerant && Array.isArray(value)
            ? [...new Set(value.filter((id): id is string => typeof id === 'string' && id.length > 0 && id.length <= 120))]
            : value;
        const ids = sceneSchema.shape.removeIds.parse(rawIds)!;
        if (new Set(ids).size !== ids.length) throw new Error("模型场景包含重复删除 ID");
        const immediate=ids.filter(id=>!this.replaceableDraftIds.has(id));
        ids.filter(id=>this.replaceableDraftIds.has(id)).forEach(id=>this.pendingDraftRemovals.add(id));
        for (let index = 0; index < immediate.length; index += 200) this.publish({ type: "remove", ids: immediate.slice(index, index + 200) },records);
      }
      if (this.key === "title") {
        const rawTitle = value === null && this.tolerant ? '未命名图稿'
          : typeof value === 'string'
            ? (value.trim() ? value.trim().slice(0, 120) : (this.tolerant ? '未命名图稿' : value))
            : value;
        this.parsedTitle=sceneSchema.shape.title.parse(rawTitle);
      }
      this.phase = "afterValue";
    }
  }
}
