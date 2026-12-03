"use client";

import type { AttachmentDestination } from "@/lib/attachments/destination";
import { Button } from "@/components/ui/button";

const choices: [AttachmentDestination, string, string][] = [
  ["new", "新建项目", "New project"], ["replace", "替换当前画布", "Replace canvas"], ["insert", "插入当前画布", "Insert into canvas"],
];

export default function AttachmentDestinationPicker(props: {
  en: boolean; value: AttachmentDestination; onChange: (value: AttachmentDestination) => void;
  unavailableFor: (value: AttachmentDestination) => string | undefined;
  onConfirm: () => void; onDismiss: () => void;
  diagramContextTask?: boolean;
}) {
  const unavailable = props.unavailableFor(props.value);
  const availableChoices: typeof choices = props.diagramContextTask
    ? [["new", "新建项目", "New project"], ["context", "用于当前对话", "Use in this conversation"]] : choices;
  return <div role="dialog" aria-label={props.en ? "Attachment destination" : "附件执行位置"}
    className="mx-4 mb-2 border-y border-slate-200 py-3 text-xs text-slate-600">
    <fieldset className="flex flex-wrap gap-x-3 gap-y-2">
      <legend className="mb-2 text-[11px] text-slate-500">{props.en ? "Send to" : "执行位置"}</legend>
      {availableChoices.map(([value, zh, en]) => {
        const reason = props.unavailableFor(value);
        return <Button key={value} variant="outline" size="sm" title={reason} disabled={Boolean(reason)}
          aria-pressed={props.value === value} onClick={() => props.onChange(value)}
          className={props.value === value ? "border-blue-200 bg-blue-50 text-blue-700" : "text-slate-600"}>
          {props.en ? en : zh}
        </Button>;
      })}
    </fieldset>
    <p className="mt-2 leading-5">{unavailable || (props.value === "context"
      ? props.en ? "Reads and saves references to this project. Review your prompt, then generate or edit the canvas." : "读取并保存为当前项目资料，确认输入后再生成或修改画布。"
      : props.value === "replace"
      ? props.en ? "Replaces the canvas after conversion succeeds. A prior version is retained." : "转换成功后替换画布，保留替换前的历史版本。"
      : props.value === "insert" ? props.en ? "Adds the original image beside existing content. It remains a raster image." : "原图放在已有内容旁边，仍为位图，不会变成矢量。"
      : props.en ? "Your current canvas will remain unchanged." : "当前画布保持不变。")}</p>
    <div className="mt-2 flex justify-end gap-3">
      <Button variant="ghost" size="sm" onClick={props.onDismiss}>{props.en ? "Cancel" : "取消"}</Button>
      <Button size="sm" disabled={Boolean(unavailable)} onClick={props.onConfirm} className="bg-blue-600 text-white hover:bg-blue-700">
        {props.en ? "Continue" : "继续"}
      </Button>
    </div>
  </div>;
}
