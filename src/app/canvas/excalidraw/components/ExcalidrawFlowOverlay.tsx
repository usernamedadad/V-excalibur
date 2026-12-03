"use client";

import { useLayoutEffect, useRef,useState } from "react";
import { hashElementsVersion } from "@excalidraw/excalidraw";
import type { ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types";
import { renderFlowScene } from "../flowSceneSvg";
import {renderMotionScene} from '../motionSceneSvg';
import {nativeMotionTargets} from '@/lib/svgMotion/native';
import {toast} from 'sonner';

export default function ExcalidrawFlowOverlay({ api, onStop, onError,playing=true,replayVersion=0 }: {
  api: ExcalidrawImperativeAPI | null;
  onStop: () => void;
  onError: () => void;
  playing?:boolean;replayVersion?:number;
}) {
  const layer = useRef<HTMLDivElement>(null);
  const currentSvg=useRef<SVGSVGElement|undefined>(undefined),loading=useRef(false);
  const playback=useRef({playing,replayVersion});playback.current={playing,replayVersion};
  const [revision,setRevision]=useState(0);
  const replayed=useRef(replayVersion);

  useLayoutEffect(() => {
    const host = layer.current;
    if (!host || !api) return;
    loading.current=true;
    const elements = api.getSceneElements();
    const version = hashElementsVersion(elements);
    const state = api.getAppState();
    const files = api.getFiles();
    const fileContents = new Map(Object.entries(files).map(([id, file]) => [id, file.dataURL]));
    let active = true;
    let scene: Awaited<ReturnType<typeof renderFlowScene>> | undefined;

    const syncViewport = () => {
      if (!scene) return;
      const { scrollX, scrollY, zoom, offsetLeft, offsetTop } = api.getAppState();
      const rect = host.getBoundingClientRect();
      const originX = offsetLeft - rect.left + scrollX * zoom.value;
      const originY = offsetTop - rect.top + scrollY * zoom.value;
      const x = originX + scene.left * zoom.value, y = originY + scene.top * zoom.value;
      scene.svg.style.transform = `translate(${x}px,${y}px) scale(${zoom.value})`;
      scene.svg.style.setProperty("--flow-zoom", String(zoom.value));
      if (state.gridModeEnabled) {
        const step = state.gridSize * zoom.value;
        host.style.backgroundSize = `${step}px ${step}px`;
        host.style.backgroundPosition = `${originX}px ${originY}px`;
      }
    };
    const invalidate = () => {
      active = false;
      currentSvg.current=undefined;loading.current=false;
      delete host.dataset.ready;
      host.replaceChildren();
      host.style.removeProperty("background-color");
      onStop();
    };
    const offChange = api.onChange((next, app, nextFiles) => {
      if (!active) return;
      // Edits return to the live canvas immediately. Panning and zooming only move the SVG.
      const entries = Object.entries(nextFiles);
      const filesChanged = entries.length !== fileContents.size || entries.some(([id, file]) => fileContents.get(id) !== file.dataURL);
      if (hashElementsVersion(next.filter(element => !element.isDeleted)) !== version || app.theme !== state.theme ||
        app.viewBackgroundColor !== state.viewBackgroundColor || app.gridModeEnabled !== state.gridModeEnabled ||
        app.gridSize !== state.gridSize || app.frameRendering !== state.frameRendering || filesChanged) {
        invalidate();
        return;
      }
      syncViewport();
    });
    const offScroll = api.onScrollChange(syncViewport);
    const resize = new ResizeObserver(syncViewport);
    resize.observe(host);
    const render=nativeMotionTargets(elements as never).length?renderMotionScene:renderFlowScene;
    void render(elements, state, files).then(result => {
      if (!active) return;
      scene = result;
      const warnings='warnings' in result&&Array.isArray(result.warnings)?result.warnings:[];
      if(warnings.length)toast.message(warnings.join('；'));
      currentSvg.current=result.svg;loading.current=false;
      result.svg.style.transformOrigin = "0 0";
      result.svg.style.maxWidth = "none";
      host.style.backgroundColor = state.viewBackgroundColor;
      if (state.gridModeEnabled) host.dataset.grid = "";
      const filter = result.svg.getAttribute("filter");
      if (filter) {
        host.style.filter = filter;
        result.svg.removeAttribute("filter");
      }
      syncViewport();
      host.replaceChildren(result.svg);
      result.svg.setCurrentTime(0);
      if(!playback.current.playing)result.svg.pauseAnimations();
      host.dataset.ready = "";
    }).catch(() => {
      if (!active) return;
      invalidate();
      onError();
    });
    return () => {
      active = false;
      currentSvg.current=undefined;loading.current=false;
      delete host.dataset.ready;
      delete host.dataset.grid;
      offChange();
      offScroll();
      resize.disconnect();
      host.replaceChildren();
      host.style.removeProperty("background-color");
      host.style.removeProperty("filter");
    };
  }, [api, onStop, onError,revision]);

  useLayoutEffect(()=>{
    const svg=currentSvg.current;
    if(!svg){if(playing&&!loading.current)setRevision(value=>value+1);return;}
    if(replayVersion!==replayed.current){svg.setCurrentTime(0);replayed.current=replayVersion;}
    if(playing)svg.unpauseAnimations();else svg.pauseAnimations();
  },[playing,replayVersion]);

  return <div ref={layer} aria-hidden="true" data-flow-scene
    className="pointer-events-none absolute inset-0 z-[1] overflow-hidden"/>;
}
