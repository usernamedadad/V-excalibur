"use client";
import { useCallback, useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { toast } from 'sonner';
import { protectedStyleIds, reconcileStyleDecorations } from '@/lib/excalidraw/style/apply';
import { applySceneAppearance } from '@/lib/excalidraw/style/appearance';
import { parseRectCorners, sceneCorners, type RectCorners } from '@/lib/excalidraw/style/corners';
import { sceneStyle, styleMetadata, type StyleElement } from '@/lib/excalidraw/style/metadata';
import { isStyleableLibraryTemplatePart } from '@/lib/excalidraw/style/protection';
import { parseSceneStyle, profiles, type SceneStyle } from '@/lib/excalidraw/style/profiles';
import type { ProjectRecord } from '@/lib/projectApi';
import type { ExcalidrawApi } from '../types';

interface Options {
  api: ExcalidrawApi; project: ProjectRecord | null; ready: boolean; disabled: boolean;
  lockRef: React.MutableRefObject<boolean>;
  canvasHost: React.RefObject<HTMLDivElement | null>;
  flush: (signal: AbortSignal, updates?: Partial<ProjectRecord>) => Promise<ProjectRecord>;
}
export function useExcalidrawSceneStyle(options: Options) {
  const [value, setValue] = useState<SceneStyle>('original'), [busy, setBusy] = useState(false);
  const [corners, setCornersValue] = useState<RectCorners>('original');
  const cornersRef = useRef<RectCorners>('original');
  const valueRef = useRef<SceneStyle>('original'), paperRef = useRef('#ffffff');
  const knownIds = useRef(new Set<string>()), initialized = useRef('');
  const setStyle = useCallback((style: SceneStyle) => { valueRef.current = style; setValue(style); }, []);
  const setCorners = useCallback((next: RectCorners) => { cornersRef.current = next; setCornersValue(next); }, []);
  const adoptGeneratedAppearance = useCallback((style: SceneStyle, nextCorners: RectCorners, paper: string) => {
    setStyle(style);
    setCorners(nextCorners);
    paperRef.current = paper;
  }, [setStyle, setCorners]);
  useEffect(() => {
    if (!options.ready || !options.api || !options.project || initialized.current === options.project.id) return;
    initialized.current = options.project.id;
    const elements = options.api.getSceneElements();
    setStyle(sceneStyle(elements) !== 'original' ? sceneStyle(elements) : parseSceneStyle(options.project.excalidrawStyle));
    setCorners(sceneCorners(elements) !== 'original' ? sceneCorners(elements) : parseRectCorners(options.project.excalidrawCorners));
    paperRef.current = options.project.excalidrawOriginalBackground || elements.map(styleMetadata).find((data: ReturnType<typeof styleMetadata>) => data?.paper)?.paper
      || options.api.getAppState().viewBackgroundColor || '#ffffff';
    knownIds.current = new Set(elements.map((e: StyleElement) => e.id));
  }, [options.ready, options.api, options.project, setStyle, setCorners]);

  const choose = useCallback(async (next: SceneStyle, nextCorners: RectCorners = cornersRef.current) => {
    const { api, project, ready, disabled, lockRef, flush } = options;
    if (!api || !project || !ready || disabled || busy || lockRef.current
      || next === valueRef.current && nextCorners === cornersRef.current) return;
    const styleChanged = next !== valueRef.current;
    const currentPaper = api.getAppState().viewBackgroundColor || '#ffffff';
    if (valueRef.current === 'original' || currentPaper !== profiles[valueRef.current].paper) paperRef.current = currentPaper;
    lockRef.current = true; setBusy(true); setStyle(next); setCorners(nextCorners);
    try {
      if (next === 'pop') {
        const headings = api.getSceneElements().filter((e: StyleElement) => e.type === 'text' && e.fontSize >= 28
          && /^[\x20-\x7e\n]+$/.test(e.text || '')).map((e: StyleElement) => e.text).join('\n');
        if (headings) await document.fonts.load('400 32px "Lilita One"', headings);
      }
      const elements = applySceneAppearance(api.getSceneElementsIncludingDeleted(), next, nextCorners, paperRef.current);
      knownIds.current = new Set(elements.map(e => e.id));
      flushSync(() => api.updateScene({ elements, appState: {
        ...(styleChanged ? { viewBackgroundColor: next === 'original' ? paperRef.current : profiles[next].paper,
          currentItemStrokeColor: profiles[next].ink, currentItemRoughness: profiles[next].roughness,
          currentItemStrokeWidth: profiles[next].width } : {}),
        ...(nextCorners === 'original' ? {} : { currentItemRoundness: nextCorners === 'rounded' ? 'round' : 'sharp' }),
      }, captureUpdate: 'IMMEDIATELY' }));
      await flush(new AbortController().signal, { excalidrawStyle: next, excalidrawCorners: nextCorners, excalidrawOriginalBackground: paperRef.current });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : '风格保存失败，请导出画布备份后重试');
    } finally {
      lockRef.current = false; setBusy(false);
      const canvas = options.canvasHost.current?.querySelector<HTMLElement>('.excalidraw[tabindex]');
      requestAnimationFrame(() => { if (canvas?.isConnected) canvas.focus(); });
    }
  }, [options, busy, setStyle, setCorners]);
  const chooseCorners = useCallback((next: RectCorners) => choose(valueRef.current, next), [choose]);

  const reconcile = useCallback((elements: StyleElement[], appState: Record<string, any>): { elements: StyleElement[]; background?: string } => {
    if (!options.ready || options.disabled || busy || options.lockRef.current) return { elements };
    if (appState.draggingElement || appState.editingTextElement || appState.resizingElement || appState.newElement) return { elements };
    let next = elements;
    const hasNew = elements.some(e => !e.isDeleted && !knownIds.current.has(e.id));
    if (hasNew && (valueRef.current !== 'original' || cornersRef.current !== 'original')) {
      next = applySceneAppearance(elements, valueRef.current, cornersRef.current, paperRef.current);
    }
    next = reconcileStyleDecorations(next);
    const protectedIds = protectedStyleIds(next);
    const eligible = next.some(e => !e.isDeleted && (!protectedIds.has(e.id) || isStyleableLibraryTemplatePart(e)));
    const inferred = eligible ? sceneStyle(next) : valueRef.current;
    const changedStyle = inferred !== valueRef.current;
    if (changedStyle) setStyle(inferred);
    if (next.some(e => !e.isDeleted && e.type === 'rectangle' && !protectedIds.has(e.id))) setCorners(sceneCorners(next));
    knownIds.current = new Set(next.map(e => e.id));
    const changedElements = next.some((e, i) => e !== elements[i]) || next.length !== elements.length;
    return { elements: changedElements ? next : elements, background: changedStyle
      ? inferred === 'original' ? paperRef.current : profiles[inferred].paper : undefined };
  }, [options.ready, options.disabled, options.lockRef, busy, setStyle, setCorners]);
  return { value, valueRef, busy, choose, reconcile, corners, cornersRef, chooseCorners, adoptGeneratedAppearance };
}
