"use client";

import { useLayoutEffect, useRef, useState, type PointerEvent } from "react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { cropImage, cropPixels, fullCrop, normalizeCrop, type CropRegion } from "@/lib/attachments/crop";
import { validateHomeFile } from "@/lib/homeDraft";

export default function ImageCropDialog(props: {
  file: File; en: boolean; editor: boolean; onCancel: () => void; onConfirm: (file: File) => void;
}) {
  const [preview, setPreview] = useState("");
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [region, setRegion] = useState<CropRegion>(fullCrop);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const lifetime = useRef<AbortController | null>(null);
  const anchor = useRef<{ x: number; y: number } | null>(null);
  useLayoutEffect(() => {
    const controller = new AbortController();
    const url = URL.createObjectURL(props.file);
    lifetime.current = controller; setPreview(url);
    return () => { controller.abort(); URL.revokeObjectURL(url); };
  }, [props.file]);
  const point = (event: PointerEvent<HTMLDivElement>) => {
    const bounds = event.currentTarget.getBoundingClientRect();
    return { x: Math.max(0, Math.min(1, (event.clientX - bounds.left) / bounds.width)),
      y: Math.max(0, Math.min(1, (event.clientY - bounds.top) / bounds.height)) };
  };
  const confirm = async () => {
    if (busy || !lifetime.current) return;
    const controller = lifetime.current;
    setBusy(true); setError("");
    try {
      const file = await cropImage(props.file, region, controller.signal);
      if (controller.signal.aborted) return;
      validateHomeFile(file, props.en, props.editor);
      props.onConfirm(file);
    } catch (failure) {
      if (!controller.signal.aborted) setError(failure instanceof Error ? failure.message : "Crop failed");
    } finally { if (!controller.signal.aborted) setBusy(false); }
  };
  const cancel = () => { lifetime.current?.abort(); props.onCancel(); };
  const pixels = size.width ? cropPixels(region, size.width, size.height) : undefined;
  const labels: Record<keyof CropRegion, [string, string]> = { x: ["左", "Left"], y: ["上", "Top"], width: ["宽", "Width"], height: ["高", "Height"] };
  return <Dialog open onOpenChange={open => { if (!open) cancel(); }}>
    <DialogContent className="max-h-[90vh] overflow-y-auto rounded-md sm:max-w-xl" showCloseButton={false}>
      <DialogTitle>{props.en ? "Crop image" : "裁剪图片"}</DialogTitle>
      <DialogDescription>{props.en ? "Drag a region or enter percentages. Confirming only updates the pending attachment." : "拖选区域或输入百分比。确认只更新待发送附件，不会提交画布。"}</DialogDescription>
      <div className="mx-auto max-w-[440px]" style={{ width: size.width ? `min(100%, ${45 * size.width / size.height}vh)` : "100%" }}>
        <div className="relative touch-none select-none bg-slate-100" onPointerDown={event => {
          if (busy || !size.width) return;
          event.currentTarget.setPointerCapture(event.pointerId); anchor.current = point(event);
        }} onPointerMove={event => {
          if (!anchor.current || busy) return;
          const end = point(event); const start = anchor.current;
          setRegion(normalizeCrop({ x: Math.min(start.x, end.x), y: Math.min(start.y, end.y), width: Math.abs(end.x - start.x), height: Math.abs(end.y - start.y) }));
        }} onPointerUp={() => { anchor.current = null; }} onPointerCancel={() => { anchor.current = null; }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {preview && <img src={preview} alt={props.en ? "Crop source" : "裁剪原图"} draggable={false} className="block w-full"
            onLoad={event => setSize({ width: event.currentTarget.naturalWidth, height: event.currentTarget.naturalHeight })}
            onError={() => setError(props.en ? "Image could not be read." : "图片无法读取。")} />}
          <div className="pointer-events-none absolute border-2 border-blue-600 bg-blue-500/10" style={{ left: `${region.x * 100}%`, top: `${region.y * 100}%`, width: `${region.width * 100}%`, height: `${region.height * 100}%` }} />
        </div>
      </div>
      <div className="grid grid-cols-4 gap-3">
        {(Object.keys(labels) as Array<keyof CropRegion>).map(field => <label key={field} className="text-xs text-slate-600">{labels[field][props.en ? 1 : 0]} %
          <input type="number" min={0} max={100} step={0.1} disabled={busy} value={Number((region[field] * 100).toFixed(2))}
            onChange={event => { const value = event.currentTarget.valueAsNumber; if (Number.isFinite(value)) setRegion(normalizeCrop({ ...region, [field]: value / 100 })); }}
            className="mt-1 w-full rounded-sm border border-slate-200 px-2 py-1.5" />
        </label>)}
      </div>
      {pixels && <p className="text-xs text-slate-500">{pixels.width} × {pixels.height} px · PNG</p>}
      {error && <p role="alert" className="text-xs text-red-700">{error}</p>}
      <div className="flex items-center justify-between border-t border-slate-200 pt-3">
        <button type="button" disabled={busy} onClick={() => setRegion(fullCrop)} className="text-xs text-slate-600">{props.en ? "Reset region" : "重置区域"}</button>
        <div className="flex gap-3">
          <button type="button" onClick={cancel} className="px-2 py-1.5 text-sm text-slate-600">{props.en ? "Cancel" : "取消"}</button>
          <button type="button" disabled={busy || !size.width} onClick={() => void confirm()} className="rounded-md bg-blue-600 px-3 py-1.5 text-sm text-white hover:bg-blue-700 disabled:opacity-40">{busy ? props.en ? "Cropping…" : "裁剪中…" : props.en ? "Use crop" : "使用裁剪图片"}</button>
        </div>
      </div>
    </DialogContent>
  </Dialog>;
}
