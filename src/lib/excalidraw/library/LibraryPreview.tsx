"use client";
/* eslint-disable @next/next/no-img-element -- Preview uses a temporary local SVG object URL. */
import { useEffect, useRef, useState } from "react";
import type { ExcalidrawElement } from "@excalidraw/excalidraw/element/types";

export default function LibraryPreview({ elements, name, compact = false }: { elements: readonly ExcalidrawElement[]; name: string; compact?: boolean }) {
  const [url, setUrl] = useState("");
  const root = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(!compact);
  useEffect(() => {
    if(visible || !root.current)return;
    const observer = new IntersectionObserver(([entry]) => { if(entry.isIntersecting){setVisible(true);observer.disconnect();} }, {rootMargin:"100px"});
    observer.observe(root.current);return()=>observer.disconnect();
  }, [visible]);
  useEffect(() => {
    if(!visible)return;
    let cancelled = false, objectUrl = "";
    setUrl("");
    if (elements.length) void import("@excalidraw/excalidraw").then(async ({ exportToSvg }) => {
      if(cancelled)return;
      const svg = await exportToSvg({ elements, files: null, skipInliningFonts:true, appState: { exportBackground: false, exportEmbedScene: false } });
      if (cancelled) return;
      objectUrl = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(svg)], { type: "image/svg+xml" }));
      setUrl(objectUrl);
    }).catch(() => {});
    return () => { cancelled = true; if (objectUrl) URL.revokeObjectURL(objectUrl); };
  }, [elements, visible]);
  return <div ref={root} className={compact ? "library-card-preview" : "library-detail-preview flex h-44 items-center justify-center bg-white p-5"}>
    {url ? <img src={url} alt={name || "素材预览"} className="max-h-full max-w-full object-contain" />
      : <span className="text-xs text-slate-400">{elements.length ? "加载预览…" : "先在画布中选择要保存的图形"}</span>}
  </div>;
}
