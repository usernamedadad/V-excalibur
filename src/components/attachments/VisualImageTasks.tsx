"use client";

import { useState } from "react";
import { ImagePlus, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import HomeAttachments from "@/components/HomeAttachments";
import AttachmentDestinationPicker from "./AttachmentDestinationPicker";
import { usePendingAttachments } from "@/lib/hooks/usePendingAttachments";
import type { AttachmentTarget } from "@/lib/attachments/destination";

/** Visual projects expose image tasks, not unsupported natural-language part editing. */
export default function VisualImageTasks(props: { projectId: string; en: boolean; disabled: boolean; target?: AttachmentTarget }) {
  const [open, setOpen] = useState(false);
  const pending = usePendingAttachments({ scope: `visual-images:${props.projectId}`, mode: "excalidraw",
    direction: "TD", detailLevel: "standard", prompt: "", canvasHasContent: true, en: props.en,
    target: props.target, onTextSend: () => {} });
  const busy = props.disabled || pending.running;
  const title = props.en ? "Image tasks" : "图片任务";
  return <div className="relative">
    <Button variant="ghost" size="sm" disabled={props.disabled} aria-label={title} aria-expanded={open}
      onClick={() => setOpen(value => !value)} className="editor-control flex h-8 items-center gap-1.5 px-2 text-xs">
      {pending.running ? <Loader2 className="size-4 animate-spin" /> : <ImagePlus className="size-4" />}{title}
    </Button>
    <Dialog open={open} onOpenChange={(next) => { if (!pending.running) setOpen(next); }}>
      <DialogContent className="sm:max-w-md" showCloseButton={!pending.running}>
      <DialogHeader><DialogTitle>{title}</DialogTitle>
        <DialogDescription>{props.en ? "Redraw a clear diagram or simple schematic as editable shapes. Requires a vision model." : "根据清晰图表或简单示意图重绘为可编辑图形，需要视觉模型。"}</DialogDescription>
      </DialogHeader>
      <HomeAttachments items={pending.items} onChange={pending.change} disabled={busy} editor imagesOnly fileInputId="visual-image-upload" scope={`visual-images:${props.projectId}`} />
      {pending.error && <p role="alert" className="mb-3 text-xs text-red-700">{pending.error}</p>}
      {pending.needsConfirm && <AttachmentDestinationPicker en={props.en} value={pending.destination} onChange={pending.setDestination}
        unavailableFor={pending.unavailableFor} onConfirm={() => void pending.confirm()} onDismiss={pending.dismiss} />}
      <div className="flex justify-end">
        {pending.running ? <Button variant="outline" size="sm" onClick={pending.cancel}>{props.en ? "Cancel" : "取消"}</Button>
          : <Button size="sm" disabled={busy || !pending.items.length} onClick={() => void pending.send()} className="bg-blue-600 text-white hover:bg-blue-700">{props.en ? "Continue" : "继续图片任务"}</Button>}
      </div>
      </DialogContent>
    </Dialog>
  </div>;
}
