import Dexie, { type Table } from "dexie";
import type { EditorMode, FlowDirection } from "./shared/types";
import type { DiagramDetailLevel } from "./diagram/ir/types";
import type { PendingAttachment } from "./attachments/task";
import type { HomeTemplateInstructionDraft } from "./savedInstructions";

export type HomeAttachment = PendingAttachment & { exampleSample?: true };
export interface HomeDraft {
  id: string;
  prompt: string;
  mode: EditorMode;
  direction: FlowDirection;
  detailLevel?: DiagramDetailLevel;
  attachments: HomeAttachment[];
  templateInstruction?: HomeTemplateInstructionDraft;
  imageLaunchState?: 'queued' | 'started';
}
const database = new Dexie("AutoFlowHomeDrafts") as Dexie & { drafts: Table<HomeDraft, string> };
database.version(1).stores({ drafts: "id" });
export const homeDrafts = database.drafts;

export function validateHomeFile(file: Pick<File, "name" | "type" | "size">, en = true, editor = false) {
  const image = /^image\/(png|jpeg|webp|gif)$/.test(file.type);
  const text = /\.(pdf|docx|md|markdown|txt|json|csv|ya?ml|xml|html?|js|ts|tsx|jsx|py|java|c|h|cpp|cs|go|rs|rb|php|sh|ps1|sql|css|vue)$/i.test(file.name) || file.type.startsWith("text/");
  if (!image && !text) throw new Error(en ? "Supported: PNG, JPEG, WebP, GIF, Markdown and text documents." : "支持 PNG、JPEG、WebP、GIF、Markdown 和文本资料。");
  const limit = 4;
  void editor;
  if (!file.size || file.size > limit * 1024 * 1024) throw new Error(en ? `${image ? "Image" : "Document"} limit: ${limit} MB; file must not be empty.` : `${image ? "图片" : "文档"}不能为空且不能超过 ${limit}MB。`);
}
