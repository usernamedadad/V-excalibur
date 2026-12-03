"use client";

import { useState, useEffect, useCallback, useRef, useMemo } from "react";
import { renderMermaidDiagram, type PreparedMermaidRender } from "@/lib/renderMermaidDiagram";
import { fitMermaidViewport, zoomMermaidViewport } from "@/lib/mermaidViewport";
import { type MermaidAppearance } from "@/lib/mermaidAppearance";

import type { FlowBuildController, FlowTicket } from "@/lib/flowBuild/controller";
import { mermaidPresentation } from "@/lib/flowBuild/mermaidPresentation";
import { reducedFlowMotion } from "@/lib/flowBuild/useFlowBuild";
import MermaidFlowPlayback from "./MermaidFlowPlayback";



export function MermaidRenderer({ code, zoom, appearance = "studio", prepared, onZoomChange, onFitToScreenRef, flowBuild, buildRequest, en, playbackDisabled }: { code: string; zoom: number; appearance?: MermaidAppearance; prepared?: PreparedMermaidRender; onZoomChange?: (z: number) => void; onFitToScreenRef?: React.MutableRefObject<(() => void) | null>; flowBuild?: FlowBuildController; buildRequest?: { ticket: FlowTicket; code: string }; en: boolean; playbackDisabled: boolean }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [renderError, setRenderError] = useState<string | null>(null);
  const [errorDetail, setErrorDetail] = useState<string>("");
  const [svgHtml, setSvgHtml] = useState<string>("");
  // React rewrites innerHTML when this prop's object identity changes, detaching live effects.
  const svgMarkup = useMemo(() => ({ __html: svgHtml }), [svgHtml]);
  const transformRef = useRef({ panX: 0, panY: 0, zoom: 1 });
  const isDragging = useRef(false);
  const dragStart = useRef({ x: 0, y: 0 });
  const panStart = useRef({ x: 0, y: 0 });
  const rafRef = useRef<number>(0);
  const onZoomChangeRef = useRef(onZoomChange);
  const bindFunctionsRef = useRef<((element: Element) => void) | null>(null);
  const needsInitialFit = useRef(true);
  const renderedCode = useRef("");
  const readyBuild = useRef({ flowBuild, buildRequest });
  const preparedRender = prepared?.code === code && prepared.appearance === appearance ? prepared : undefined;
  readyBuild.current = { flowBuild, buildRequest };
  onZoomChangeRef.current = onZoomChange;

  const applyTransform = () => {
    const el = containerRef.current;
    if (!el) return;
    const inner = el.querySelector(".mermaid-canvas-inner") as HTMLElement;
    if (!inner) return;
    const { panX, panY, zoom: z } = transformRef.current;
    inner.style.transform = `translate(${panX}px, ${panY}px) scale(${z})`;
    inner.style.setProperty("--flow-zoom", String(z));
  };

  const fitToScreen = useCallback(() => {
    const el = containerRef.current;
    if (!el) return false;
    const inner = el.querySelector(".mermaid-canvas-inner") as HTMLElement;
    if (!inner) return false;

    const svgEl = inner.querySelector("svg");
    if (!svgEl) return false;
    const size = svgEl.viewBox.baseVal;
    const bounds = el.getBoundingClientRect();
    const view = fitMermaidViewport(size, bounds);
    if (!view) return false;
    inner.style.width = `${size.width}px`;
    inner.style.height = `${size.height}px`;
    transformRef.current = view;
    needsInitialFit.current = false;
    onZoomChangeRef.current?.(view.zoom);
    cancelAnimationFrame(rafRef.current);
    rafRef.current = requestAnimationFrame(applyTransform);
    return true;
  }, []);

  useEffect(() => {
    if (onFitToScreenRef) {
      onFitToScreenRef.current = fitToScreen;
    }
    return () => { if (onFitToScreenRef?.current === fitToScreen) onFitToScreenRef.current = null; };
  }, [fitToScreen, onFitToScreenRef]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || transformRef.current.zoom === zoom) return;
    const bounds = el.getBoundingClientRect();
    needsInitialFit.current = false;
    transformRef.current = zoomMermaidViewport(transformRef.current, zoom,
      { x: bounds.width / 2, y: bounds.height / 2 });
    cancelAnimationFrame(rafRef.current);
    rafRef.current = requestAnimationFrame(applyTransform);
  }, [zoom]);

  useEffect(() => {
    if (!svgHtml || renderError) return;
    const el = containerRef.current;
    const inner = el?.querySelector(".mermaid-canvas-inner");
    if (!el || !inner) return;
    needsInitialFit.current = true;
    // Mermaid's temporary body container can briefly change scrollbar width.
    // Fit after the committed DOM's layout, never during the transient render.
    const fitAndStart = () => { fitToScreen(); };
    let previous = el.getBoundingClientRect();
    let fitFrame = requestAnimationFrame(fitAndStart);
    try { bindFunctionsRef.current?.(inner); }
    catch (error) { console.warn("[AutoFlow] bindFunctions failed:", error); }
    const observer = new ResizeObserver(() => {
      const next = el.getBoundingClientRect();
      const dx = next.width - previous.width, dy = next.height - previous.height;
      previous = next;
      if (!needsInitialFit.current) {
        transformRef.current = { ...transformRef.current,
          panX: transformRef.current.panX + dx / 2, panY: transformRef.current.panY + dy / 2 };
        cancelAnimationFrame(rafRef.current);
        rafRef.current = requestAnimationFrame(applyTransform);
        return;
      }
      cancelAnimationFrame(fitFrame);
      fitFrame = requestAnimationFrame(fitAndStart);
    });
    observer.observe(el);
    return () => { observer.disconnect(); cancelAnimationFrame(fitFrame); };
  }, [svgHtml, renderError, fitToScreen]);

  // Identical generated code reuses its committed SVG; animation never rerenders it.
  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      const { flowBuild, buildRequest } = readyBuild.current;
      if (!flowBuild || !buildRequest || !flowBuild.current(buildRequest.ticket)
        || flowBuild.getSnapshot().status !== "preparing" || renderedCode.current !== buildRequest.code) return;
      if (renderError) { flowBuild.stop(); return; }
      const svg = containerRef.current?.querySelector("svg");
      if (!svg) return;
      if (needsInitialFit.current) fitToScreen();
      flowBuild.start(buildRequest.ticket, mermaidPresentation(svg, buildRequest.code), reducedFlowMotion());
    });
    return () => cancelAnimationFrame(frame);
  }, [buildRequest, flowBuild, svgHtml, renderError, fitToScreen]);

  // 每次 code 变更时重新渲染（不重复初始化 mermaid）
  useEffect(() => {
    if (!code) return;
    let cancelled = false;

    const renderMermaid = async () => {
      setRenderError(null);
      setErrorDetail("");

      try {


        try {
          const rendered = preparedRender?.result ?? await renderMermaidDiagram(code, appearance);
          if (cancelled || !rendered) return;
          const { svg, bindFunctions } = rendered;

          if (!svg || typeof svg !== "string" || svg.length < 50) {
            throw new Error("渲染结果为空");
          }

          const isActualError = svg.includes('class="error"') && 
                                (svg.includes('error-icon') || svg.includes('error-text') || svg.includes('error-message'));

          if (isActualError) {
            throw new Error("图表语法错误，请检查代码格式");
          }

          renderedCode.current = code;
          setSvgHtml(svg);
          bindFunctionsRef.current = bindFunctions || null;
          setRenderError(null);
          setErrorDetail("");
        } catch (renderErr: any) {
          if (cancelled) return;
          console.error("[AutoFlow] Mermaid render failed:", renderErr);

          const errMsg = String(renderErr?.message || renderErr?.hash?.text || renderErr || "");
          
          if (errMsg.includes("Parse error") ||
              errMsg.includes("Syntax error") ||
              errMsg.includes("Lexical error") ||
              errMsg.includes("图表语法") ||
              errMsg.includes("Error parsing")) {
            setRenderError("Mermaid 代码存在语法问题");
            setErrorDetail(code.substring(0, 500));
            setSvgHtml("");
          } else {
            throw renderErr;
          }
        }
      } catch (err: any) {
        if (cancelled) return;
        console.error("[AutoFlow] Mermaid fatal error:", err);
        const errMsg = String(err?.message || err?.toString() || "渲染失败");
        
        if (errMsg.includes("语法") || errMsg.includes("Syntax") || errMsg.includes("Parse") || errMsg.includes("Lexical") || errMsg.includes("parsing")) {
          setRenderError("Mermaid 代码存在语法问题");
          setErrorDetail(code.substring(0, 500));
        } else {
          setRenderError(`渲染失败: ${errMsg}`);
          setErrorDetail(code.substring(0, 300));
        }
        setSvgHtml("");
      }
    };

    renderMermaid();
    return () => { cancelled = true; };
  }, [code, appearance, fitToScreen, preparedRender]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;


    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const delta = e.deltaY > 0 ? -0.08 : 0.08;
      const rect = el.getBoundingClientRect();
      needsInitialFit.current = false;
      transformRef.current = zoomMermaidViewport(transformRef.current, transformRef.current.zoom + delta,
        { x: e.clientX - rect.left, y: e.clientY - rect.top });
      onZoomChangeRef.current?.(transformRef.current.zoom);
      cancelAnimationFrame(rafRef.current);
      rafRef.current = requestAnimationFrame(applyTransform);
    };

    const onMouseDown = (e: MouseEvent) => {
      if (e.button !== 0) return;

      const target = e.target as Element;
      if (target.closest("a, button, input, textarea, select, .canvas-control-strip")) return;
      isDragging.current = true;
      dragStart.current = { x: e.clientX, y: e.clientY };
      panStart.current = { x: transformRef.current.panX, y: transformRef.current.panY };
      e.preventDefault();
    };

    const onMouseMove = (e: MouseEvent) => {
      if (!isDragging.current) return;
      const dx = e.clientX - dragStart.current.x;
      const dy = e.clientY - dragStart.current.y;
      needsInitialFit.current = false;
      el.style.cursor = "grabbing";
      transformRef.current.panX = panStart.current.x + dx;
      transformRef.current.panY = panStart.current.y + dy;
      cancelAnimationFrame(rafRef.current);
      rafRef.current = requestAnimationFrame(applyTransform);
    };

    const onMouseUp = () => {
      if (!isDragging.current) return;
      isDragging.current = false;
      el.style.cursor = "grab";
    };


    el.addEventListener("wheel", onWheel, { passive: false });
    el.addEventListener("mousedown", onMouseDown);
    window.addEventListener("mousemove", onMouseMove);
    window.addEventListener("mouseup", onMouseUp);

    return () => {
      el.removeEventListener("wheel", onWheel);
      el.removeEventListener("mousedown", onMouseDown);
      window.removeEventListener("mousemove", onMouseMove);
      window.removeEventListener("mouseup", onMouseUp);
      onMouseUp();
      cancelAnimationFrame(rafRef.current);
    };
  }, [svgHtml, renderError]);

  if (!code) return null;

  if (renderError) {
    return (
      <div className="flex h-full items-center justify-center p-8">
        <div className="w-full max-w-lg rounded-lg border border-amber-200 bg-amber-50 p-5 dark:border-amber-500/30 dark:bg-amber-500/10">
          <div className="flex items-start gap-3">
            <span className="grid size-8 shrink-0 place-items-center rounded-md bg-amber-100 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300">!</span>
            <div className="flex-1 min-w-0">
              <p className="mb-2 text-sm font-semibold text-amber-900 dark:text-amber-200">Mermaid 代码存在语法问题</p>
              <p className="break-all rounded-md bg-white/70 p-2 font-mono text-xs text-amber-800 dark:bg-amber-950/20 dark:text-amber-200">{errorDetail || renderError}</p>
              <p className="mt-2 text-xs text-amber-700 dark:text-amber-300">点击右上角的代码按钮查看并修正。</p>
            </div>
          </div>
          </div>
        </div>
      );
  }

  return (
    <div
      ref={containerRef}
      className="mermaid-renderer w-full h-full overflow-hidden relative"
      style={{
        cursor: "grab",
        backgroundSize: "24px 24px",
        backgroundImage: "linear-gradient(to right, rgba(148, 163, 184, 0.12) 1px, transparent 1px), linear-gradient(to bottom, rgba(148, 163, 184, 0.12) 1px, transparent 1px)",
        backgroundPosition: "0 0",
      }}
    >
      <div
        className="mermaid-canvas-inner"
        style={{
          position: "absolute",
          top: 0,
          left: 0,
          transformOrigin: "0 0",
          transform: "translate(0px, 0px) scale(1)",
        }}
        dangerouslySetInnerHTML={svgMarkup}
      />
      <MermaidFlowPlayback host={containerRef} markup={svgHtml} en={en} disabled={playbackDisabled} />
    </div>
  );
}
