"use client";

import { useEffect, useRef, useState } from "react";
import type { ClipboardEvent, DragEvent } from "react";
import { appendAttachmentFiles, clipboardImages } from '@/lib/attachments/inputFiles';
import { useRouter } from "next/navigation";
import { executeAttachmentTask } from "@/lib/attachments/execute";
import { resolveAttachmentTask, type PendingAttachment } from "@/lib/attachments/task";
import { createAttachmentRun, type AttachmentRun } from "@/lib/attachments/run";
import type { DiagramDetailLevel } from "@/lib/diagram/ir/types";
import type { EditorMode, FlowDirection } from "@/lib/shared/types";
import { defaultAttachmentDestination, destinationUnavailable, type AttachmentDestination, type AttachmentTarget } from "@/lib/attachments/destination";
import type { AttachmentContextTarget } from "@/lib/attachments/context";
import type { ImageChatStatus } from '@/lib/attachments/chat';
import { attachmentTaskTimeoutMs } from '@/lib/attachments/taskTimeout';
import type { ImageProgress } from '@/lib/shared/imageWorkflow';
import type { ReasoningEffort } from '@/lib/shared/reasoning';
import { instructionFor, finishInstruction } from '../stores/instructionStore';
import { homeDrafts } from '../homeDraft';
import { homeImageLaunchId } from '../attachments/homeImageLaunch';

export function usePendingAttachments(options: {
  scope: string; mode: EditorMode; direction: FlowDirection; detailLevel: DiagramDetailLevel;
  prompt: string; canvasHasContent: boolean; en: boolean; onTextSend: () => void;
  reasoningEffort?: ReasoningEffort;
  target?: AttachmentTarget;
  contextTarget?: AttachmentContextTarget;
  onContextReady?: (prompt: string, source: 'image' | 'document') => void;
  onImagesSubmitted?: (items: PendingAttachment[], batchId: string, prompt: string, signal: AbortSignal) => Promise<void>;
  onImagesSettled?: (batchId: string, status: ImageChatStatus, error?: string) => Promise<void>;
  homeDiagramCommit?: (code: string, prompt: string, signal: AbortSignal) => Promise<void>;
}) {
  const router = useRouter();
  const [items, setItems] = useState<PendingAttachment[]>([]);
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState<ImageProgress>();
  const [error, setError] = useState("");
  const [isDragOver, setIsDragOver] = useState(false);
  const [needsConfirm, setNeedsConfirm] = useState(false);
  const [destination, setDestination] = useState<AttachmentDestination>("new");
  const active = useRef<AttachmentRun | null>(null);
  const finishing = useRef(false);
  const activeImage = useRef<string | undefined>(undefined);
  const homeLaunchRef = useRef(false);
  const imageBatches = useRef(new Map<string, { items: PendingAttachment[]; prompt: string; homeLaunch: boolean }>());
  const scopeRef = useRef(options.scope);
  scopeRef.current = options.scope;
  const cancel = () => {
    if (finishing.current || options.target?.canCancel && !options.target.canCancel()) return;
    
    if (active.current && !activeImage.current) setError(options.en ? "Processing cancelled. Attachments are retained; reopen the project if submission had begun." : "附件处理已取消，附件已保留；若提交已开始，请重新打开项目核对。");
    if (activeImage.current) void options.onImagesSettled?.(activeImage.current, 'cancelled', options.en ? 'Cancelled. You can retry.' : '已取消，可以重试。');
    active.current?.cancel();
    active.current?.dispose();
    active.current = null;
    activeImage.current = undefined;
    setRunning(false);
    setProgress(undefined);
  };
  useEffect(() => {
    setItems([]); setError("");  setRunning(false); setProgress(undefined); setNeedsConfirm(false); setDestination("new");
    imageBatches.current.clear(); activeImage.current = undefined; finishing.current = false;
    homeLaunchRef.current = false;
    return () => { active.current?.cancel(); active.current?.dispose(); active.current = null; };
  }, [options.scope]);
  const change = (next: PendingAttachment[]) => {
    if (active.current) return;
    cancel(); setError(""); setNeedsConfirm(false); setDestination("new"); setItems(next);
  };
  const drop = (event: DragEvent) => {
    event.preventDefault(); setIsDragOver(false);
    try {
      const files = Array.from(event.dataTransfer.files);
      if (!files.length) return;
      change(appendAttachmentFiles(items, files, options.en, true));
    } catch (failure) { setError(failure instanceof Error ? failure.message : "Invalid attachment"); }
  };
  const paste = (event: ClipboardEvent) => {
    const files = clipboardImages(event.clipboardData);
    if (!files.length) return;
    event.preventDefault();
    event.stopPropagation(); // Keep the canvas's global paste handler out of chat input.
    if (running) return;
    try { change(appendAttachmentFiles(items, files, options.en, true)); }
    catch (failure) { setError(failure instanceof Error ? failure.message : '无法粘贴图片'); }
  };
  const send = async (confirmed = false, selection = items, retryBatch?: string, prompt = options.prompt, homeLaunch = homeLaunchRef.current) => {
    if (active.current) return;
    setError(""); 
    let task;
    try { task = resolveAttachmentTask(selection, prompt, options.mode); }
    catch (failure) { setError((failure as Error).message); return; }
    if (!selection.length) { options.onTextSend(); return; }
    if (homeLaunch) homeLaunchRef.current = true;
    if (options.mode === "excalidraw" && task.kind !== "diagram" && task.kind !== 'document_layout' && !options.target) {
      setError(options.en ? "The current canvas is still loading. Please retry when it is ready." : "当前画布尚未就绪，请加载完成后再发送。");
      return;
    }
    let selected = confirmed ? destination : defaultAttachmentDestination(task, options.target, options.contextTarget);
    if (homeLaunch && options.mode === 'mermaid' && options.homeDiagramCommit) selected = 'new';
    if (task.kind === 'auto_image' && /替换(?:当前)?画布|replace.*canvas/i.test(prompt) && options.target) selected = 'replace';
    const unavailable = destinationUnavailable(task, selected, options.target, options.en, options.contextTarget);
    if (unavailable) { setError(unavailable); return; }
    setNeedsConfirm(false);
    const run = createAttachmentRun(attachmentTaskTimeoutMs(task, options.reasoningEffort));
    const scope = options.scope;
    const instruction = instructionFor(scope, options.mode);
    active.current = run; finishing.current = false; setRunning(true); setProgress(undefined);
    const imageBatch = task.kind === 'auto_image' && options.onImagesSubmitted ? retryBatch || crypto.randomUUID() : undefined;
    if (imageBatch) {
      imageBatches.current.set(imageBatch, { items: selection, prompt, homeLaunch }); activeImage.current = imageBatch;
      setItems(selection.filter(item => !item.file?.type.startsWith('image/')));
    }
    let ticket: Awaited<ReturnType<AttachmentTarget["capture"]>> | undefined;
    let contextTicket: Awaited<ReturnType<AttachmentContextTarget["capture"]>> | undefined;
    try {
      if (imageBatch) await options.onImagesSubmitted?.(selection, imageBatch, prompt, run.signal);
      run.check();
      if (selected === "context") contextTicket = await options.contextTarget!.capture(run.signal);
      else if (selected !== "new") ticket = await options.target!.capture(run.signal, run.cancel);
      run.check();
      const nextUrl = await executeAttachmentTask(task, {
        signal: run.signal, direction: options.direction, detailLevel: options.detailLevel,
        destination: selected, commit: ticket?.commit, contextCommit: contextTicket?.commit,
        reasoningEffort: options.reasoningEffort,
        drawingInstruction: instruction,
        homeDiagramCommit: homeLaunch ? options.homeDiagramCommit : undefined,
        onProgress: value => { if (active.current === run && scopeRef.current === scope && !run.signal.aborted) setProgress(value); },
      });
      run.check();
      if (active.current !== run || scopeRef.current !== scope) return;
      finishing.current = true;
      if (task.kind === 'auto_image' && (selected !== 'context' || Boolean(nextUrl))
        || task.kind === 'diagram' && selected === 'new') finishInstruction(scope, instruction);
      setItems([]);
      if (imageBatch) await options.onImagesSettled?.(imageBatch, 'done');
      if (active.current !== run || scopeRef.current !== scope) return;
      if (homeLaunch) { await homeDrafts.delete(homeImageLaunchId(scope));homeLaunchRef.current = false; }
      if (selected === "context" && !nextUrl && (task.kind === "diagram" || task.kind === 'auto_image')) options.onContextReady?.(task.prompt || '依据图片中的结构完善当前图表', task.kind === 'auto_image' ? 'image' : 'document');
      if (nextUrl) router.push(nextUrl);
      return true;
    } catch (failure) {
      if (active.current !== run || scopeRef.current !== scope) return;
      const message = run.signal.aborted
        ? (options.en ? "Attachment processing was interrupted. Attachments are retained; check the project if submission had begun." : "附件处理已中断，附件已保留；若提交已开始，请重新打开项目核对结果。")
        : failure instanceof Error ? failure.message : "Attachment failed";
      if (imageBatch) await options.onImagesSettled?.(imageBatch, run.signal.aborted ? 'cancelled' : 'error', message);
      else setError(message);
    } finally {
      ticket?.dispose?.();
      run.dispose();
      if (active.current === run) { active.current = null; activeImage.current = undefined; finishing.current = false; setRunning(false); setProgress(undefined); }
    }
  };
  const unavailableFor = (value: AttachmentDestination) => {
    try { return destinationUnavailable(resolveAttachmentTask(items, options.prompt, options.mode), value, options.target, options.en, options.contextTarget); }
    catch { return undefined; }
  };
  let diagramContextTask = false;
  try { diagramContextTask = Boolean(options.contextTarget) && resolveAttachmentTask(items, options.prompt, options.mode).kind === "diagram"; }
  catch { /* A missing image purpose is explained on send. */ }
  return { items, change, send, cancel, running, progress, error, isDragOver, drop, paste, needsConfirm, destination, setDestination, unavailableFor, diagramContextTask,
    restoreHomeItems: (selection:PendingAttachment[]) => { homeLaunchRef.current=true;change(selection); },
    activeImageBatchId: activeImage.current,
    cancelDisabled: finishing.current || Boolean(options.target?.canCancel && !options.target.canCancel()),
    canRetryImage: (batchId: string) => imageBatches.current.has(batchId),
    retryImage: (batchId: string) => { const batch = imageBatches.current.get(batchId); if (batch) void send(false, batch.items, batchId, batch.prompt, batch.homeLaunch); },
    confirm: () => send(true), dismiss: () => setNeedsConfirm(false),
    dragOver: (event: DragEvent) => { event.preventDefault(); setIsDragOver(true); },
    dragLeave: (event: DragEvent) => { event.preventDefault(); setIsDragOver(false); } };
}
