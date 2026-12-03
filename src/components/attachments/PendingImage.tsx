"use client";

import { useEffect, useState } from "react";
import { Crop, RotateCcw } from "lucide-react";
import { useLanguage } from "@/components/LanguageProvider";
import { type PendingAttachment } from "@/lib/attachments/task";

import { Button } from "@/components/ui/button";

export default function PendingImage({ item, disabled, compact = false, onCrop, onRestore }: {
  item: PendingAttachment; compact?: boolean; prompt: string; disabled: boolean;
  onCrop: () => void; onRestore?: () => void;
}) {
  const { locale } = useLanguage();
  const en = locale === "en";
  const [preview, setPreview] = useState("");
  useEffect(() => {
    if (!item.file) return;
    const url = URL.createObjectURL(item.file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [item.file]);

  const cropLabel = en ? 'Crop' : '裁剪';
  const restoreLabel = en ? 'Restore original' : '恢复原图';
  return <>
    {/* Object URLs live only in the tray, never in project data. */}
    {/* eslint-disable-next-line @next/next/no-img-element */}
    {preview && <img src={preview} alt={item.name} className={compact ? "attachment-preview" : "size-10 shrink-0 rounded-sm bg-white object-contain"} />}
    {compact ? <>
      <span className="attachment-filename" title={item.name}>{item.name}</span>
      <button type="button" className="attachment-action" disabled={disabled} onClick={onCrop}
        aria-label={cropLabel} title={cropLabel}><Crop size={15} aria-hidden="true"/></button>
      {onRestore && <button type="button" className="attachment-action" disabled={disabled} onClick={onRestore}
        aria-label={restoreLabel} title={restoreLabel}><RotateCcw size={15} aria-hidden="true"/></button>}
    </> : <span className="flex min-w-0 flex-col gap-1">
      <span className="max-w-36 truncate">{item.name}</span>
      <span className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px]">
        <Button variant="ghost" size="xs" disabled={disabled} onClick={onCrop}><Crop className="size-3" />{en ? "Crop" : "裁剪"}</Button>
        {onRestore && <Button variant="ghost" size="xs" disabled={disabled} onClick={onRestore}>{en ? "Restore original" : "恢复原图"}</Button>}
      </span>
    </span>}
  </>;
}
