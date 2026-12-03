"use client";

import { useEffect, useRef } from "react";
import { Loader2 } from "lucide-react";

/** Short snapshot/commit lock only; conversion itself remains interactive. */
export default function AttachmentCommitShield({ phase, en, onCancel, onReopen }: {
  phase: "idle" | "snapshot" | "commit" | "uncertain"; en: boolean; onCancel: () => void; onReopen: () => void;
}) {
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => { if (phase !== "idle") button.current?.focus(); }, [phase]);
  if (phase === "idle") return null;
  const uncertain = phase === "uncertain";
  const label = uncertain ? en ? "Submission status could not be confirmed. Reopen this project before editing."
    : "无法确认提交是否已完成，请重新打开项目核对后再编辑。"
    : phase === "snapshot" ? en ? "Saving current canvas…" : "正在保存当前画布…"
    : en ? "Submitting image…" : "正在提交图片…";
  return <div data-attachment-lock role="dialog" aria-modal="true" aria-label={en ? "Canvas submission" : "画布提交"}
    className="fixed inset-0 z-[2147483646] flex items-center justify-center bg-white/85">
    <div className="max-w-sm border-y border-slate-200 px-4 py-5 text-center text-sm leading-6 text-slate-700">
      {!uncertain && <Loader2 className="mx-auto mb-3 size-5 animate-spin text-blue-600" />}
      <p role="status">{label}</p>
      <button ref={button} type="button" onClick={uncertain ? onReopen : onCancel}
        className="mt-3 rounded-sm px-3 py-1 text-xs font-medium text-blue-700 hover:bg-blue-50 focus-visible:outline-2 focus-visible:outline-blue-600">
        {uncertain ? en ? "Reopen project" : "重新打开项目" : en ? "Cancel" : "取消"}
      </button>
    </div>
  </div>;
}
