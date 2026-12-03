"use client";
import { useLocalLibrary } from "@/lib/excalidraw/library/useLocalLibrary";
import {useLibraryImportBoundary} from '@/lib/excalidraw/library/useLibraryImportBoundary';
import SaveSelectionMaterial from "@/lib/excalidraw/library/SaveSelectionMaterial";
import type { ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types";
import type { ExcalidrawElement } from "@excalidraw/excalidraw/element/types";


import dynamic from "next/dynamic";
import { useCallback, useRef, useState } from "react";
import { toast } from "sonner";
import { followSideArrowCaptions, sideArrowCaptionSnapshot } from '@/lib/excalidraw/native/sideArrowCaptions';
import type { SceneElement } from '@/lib/excalidraw/native/design';
import { FileInput, RotateCcw } from "lucide-react";
import ExportMenu from "@/components/ExportMenu";
import AIAssistantPanel, { type AIAssistantPanelProps } from "@/components/AIAssistantPanel";
import EditorLayout from "@/components/EditorLayout";
import type { ProjectRecord } from "@/lib/projectApi";
import type { ExcalidrawApi } from "../types";
import VisualImageTasks from "@/components/attachments/VisualImageTasks";
import type { FlowBuildController } from "@/lib/flowBuild/controller";
import FlowBuildStatus from "@/components/flowBuild/FlowBuildStatus";
import ExcalidrawStyleSelector from '@/components/ExcalidrawStyleSelector';
import type { SceneStyle } from '@/lib/excalidraw/style/profiles';
import ExcalidrawCornersSelector from '@/components/ExcalidrawCornersSelector';
import type { RectCorners } from '@/lib/excalidraw/style/corners';
import DocumentSourceButton from '@/components/DocumentSourceButton';
import { useCanvasResizeCenter } from '../hooks/useCanvasResizeCenter';
import { useDarkTheme } from '@/lib/hooks/useDarkTheme';
import { Button } from '@/components/ui/button';
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import FlowPlaybackControls from "@/components/flowPlayback/FlowPlaybackControls";
import { useFlowPlayback } from "@/lib/flowPlayback/useFlowPlayback";
import {nativeMotionTargets} from '@/lib/svgMotion/native';
import { flowArrow } from "../flowArrowPath";
import ExcalidrawSourceAction from "./ExcalidrawSourceAction";

const ExcalidrawFlowOverlay = dynamic(() => import("./ExcalidrawFlowOverlay"), { ssr: false });

const Excalidraw = dynamic(
  () => import("./ExcalidrawEditor"),
  {
    ssr: false,
    loading: () => (
      <div className="flex h-full items-center justify-center bg-white text-[#5c5c5c] dark:bg-[#0f172a] dark:text-[#8a8a8a]">
        加载画布中...
      </div>
    ),
  },
);

interface Props {
  sceneStyle: SceneStyle;
  onSceneStyleChange: (style: SceneStyle) => void;
  styleBusy: boolean;
  rectCorners: RectCorners;
  onRectCornersChange: (value: RectCorners) => void;
  flowBuild: FlowBuildController;
  canvasHost: React.RefObject<HTMLDivElement | null>;
  assistantProps: AIAssistantPanelProps;
  excalidrawAPI: (api: ExcalidrawApi) => void;
  initialData: any;
  locale: string;
  onChange: (elements: readonly ExcalidrawElement[], appState: any, files: any) => void;
  onExportPNG: (selectedOnly?: boolean) => void | Promise<void>;
  onExportSVG: (selectedOnly?: boolean) => void | Promise<void>;
  onExportNative: () => void;
  onImportNative: (file: File) => void;
  onGoHome: () => void;
  onRename: (name: string) => Promise<void>;
  onReset: () => void;
  onBeforeDraftSwitch:()=>Promise<ProjectRecord>;
  project: ProjectRecord | null;
  projectLoaded: boolean;
  sceneReady: boolean;
  projectSaving: boolean;
  projectSaveError?: boolean;
  visualMode: boolean;
  t: (key: string) => string;
  uiOptions: any;
}

export default function ExcalidrawWorkspaceView(props: Props) {
  const darkTheme = useDarkTheme();
  const [selectionCount, setSelectionCount] = useState(0);
  const [arrowIds, setArrowIds] = useState<readonly string[]>([]);
  const [creatingElement, setCreatingElement] = useState(false);
  const [hasMotion,setHasMotion]=useState(false);
  const playbackEnabled = props.sceneReady && !props.assistantProps.isChatLoading;
  const playback = useFlowPlayback(playbackEnabled,hasMotion);
  const showPlaybackError = useCallback(() => {
    toast.error(props.locale === "en" ? "Could not preview connector flow." : "无法播放连线流向，请重试。");
  }, [props.locale]);
  const [libraryApi,setLibraryApi]=useState<ExcalidrawImperativeAPI|null>(null);
  const onLibraryChange=useLocalLibrary(libraryApi);
  useLibraryImportBoundary(props.canvasHost,libraryApi);
  const previousScene = useRef<{ projectId?: string; elements: readonly SceneElement[] }>({ elements: [] });
  const onSceneChange: Props['onChange'] = (elements, appState, files) => {
    const previous = previousScene.current.projectId === props.project?.id ? previousScene.current.elements : [];
    const next = props.assistantProps.isChatLoading ? elements : followSideArrowCaptions(previous, elements);
    previousScene.current = { projectId: props.project?.id, elements: sideArrowCaptionSnapshot(next) };
    if (next !== elements) libraryApi?.updateScene({ elements: next as Parameters<ExcalidrawImperativeAPI['updateScene']>[0]['elements'], captureUpdate: 'NEVER' });
    const count = Object.values(appState.selectedElementIds || {}).filter(Boolean).length;
    setSelectionCount(count);
    setCreatingElement(Boolean(appState.newElement || appState.multiElement));
    setHasMotion(nativeMotionTargets(elements as never).length>0);
    const arrows = elements.filter(flowArrow);
    const chosen = arrows.map(arrow => arrow.id);
    setArrowIds(previous => previous.length === chosen.length && previous.every((id, index) => id === chosen[index]) ? previous : chosen);
    props.onChange(next as readonly ExcalidrawElement[], appState, files);
  };
  useCanvasResizeCenter(libraryApi, props.canvasHost, props.sceneReady && !props.assistantProps.isChatLoading);
  return (
    <EditorLayout
      flowBuild={props.flowBuild}
      project={props.project}
      projectSaving={props.projectSaving}
      projectSaveError={props.projectSaveError}
      onBeforeDraftSwitch={props.onBeforeDraftSwitch}
      historyDisabled={!props.sceneReady || props.styleBusy || Boolean(props.assistantProps.isChatLoading)}
      appearanceBusy={props.styleBusy}
      onRename={props.onRename}
      onGoHome={props.onGoHome}
      fontFamily="inherit"

      mode="excalidraw"
      sourceAction={<ExcalidrawSourceAction api={libraryApi} disabled={!props.sceneReady || Boolean(props.assistantProps.isChatLoading)} en={props.locale === 'en'}/>}
      assistant={props.visualMode ? null : <AIAssistantPanel {...props.assistantProps} selectionCount={selectionCount} savedPrompt={props.project?.prompt} />}
      canvasActions={<><ExcalidrawStyleSelector value={props.sceneStyle} onChange={props.onSceneStyleChange}
        en={props.locale === 'en'} protectedScene={props.visualMode}
        disabled={!props.sceneReady || props.styleBusy || Boolean(props.assistantProps.isChatLoading)} />
        <ExcalidrawCornersSelector value={props.rectCorners} onChange={props.onRectCornersChange}
          en={props.locale === 'en'} protectedScene={props.visualMode}
          disabled={!props.sceneReady || props.styleBusy || Boolean(props.assistantProps.isChatLoading)} /></>}
      canvasUtilities={!props.visualMode && <>
        <FlowPlaybackControls en={props.locale === 'en'} disabled={!playbackEnabled || creatingElement} playing={playback.playing && (hasMotion||arrowIds.length > 0)} hasConnectors={hasMotion||arrowIds.length > 0} motion={hasMotion} onToggle={playback.toggle} onRestart={playback.restart}/>
        <ResetCanvasButton title={props.t("editor.resetCanvas")} disabled={!props.sceneReady || !!props.assistantProps.isChatLoading} en={props.locale === 'en'} onReset={props.onReset}/>
      </>}
      auxiliaryActions={<><DocumentSourceButton documents={props.project?.documentCanvas} en={props.locale === 'en'} />
        {selectionCount > 0 && <SaveSelectionMaterial api={libraryApi} selectionCount={selectionCount} disabled={!props.sceneReady || !!props.assistantProps.isChatLoading} />}
        {props.visualMode && <CanvasButton title={props.locale === "en" ? "Import editable file" : "导入可编辑文件"} onClick={() => document.getElementById("visual-native-import")?.click()}><FileInput className="size-4" /></CanvasButton>}
        {props.visualMode && props.project && <VisualImageTasks projectId={props.project.id} en={props.locale === "en"}
        disabled={!props.sceneReady || props.projectSaving} target={props.assistantProps.attachmentTarget} />}</>}
      actions={<ExportMenu nativeLabel=".excalidraw" disabled={!props.projectLoaded || !props.project || !props.sceneReady || props.assistantProps.isChatLoading} selectionAvailable={selectionCount > 0} onNative={props.onExportNative} onSvg={props.onExportSVG} onPng={props.onExportPNG} />}
    >
      <div
        ref={props.canvasHost}
        className="excalidraw-wrapper"
        style={{ width: "100%", height: "100%", position: "relative" }}
      >
        {props.projectLoaded && props.project ? (
          <Excalidraw
            viewModeEnabled={props.assistantProps.isChatLoading || undefined}
            onChange={onSceneChange}
            excalidrawAPI={api=>{setLibraryApi(api);props.excalidrawAPI(api);}}
            onLibraryChange={onLibraryChange}
            UIOptions={props.uiOptions}
            langCode={props.locale}
            theme={darkTheme ? 'dark' : 'light'}
            initialData={props.initialData}
          />
        ) : (
          <div className="flex h-full items-center justify-center bg-white text-slate-500">
            {props.projectLoaded ? "Project could not be loaded" : "Loading canvas…"}
          </div>
        )}
        {playbackEnabled && !creatingElement && (hasMotion||(playback.playing&&arrowIds.length > 0)) && <ExcalidrawFlowOverlay api={libraryApi} playing={playback.playing} replayVersion={playback.replayVersion} onStop={playback.stop} onError={showPlaybackError} />}
      </div>

      <div className="pointer-events-none absolute inset-x-0 bottom-[68px] z-20 flex justify-center">
        <FlowBuildStatus controller={props.flowBuild} en={props.locale === 'en'}/>
      </div>

      {props.visualMode && <input id="visual-native-import" type="file" accept=".excalidraw,application/json" className="hidden" onChange={(event) => {
        const file = event.target.files?.[0];
        event.currentTarget.value = "";
        if (file) props.onImportNative(file);
      }}/>}
    </EditorLayout>
  );
}

function ResetCanvasButton({ title, en, disabled, onReset }: { title: string; en: boolean; disabled: boolean; onReset: () => void }) {
  return <Dialog>
    <DialogTrigger title={title} aria-label={title} disabled={disabled} className="editor-control grid size-8 place-items-center disabled:opacity-40">
      <RotateCcw className="size-4" aria-hidden="true"/>
    </DialogTrigger>
    <DialogContent showCloseButton={false}>
      <DialogTitle>{title}</DialogTitle>
      <DialogDescription>{en ? 'This clears all elements from the current canvas.' : '这会清除当前画布上的所有元素。'}</DialogDescription>
      <div className="editor-dialog-actions">
        <DialogClose render={<Button variant="ghost"/>}>{en ? 'Cancel' : '取消'}</DialogClose>
        <DialogClose onClick={onReset} render={<Button variant="destructive"/>}>{en ? 'Clear canvas' : '清空画布'}</DialogClose>
      </div>
    </DialogContent>
  </Dialog>;
}

function CanvasButton(props: { children: React.ReactNode; onClick: () => void; title: string; disabled?: boolean }) {
  return (
    <button
      onClick={props.onClick}
      disabled={props.disabled}
      title={props.title}
      aria-label={props.title}
      className="editor-control grid size-8 place-items-center disabled:cursor-not-allowed disabled:opacity-40"
    >
      {props.children}
    </button>
  );
}
