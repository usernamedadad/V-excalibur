"use client";

import type { CSSProperties, ReactNode } from "react";
import type { FlowBuildController } from "@/lib/flowBuild/controller";
import { FlowBuildContext } from "@/components/flowBuild/FlowBuildContext";
import { useEffect, useMemo, useRef, useState } from "react";
import { PanelRightClose } from "lucide-react";
import { MAX_AI_WIDTH, MIN_AI_WIDTH, useEditorPanelWidth } from "@/lib/hooks/useEditorPanelWidth";
import { useLanguage } from "@/components/LanguageProvider";
import type { ProjectRecord } from "@/lib/shared/types";
import ProjectDraftHistory from './ProjectDraftHistory';
import EditorProjectControl from './editor/EditorProjectControl';
import { EditorCanvasSlots } from './editor/EditorCanvasSlot';
import { useRememberCanvas } from '@/lib/hooks/useRememberCanvas';
import Logo from '@/components/Logo';
import QuickNewProject from './editor/QuickNewProject';
import { AssistantBusyContext } from './editor/AssistantBusyContext';
import '@/app/workbench.css';
import './EditorZenMode.css';
import CanvasZenControl, { CanvasAssistantControl, CanvasZenContext } from './CanvasZenControl';
import './EditorLinework.css';
import './EditorToolbar.css';

interface EditorLayoutProps {
  project: ProjectRecord | null;
  projectSaving: boolean;
  projectSaveError?: boolean;
  onRename: (name: string) => Promise<void>;
  onGoHome: () => void;
  fontFamily: string;
  children: ReactNode;
  assistant: ReactNode;
  mode: "excalidraw" | "mermaid";
  actions?: ReactNode;
  canvasActions?: ReactNode;
  auxiliaryActions?: ReactNode;
  canvasUtilities?: ReactNode;
  sourceAction?: ReactNode;
  viewportControls?: ReactNode;
  flowBuild?: FlowBuildController;
  onBeforeDraftSwitch?:()=>Promise<ProjectRecord>;
  historyDisabled?:boolean;
  appearanceBusy?:boolean;
}

export default function EditorLayout({
  project,
  projectSaving,
  projectSaveError=false,
  onRename,
  onGoHome,
  fontFamily,
  children,
  assistant,
  mode,
  actions,
  canvasActions,
  auxiliaryActions,
  canvasUtilities,
  sourceAction,
  viewportControls,
  flowBuild,
  onBeforeDraftSwitch,
  historyDisabled=false,
  appearanceBusy=false,
}: EditorLayoutProps) {
  useRememberCanvas(project?.id);
  const [assistantOpen, setAssistantOpen] = useState(true);
  const [assistantBusy, setAssistantBusy] = useState(false);
  const [zen, setZen] = useState(false);
  const [flowOutlet, setFlowOutlet] = useState<HTMLDivElement | null>(null);
  const slots = useMemo(() => ({ flow: flowOutlet }), [flowOutlet]);
  const zenButton = useRef<HTMLButtonElement>(null);
  const assistantOpener = useRef<HTMLButtonElement>(null);
  const changeAssistantOpen = (open: boolean) => {
    setAssistantOpen(open);
    requestAnimationFrame(() => {
      if (open) document.getElementById('editor-ai-collapse')?.focus();
      else assistantOpener.current?.focus();
    });
  };
  const { t, locale } = useLanguage();
  const panel = useEditorPanelWidth("right");
  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      window.dispatchEvent(new Event('resize'));
      if (zen) zenButton.current?.focus({ preventScroll: true });
    });
    if (!zen) return () => cancelAnimationFrame(frame);
    const exit = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      if (event.target instanceof Element && event.target.closest('[role="dialog"], [role="alertdialog"]')) return;
      if (document.querySelector('[role="menu"], [role="listbox"], .excalidraw .dropdown-menu, .excalidraw .App-mobile-menu')) return;
      setZen(false);
      requestAnimationFrame(() => zenButton.current?.focus({ preventScroll: true }));
    };
    // The native canvas consumes Escape after it receives focus. Observe the
    // capture phase first, while still letting the canvas finish its own action.
    window.addEventListener('keydown', exit, true);
    return () => { cancelAnimationFrame(frame); window.removeEventListener('keydown', exit, true); };
  }, [zen]);
  const defaultProjectName = mode === "mermaid"
    ? t("editor.mermaidDefault")
    : t("editor.excalDefault");
  const name = project?.name || defaultProjectName;
  const saveFailed = projectSaveError && !projectSaving;
  const appearance = canvasActions;
  const hasAppearance = Boolean(canvasActions);
  const appearanceLabel = locale === 'en' ? 'Canvas appearance' : '画布外观';

  return (
    <CanvasZenContext.Provider value={{ active: zen, en: locale === 'en', toggle: () => setZen(value => !value), buttonRef: zenButton,
      assistantOpener: assistant && !assistantOpen ? { buttonRef: assistantOpener, open: () => changeAssistantOpen(true) } : undefined }}>
    <EditorCanvasSlots.Provider value={slots}>
    <div data-assistant-open={Boolean(assistant && assistantOpen)} data-mode={mode} data-zen={zen} data-resizing={panel.dragging} className="editor-shell relative flex h-dvh min-w-0 flex-col overflow-hidden" style={{ "--ai-panel-width": `${panel.width}px`, fontFamily } as CSSProperties}
      onPointerDownCapture={() => { if (!flowBuild?.getSnapshot().live) flowBuild?.stop(); }}
      onKeyDownCapture={() => { if (!flowBuild?.getSnapshot().live) flowBuild?.stop(); }}
      onWheelCapture={() => { if (!flowBuild?.getSnapshot().live) flowBuild?.stop(); }}
      onChange={() => { if (!flowBuild?.getSnapshot().live) flowBuild?.stop(); }}>
      <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden md:flex-row">
        <div className="editor-stage flex min-h-0 min-w-0 flex-1 flex-col">
          <header className="editor-workspace-heading">
        {!zen && <EditorProjectControl project={project} name={name} mode={mode} saving={projectSaving}
          saveError={saveFailed} en={locale === 'en'} onRename={onRename} onGoHome={onGoHome}/>}
        <div className="editor-global-actions">
          {!zen && <div className="editor-navigation-actions">
            {hasAppearance && <div className="editor-navigation-appearance" role="group" aria-label={appearanceLabel} aria-busy={appearanceBusy}>{appearance}</div>}
            {sourceAction}
            {project && onBeforeDraftSwitch && <ProjectDraftHistory project={project} beforeSwitch={onBeforeDraftSwitch} en={locale==='en'} disabled={historyDisabled || projectSaving}/>}
            {actions}
          </div>}
          <CanvasZenControl/>
          <CanvasAssistantControl/>
        </div>
          </header>
          <div className="editor-canvas-surface relative flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
            {children}
            <div className="editor-canvas-viewport">{viewportControls}</div>
            <div className="editor-canvas-commands" aria-label={locale === 'en' ? 'Canvas actions' : '画布操作'}>
              {auxiliaryActions}
              {canvasUtilities}
              <div ref={setFlowOutlet} className="editor-flow-controls"/>
            </div>
          </div>
        </div>
        {assistant && <div id="editor-ai-panel" className="editor-ai-region flex flex-col" hidden={!assistantOpen}>
          <FlowBuildContext.Provider value={flowBuild}>
            <header className="editor-assistant-heading">
              <h2><Logo size={19}/><span className="truncate">{t("editor.assistant")}</span></h2>
              <div className="editor-assistant-actions">
                <QuickNewProject mode={mode} en={locale === 'en'} beforeCreate={onBeforeDraftSwitch}
                  disabled={!project || projectSaving || historyDisabled || appearanceBusy || assistantBusy}/>
                <button id="editor-ai-collapse" type="button" onClick={() => changeAssistantOpen(false)} className="editor-control editor-icon-button" aria-label={t("editor.closeAssistant")} title={t("editor.closeAssistant")} aria-controls="editor-ai-panel" aria-expanded={true}><PanelRightClose className="size-4"/></button>
              </div>
            </header>
            <AssistantBusyContext.Provider value={setAssistantBusy}>{assistant}</AssistantBusyContext.Provider>
          </FlowBuildContext.Provider>
          <div role="separator" aria-label={t("editor.resizeAssistant")} aria-orientation="vertical" aria-valuemin={MIN_AI_WIDTH} aria-valuemax={MAX_AI_WIDTH} aria-valuenow={panel.width} tabIndex={0} className="editor-ai-resizer" onPointerDown={panel.onPointerDown} onPointerMove={panel.onPointerMove} onPointerUp={panel.onPointerUp} onPointerCancel={panel.onPointerCancel} onLostPointerCapture={panel.onLostPointerCapture} onKeyDown={panel.onKeyDown} />
        </div>}
      </div>
    </div>
    </EditorCanvasSlots.Provider>
    </CanvasZenContext.Provider>
  );
}
