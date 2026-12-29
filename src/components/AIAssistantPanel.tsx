"use client";
import LibraryActivity from './LibraryActivity';

import type { KeyboardEvent, ReactNode } from "react";
import { useContext, useEffect, useLayoutEffect, useRef, useState } from "react";
import { AlertTriangle, ArrowUp, CheckCircle2, Code2, FileText, Image as ImageIcon, Loader2, Redo2, Square, Undo2, X } from "lucide-react";
import AssistantWelcome from './AssistantWelcome';
import AssistantMarkdown from './AssistantMarkdown';
import Image from "next/image";
import { useChatStore } from "@/lib/stores/chatStore";
import type { ChatMessage, ContextSource } from "@/lib/shared/types";
import { useLanguage } from "@/components/LanguageProvider";
import CodeResponseDialog from "@/components/CodeResponseDialog";
import PromptReuseButton from "@/components/PromptReuseButton";
import type { DiagramDetailLevel } from "@/lib/diagram/ir/types";
import type { EditorMode, FlowDirection } from "@/lib/shared/types";
import type { ReasoningEffort } from "@/lib/shared/reasoning";
import HomeAttachments from "@/components/HomeAttachments";
import { usePendingAttachments } from "@/lib/hooks/usePendingAttachments";
import { useHomeImageLaunch } from '@/lib/hooks/useHomeImageLaunch';
import type { AttachmentTarget } from "@/lib/attachments/destination";
import AttachmentDestinationPicker from "@/components/attachments/AttachmentDestinationPicker";
import { useAttachmentContextTarget } from "@/lib/hooks/useAttachmentContextTarget";
import MermaidMessageSource from "@/components/MermaidMessageSource";
import { useImageAttachmentChat } from '@/lib/hooks/useImageAttachmentChat';
import ChatImageAttachment from './attachments/ChatImageAttachment';
import ImageProcessingStatus from './attachments/ImageProcessingStatus';
import DrawingStream from './DrawingStream';
import { FlowBuildContext } from './flowBuild/FlowBuildContext';
import FlowBuildStatus from './flowBuild/FlowBuildStatus';
import InstructionPicker, { InstructionChip } from './instructions/InstructionPicker';
import ComposerModelPicker from './ComposerModelPicker';
import "./AssistantConversation.css";
import { AssistantBusyContext } from './editor/AssistantBusyContext';

export interface AIAssistantPanelProps {
  showImagesInChat?: boolean;
  onSendMessage: () => void;
  onKeyDown: (event: KeyboardEvent) => void;
  projectId: string;
  mode: EditorMode;
  direction: FlowDirection;
  canvasHasContent: boolean;
  attachmentTarget?: AttachmentTarget;
  homeDiagramCommit?: (code: string, prompt: string, signal: AbortSignal) => Promise<void>;
  fileInputId: string;
  fontFamily?: string;
  messages?: ChatMessage[];
  savedPrompt?: string;
  inputValue?: string;
  isChatLoading?: boolean;
  onInputChange?: (value: string) => void;
  onContextMessage?: (content: string) => void;
  onMessagesChange?: (update: (messages: ChatMessage[]) => ChatMessage[]) => void;
  onCancel?: () => void;
  cancelDisabled?: boolean;
  detailLevel?: DiagramDetailLevel;
  onDetailLevelChange?: (value: DiagramDetailLevel) => void;
  generationStatus?: ReactNode;
  disabled?: boolean;
  reasoning?: { text: string; streaming: boolean };
  reasoningEffort?: ReasoningEffort;
  selectionCount?: number;
  onNativeEditAction?: (messageId: string) => void;
  onNativeProposalAction?: (messageId:string,decision:'confirm'|'cancel') => void;
  nativeEditDraftSession?:string|null;
  nativeEditDraftId?: string;
  nativeEditBusy?: boolean;
  nativeEditError?: { id: string; text: string };
}

export default function AIAssistantPanel(props: AIAssistantPanelProps) {
  const { t, locale } = useLanguage();
  const flowBuild = useContext(FlowBuildContext);
  const storeMessages = useChatStore((state) => state.messages);
  const storeInputValue = useChatStore((state) => state.inputValue);
  const storeIsChatLoading = useChatStore((state) => state.isChatLoading);
  const uploadedImages = useChatStore((state) => state.uploadedImages);
  const contextSources = useChatStore((state) => state.contextSources);
  const setInputValue = useChatStore((state) => state.setInputValue);
  const addMessage = useChatStore((state) => state.addMessage);
  const removeContextSource = useChatStore((state) => state.removeContextSource);

  const messages = props.messages ?? storeMessages;
  const inputValue = props.inputValue ?? storeInputValue;
  const isChatLoading = props.isChatLoading ?? storeIsChatLoading;
  // Session-only reasoning belongs to the latest user turn, before its output.
  const lastUserIndex = messages.reduce((last, message, index) => message.role === 'user' ? index : last, -1);
  const reasoningIndex = messages.findIndex((message, index) => index > lastUserIndex && message.role === 'assistant');
  const reasoningBlock = props.reasoning?.text ? <div className="mb-3" data-model-reasoning>
    <MermaidMessageSource code={props.reasoning.text} en={locale === "en"} reasoning streaming={props.reasoning.streaming}/>
  </div> : null;
  const handleInputChange = props.onInputChange ?? setInputValue;
  const latestInput = useRef(inputValue); latestInput.current = inputValue;
  const imageChat = useImageAttachmentChat(props.projectId, update => {
    if (props.onMessagesChange) props.onMessagesChange(update);
    else useChatStore.setState(state => ({ messages: update(state.messages) }));
  }, prompt => { if (prompt && latestInput.current === prompt) handleInputChange(''); });
  const fontFamily = props.fontFamily ?? "inherit";
  const [codeDialog, setCodeDialog] = useState<(Pick<ChatMessage, "code" | "codeLanguage" | "durationMs"> & { live?: boolean }) | null>(null);
  const liveCode = codeDialog?.live ? messages.findLast(message => message.role === 'assistant' && message.code)?.code : undefined;
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    const textarea = textareaRef.current;
    if (!textarea) return;
    textarea.style.height = "auto";
    textarea.style.height = `${Math.min(160, Math.max(54, textarea.scrollHeight))}px`;
  }, [inputValue]);
  const [focusRequest, setFocusRequest] = useState(0);
  const [queueing,setQueueing]=useState(false);
  useEffect(()=>{
    const queued=()=>setQueueing(true),clear=()=>setQueueing(false);
    window.addEventListener('autoflow:experience-queue',queued);window.addEventListener('autoflow:experience-refresh',clear);
    return ()=>{window.removeEventListener('autoflow:experience-queue',queued);window.removeEventListener('autoflow:experience-refresh',clear);};
  },[]);
  const scrollRef = useRef<HTMLDivElement>(null);
  const followOutput = useRef(true);
  useEffect(() => {
    if (!followOutput.current) return;
    const frame = requestAnimationFrame(() => {
      const container = scrollRef.current;
      if (container) container.scrollTop = container.scrollHeight;
    });
    return () => cancelAnimationFrame(frame);
  }, [messages, isChatLoading, props.generationStatus, props.reasoning?.text]);
  const contextTarget = useAttachmentContextTarget(props.projectId);
  useLayoutEffect(() => {
    if (!focusRequest) return;
    const textarea = textareaRef.current;
    textarea?.focus();
    textarea?.setSelectionRange(textarea.value.length, textarea.value.length);
  }, [focusRequest]);
  const pending = usePendingAttachments({ scope: props.projectId, mode: props.mode, direction: props.direction,
    detailLevel: props.detailLevel || "standard", prompt: inputValue, canvasHasContent: props.canvasHasContent,
    reasoningEffort: props.reasoningEffort,
    en: locale === "en", onTextSend: props.onSendMessage, target: props.attachmentTarget, contextTarget,
    onImagesSubmitted: imageChat.submitted, onImagesSettled: imageChat.settled,
    homeDiagramCommit: props.homeDiagramCommit,
    onContextReady: (prompt, source) => {
      if (source !== 'image' && !inputValue.trim()) handleInputChange(prompt);
      const content = locale === "en" ? "References saved to this project." : "资料已保存到当前项目。";
      if (props.onContextMessage) props.onContextMessage(content);
      else addMessage({ role: "assistant", content });
      setFocusRequest(value => value + 1);
    } });
  useHomeImageLaunch({projectId:props.projectId,
    ready:!props.disabled && Boolean(contextTarget) && (props.mode==='mermaid' ? Boolean(props.homeDiagramCommit) : Boolean(props.attachmentTarget)),
    restore:pending.restoreHomeItems,restorePrompt:handleInputChange,
    send:(items,prompt)=>pending.send(false,items,undefined,prompt,true)});
  const isUploadLoading = pending.running;
  const isDragOver = pending.isDragOver;
  const composerBusy = isChatLoading || pending.running || !contextTarget || Boolean(props.disabled) || Boolean(props.nativeEditBusy);
  const reportBusy = useContext(AssistantBusyContext);
  useEffect(() => {
    reportBusy?.(composerBusy);
    return () => reportBusy?.(false);
  }, [composerBusy, reportBusy]);
  const reusePrompt = (prompt: string) => {
    if (composerBusy) return;
    handleInputChange(prompt);
    // Focus only after React commits the controlled value, including same-text reuse.
    setFocusRequest(request => request + 1);
  };

  return (
    <aside aria-label={t("editor.assistant")} onDrop={event => { if (!isChatLoading && !pending.running) pending.drop(event); else event.preventDefault(); }} onDragOver={pending.dragOver} onDragLeave={pending.dragLeave} className="editor-assistant flex flex-1 min-h-0 w-full flex-col">
      {flowBuild && <div className="editor-assistant-progress"><FlowBuildStatus controller={flowBuild} en={locale === 'en'} inAssistant/></div>}
      {pending.running && <div className="shrink-0 border-b border-slate-100 px-4 py-2 dark:border-slate-800"><ImageProcessingStatus value={pending.progress} en={locale === 'en'}/></div>}
      <div className="flex min-h-0 flex-1 flex-col">
        <div ref={scrollRef} onScroll={event => { const node = event.currentTarget; followOutput.current = node.scrollHeight - node.scrollTop - node.clientHeight < 100; }} className={`editor-messages relative min-h-0 flex-1 overflow-y-auto px-4 py-4 transition ${isDragOver ? "bg-blue-50/60" : ""}`}>
          {isDragOver && <div className="pointer-events-none absolute inset-x-4 top-3 z-10 border-y border-dashed border-blue-400 bg-white/95 px-3 py-2 text-center text-xs font-medium text-blue-700 dark:bg-slate-900/95 dark:text-blue-300">{t("editor.drop")}</div>}
          <div className="assistant-transcript">
            {queueing && isChatLoading && <p role="status" className="text-xs text-slate-500">{locale==='en'?'Waiting for an available trial slot…':'体验请求排队中，可随时取消…'}</p>}
            {!messages.length && <AssistantWelcome english={locale === 'en'} hasContent={props.canvasHasContent}/>}
            {messages.map((message, index) => <div key={message.id || index} className={`assistant-message-row flex min-w-0 ${message.role === "user" ? "flex-row-reverse" : ""}`}>
              <div className={`ai-message ${message.role === "user" ? "ai-message-user" : "ai-message-assistant"}`}>
                {index === reasoningIndex && reasoningBlock}
                {message.content && (message.role === "assistant" && !message.pending
                  ? <AssistantMarkdown text={message.content} />
                  : <p className={`assistant-reply-copy whitespace-pre-wrap ${message.pending ? "ai-streaming-text" : ""}`}>{message.pending && !message.progress && <Loader2 className="mr-1.5 inline-block size-3.5 animate-spin align-[-2px]" />}{message.content}</p>)}
                {message.libraryActivity&&<LibraryActivity value={message.libraryActivity} pending={message.pending} en={locale==='en'}/>}
                {message.attachment && <ChatImageAttachment message={message} en={locale === 'en'}
                  active={pending.activeImageBatchId === message.attachment.batchId} disabled={composerBusy}
                  canRetry={pending.canRetryImage(message.attachment.batchId)} onRetry={() => pending.retryImage(message.attachment!.batchId)}/>}
                {message.progress && <div className="assistant-run-status" role="status"><Loader2 className="size-3 shrink-0 animate-spin" />{message.progress}</div>}
                {message.pending && message.codeLanguage === 'Excalidraw stream' && message.code && <DrawingStream code={message.code} en={locale === 'en'} onInspect={() => setCodeDialog({ code: message.code, codeLanguage: 'Excalidraw stream', live: true })}/>}
                {message.role === "user" && !message.pending && !message.attachment && <div className="mt-1.5 flex justify-end"><PromptReuseButton prompt={message.content} draft={inputValue} disabled={composerBusy} onReuse={reusePrompt} /></div>}
                {props.showImagesInChat && message.imageUrl && !message.attachment && <a href={message.imageUrl} target="_blank" rel="noopener noreferrer" className="mt-2 block overflow-hidden rounded-md border border-slate-200 dark:border-white/10"><Image src={message.imageUrl} alt="Diagram preview" width={280} height={180} unoptimized className="block h-auto w-full" /></a>}
                {message.role === "assistant" && !message.pending && (
                  <>
                    {message.code && message.codeLanguage === "Mermaid" && <MermaidMessageSource code={message.code} en={locale === "en"}/>}
                    {((message.id && message.nativeEdit?.draftId && message.nativeEdit.draftId === props.nativeEditDraftId && props.onNativeEditAction) || (message.id && message.nativeEditProposal?.draftId === props.nativeEditDraftId && props.onNativeProposalAction) || message.code || message.durationMs !== undefined) && <div className="assistant-response-footer">
                      {message.id && message.nativeEdit?.draftId && message.nativeEdit.draftId === props.nativeEditDraftId && props.onNativeEditAction && (
                        <NativeEditControl
                          state={message.nativeEdit.state}
                          en={locale === "en"}
                          disabled={composerBusy}
                          error={props.nativeEditError?.id === message.id ? props.nativeEditError.text : undefined}
                          onAction={() => props.onNativeEditAction?.(message.id!)}
                        />
                      )}
                      {message.id && message.nativeEditProposal && message.nativeEditProposal.draftId === props.nativeEditDraftId && props.onNativeProposalAction && (
                        <NativeProposalControl
                          proposal={message.nativeEditProposal}
                          expired={message.nativeEditProposal.draftSession!==props.nativeEditDraftSession}
                          en={locale === "en"}
                          disabled={composerBusy}
                          error={props.nativeEditError?.id === message.id ? props.nativeEditError.text : undefined}
                          onAction={decision=>props.onNativeProposalAction?.(message.id!,decision)}
                        />
                      )}
                      <div className="assistant-response-meta">
                        {message.code && message.codeLanguage !== "Mermaid" && <button type="button" onClick={() => setCodeDialog({ code: message.code, codeLanguage: message.codeLanguage, durationMs: message.durationMs })} className="editor-record-button assistant-record-action">
                          <Code2 aria-hidden="true"/>{t("editor.viewCode")}
                        </button>}
                        {message.durationMs !== undefined && <span className="assistant-response-time">{t("editor.responseDuration", { time: (message.durationMs / 1000).toFixed(1) })}</span>}
                      </div>
                    </div>}
                  </>
                )}
              </div>
            </div>)}
            {isChatLoading && !messages.some(message => message.pending) && (props.generationStatus || <div className="ai-message ai-message-assistant">{reasoningIndex === -1 && reasoningBlock}<div className="flex items-center gap-2.5"><Loader2 className="size-3.5 animate-spin" /><span className="text-xs text-slate-500">{t("editor.generating")}</span></div></div>)}
          </div>
        </div>

        <div className="editor-composer relative shrink-0" role="group" aria-label={t("editor.placeholder")} onPasteCapture={event=>{if(!isChatLoading&&!props.disabled)pending.paste(event);}}>
          <InstructionChip scope={props.projectId} mode={props.mode} disabled={composerBusy}/>
          {!!props.selectionCount && <p className="editor-selection-note text-xs text-slate-500" role="status">{locale === 'en' ? `${props.selectionCount} selected · Changes apply to this selection` : `已选中 ${props.selectionCount} 个元素 · 本次修改限于选区`}</p>}
          {(contextSources.length > 0 || uploadedImages.length > 0) && <div className="flex flex-wrap gap-1.5 pb-2"><ContextChips sources={contextSources} onRemove={removeContextSource} />{uploadedImages.map((image) => <span key={image.name} className="flex min-w-0 items-center gap-1.5 rounded-md bg-slate-100 px-2 py-1 text-[10px] text-slate-500 dark:bg-white/5 dark:text-slate-300"><ImageIcon className="size-3" /><span className="max-w-40 truncate">{image.name}</span></span>)}</div>}
          {pending.needsConfirm && <AttachmentDestinationPicker en={locale === "en"} value={pending.destination}
            diagramContextTask={pending.diagramContextTask}
            onChange={pending.setDestination} unavailableFor={pending.unavailableFor}
            onDismiss={pending.dismiss} onConfirm={() => void pending.confirm()} />}
          <textarea ref={textareaRef} aria-label={t("editor.placeholder")} value={inputValue} onChange={(event) => handleInputChange(event.target.value)} onKeyDown={event => {
            if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault(); if (!composerBusy) void pending.send(); }
            else if (!event.nativeEvent.isComposing) props.onKeyDown(event);
          }} placeholder={t("editor.placeholder")} rows={2} disabled={composerBusy} className="block w-full resize-none overflow-y-auto border-0 bg-transparent text-sm leading-6 text-slate-900 outline-none placeholder:text-slate-400 disabled:opacity-60" style={{ fontFamily }} />
          {pending.error && <p role="alert" className="pb-2 text-xs text-red-700">{pending.error}</p>}
          <div className="editor-attachment-tools">
            <HomeAttachments items={pending.items} onChange={pending.change} disabled={composerBusy} prompt={inputValue} editor toolbarAtEnd
              tools={<InstructionPicker scope={props.projectId} mode={props.mode} disabled={composerBusy}/>}
              fileInputId={props.fileInputId} scope={`${props.mode}:${props.projectId}`}
              actions={<div className="composer-controls flex items-center gap-1">
            <ComposerModelPicker disabled={composerBusy} en={locale==='en'}/>
            {isUploadLoading && <span className="ml-1 flex items-center gap-1 text-[10px] text-slate-400"><Loader2 className="size-3 animate-spin" />{t("common.loading")}</span>}
            {(isChatLoading || pending.running) && (props.onCancel || pending.running) ? (
              <button type="button" disabled={props.cancelDisabled || pending.cancelDisabled} title={props.cancelDisabled || pending.cancelDisabled ? (locale === "en" ? "Saving the complete canvas" : "正在保存完整画布") : undefined} onClick={() => { pending.cancel(); props.onCancel?.(); }} className="assistant-send grid size-8 place-items-center disabled:cursor-wait" aria-label={t("common.cancel")}><Square className="size-3 fill-current" /></button>
            ) : (
              <button type="button" onClick={() => void pending.send()} disabled={(!inputValue.trim() && !pending.items.length) || composerBusy} className="assistant-send grid size-8 place-items-center disabled:cursor-not-allowed" aria-label={t("editor.send")} title={locale === 'en' ? 'Send · Enter / Shift + Enter for a new line' : '发送 · Enter / Shift + Enter 换行'}><ArrowUp className="size-4" /></button>
            )}
              </div>}/>
          </div>
        </div>
      </div>
      {codeDialog?.code && <CodeResponseDialog code={liveCode || codeDialog.code} language={codeDialog.codeLanguage || "JSON"} durationMs={codeDialog.durationMs || 0} onClose={() => setCodeDialog(null)} />}
    </aside>
  );
}


function NativeEditControl({ state, en, onAction, disabled, error }: {
  state: 'applied' | 'undone';
  en: boolean;
  onAction: () => void;
  disabled: boolean;
  error?: string;
}) {
  const { label, action, Icon, details } = state === 'applied'
      ? { label: en ? 'Applied to canvas' : '已应用到画布', action: en ? 'Undo' : '撤销', Icon: Undo2, details: en ? 'Undo this edit without removing unrelated changes.' : '撤销本次修改，保留不相关的其他修改。' }
      : { label: en ? 'Edit undone' : '已撤销', action: en ? 'Restore' : '恢复', Icon: Redo2, details: en ? 'Restore this previously undone edit.' : '恢复本次已撤销的修改。' };
  return <div className="assistant-edit-control" data-state={state} role="group" aria-label={en ? "Canvas edit" : "画布修改"}>
    <div className="assistant-edit-row">
      <div className="assistant-edit-status" aria-live="polite">
        {state === 'applied' ? <CheckCircle2 aria-hidden="true"/> : <span className="assistant-edit-dot" aria-hidden="true" />}
        <span>{label}</span>
      </div>
      <button type="button" className="assistant-edit-action" aria-label={action} title={details} onClick={onAction} disabled={disabled}>
        <Icon aria-hidden="true"/><span>{action}</span>
      </button>
    </div>
    {error && <p className="assistant-edit-error" role="alert">{error}</p>}
  </div>;
}

function NativeProposalControl({proposal,expired,en,disabled,error,onAction}:{
  proposal:NonNullable<ChatMessage['nativeEditProposal']>;expired:boolean;en:boolean;disabled:boolean;error?:string;
  onAction:(decision:'confirm'|'cancel')=>void;
}){
  const invalid=proposal.version!==1||(proposal.state==='pending'&&(!proposal.edit||typeof proposal.expectedSceneContent!=='string'));
  const state=proposal.state==='pending'&&(expired||invalid)?'expired':proposal.state;
  const label=state==='pending'?(en?'Awaiting confirmation · canvas unchanged':'待确认：尚未更改画布')
    :state==='expired'?(en?'This proposal has expired. The drawing was not changed. Please send the request again.':'这份修改已过期，画布未更改。请重新发送请求。')
      :(en?'Proposal cancelled · canvas unchanged':'已取消建议，画布未更改');
  const verb=proposal.lossKind==='hide'?(en?'hide':'隐藏'):proposal.lossKind==='mixed'?(en?'delete or hide':'删除或隐藏'):(en?'delete':'删除');
  const confirm=en?`Confirm edit (will ${verb} ${proposal.removedCount} items)`:`确认这次修改（将${verb} ${proposal.removedCount} 项）`;
  if(state!=='pending')return <p className="assistant-proposal-closed" aria-live="polite">{label}</p>;
  return <div className="assistant-edit-control assistant-proposal-control" data-state={state} role="group" aria-label={en?'Proposed canvas edit':'拟议画布修改'}>
    <div className="assistant-edit-status" aria-live="polite"><AlertTriangle aria-hidden="true"/><span>{label}</span></div>
    <div className="assistant-proposal-actions">
      <button className="assistant-edit-action assistant-proposal-confirm" type="button" disabled={disabled} onClick={()=>onAction('confirm')}>{confirm}</button>
      <button className="assistant-edit-action" type="button" disabled={disabled} onClick={()=>onAction('cancel')}>{en?'Cancel':'取消'}</button>
    </div>
    {error&&<p className="assistant-edit-error" role="alert">{error}</p>}
  </div>;
}

function ContextChips({ sources, onRemove }: { sources: ContextSource[]; onRemove: (id: string) => void }) {
  const { t } = useLanguage();
  return <>{sources.map((source) => <span key={source.id} title={source.content.startsWith('【读取说明') ? source.content.split('\n')[0] : undefined} className="flex min-w-0 items-center gap-1.5 rounded-md border border-blue-200 bg-blue-50 px-2 py-1 text-[10px] text-blue-700 dark:border-blue-400/20 dark:bg-blue-500/10 dark:text-blue-300"><FileText className="size-3" /><span className="max-w-32 truncate">{source.name}{(source.content.startsWith('【读取说明') || source.content.length > 24000 / sources.length) && ' · 部分读取'}</span><button type="button" onClick={() => onRemove(source.id)} className="rounded p-0.5 hover:bg-blue-100 dark:hover:bg-blue-500/20" aria-label={t("editor.remove", { name: source.name })}><X className="size-3" /></button></span>)}</>;
}
