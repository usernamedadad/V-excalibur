import {useCallback,useEffect,useRef,useState} from 'react';
import {createRoot} from 'react-dom/client';
import {Excalidraw,CaptureUpdateAction,restoreElements} from '@excalidraw/excalidraw';
import type {ExcalidrawImperativeAPI,ExcalidrawProps} from '@excalidraw/excalidraw/types';
import type {Document,Snapshot} from './state';
import {reveal} from './reveal';
import {Download,Maximize,RotateCcw} from 'lucide-react';
import '@excalidraw/excalidraw/index.css';
import './viewer.css';

const token=location.hash.slice(1);
const key=crypto.randomUUID();
type Payload={title:string; snapshot:Snapshot};
type Stage='connecting'|'ready'|'saving'|'conflict'|'offline'|'invalid'|'unsaved';

function sign(elements:readonly {id:string;version:number;versionNonce:number;isDeleted?:boolean}[],paper:string) {
  return elements.filter(e=>!e.isDeleted).map(e=>[e.id,e.version,e.versionNonce].join('/')).join('|')+'-'+paper;
}

async function request(path:string,data?:unknown) {
  return fetch(path,{
    method:data===undefined?'GET':'POST',
    headers:{Authorization:'Bearer '+token,...(data===undefined?{}:{'Content-Type':'application/json'})},
    body:data===undefined?undefined:JSON.stringify(data),
    cache:'no-store',signal:AbortSignal.timeout(4500),
  });
}

function download(scene:Document,suffix='') {
  const url=URL.createObjectURL(new Blob([JSON.stringify(scene,null,2)],{type:'application/json'}));
  const a=document.createElement('a');
  a.href=url;a.download='V-Excalibur-live'+suffix+'.excalidraw';a.click();
  setTimeout(()=>URL.revokeObjectURL(url),3000);
}

function Viewer() {
  const [api,setApi]=useState<ExcalidrawImperativeAPI|null>(null);
  const [title,setTitle]=useState('V-Excalibur Live');
  const [stage,setStage]=useState<Stage>(/^[0-9a-f]{48}$/.test(token)?'connecting':'invalid');
  const [view,setView]=useState({count:0,revision:''});
  const [backup,setBackup]=useState<Document>();
  const [error,setError]=useState('');
  const local=useRef<{
    stopReveal?:()=>void;
    committed?:Snapshot; draft?:Document; conflict?:Snapshot; signature:string; allowed:boolean;
    autofit:boolean; applying:boolean; saving:boolean; pointerDown:boolean; stopped:boolean; invalid:boolean; blocked:boolean;
    saveTimer?:ReturnType<typeof setTimeout>;
  }>({signature:'',allowed:false,autofit:true,applying:false,saving:false,pointerDown:false,stopped:false,invalid:false,blocked:false});
  const state=local.current;

  const presence=useCallback((dirty:boolean)=>{
    void request('/api/presence',{clientId:key,dirty}).catch(()=>{});
  },[]);

  const apply=useCallback((snapshot:Snapshot,forceFit=false)=>{
    if(!api) return;
    state.stopReveal?.();
    const previous=state.committed;
    state.committed=snapshot;state.conflict=undefined;
    state.applying=true;state.allowed=false;
    const elements=restoreElements(snapshot.scene.elements as never,null);
    const appState={viewBackgroundColor:snapshot.scene.appState.viewBackgroundColor};
    api.updateScene({ elements,appState,captureUpdate:CaptureUpdateAction.NEVER });
    state.signature=sign(elements,appState.viewBackgroundColor);
    state.applying=false;
    setView({count:elements.length,revision:snapshot.revision.slice(0,8)});
    if((forceFit||state.autofit)&&elements.length) requestAnimationFrame(()=>{
      if(state.committed?.revision!==snapshot.revision||state.pointerDown||(!state.autofit&&!forceFit))return;
      api.scrollToContent(elements,{fitToContent:true,viewportZoomFactor:.86,animate:false});
    });
    // A link can reach the user just after the first batch was drawn.
    // Reopening a saved session or refreshing the page should be immediate.
    const freshLink=!previous&&Date.now()-snapshot.at<15000&&
      (performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming|undefined)?.type==='navigate';
    if(snapshot.by==='agent'&&(previous||freshLink)&&!forceFit){
      const known=new Set(previous?.scene.elements.map(e=>e.id));
      if(!previous&&elements.some(e=>!e.id.startsWith('mcp-')))return;
      state.stopReveal=reveal(api,elements.filter(e=>!known.has(e.id)),!known.size);
    }
  },[api,state]);

  const save:()=>Promise<void>=useCallback(async()=>{
    if(!state.draft||!state.committed||state.conflict||state.saving||state.pointerDown||state.invalid||state.stopped||state.blocked)return;
    const sending=state.draft, baseRevision=state.committed.revision;
    state.saving=true;
    let again=false;
    try {
      const res=await request('/api/live',{baseRevision,clientId:key,scene:sending});
      if(res.status===409) {
        const latest=await request('/api/live');
        if(!latest.ok)throw new Error('refresh');
        const data=await latest.json() as Payload;
        state.conflict=data.snapshot;
        setStage('conflict');setError('另一处已更新。你的草稿仍在这里，没有被覆盖。');
        return;
      }
      if(!res.ok){
        if(res.status>=500)throw new Error('connection');
        const info=await res.json().catch(()=>null);
        state.blocked=true;presence(false);
        setStage('unsaved');
        setError(info?.error==='scene-too-large'?'图稿超过实时保存上限，可下载原稿。':'这个改动未能同步，可以继续编辑或下载草稿。');
        return;
      }
      const {snapshot}=await res.json() as Payload;
      state.committed=snapshot;
      // A second gesture can finish while the first save is on the wire.
      if(state.draft===sending) {
        state.draft=undefined;
        presence(false);
        setStage('ready');setError('');
      } else {
        presence(true);again=true;
      }
      setView({count:snapshot.scene.elements.length,revision:snapshot.revision.slice(0,8)});
    } catch {
      setStage('offline');setError('连接暂断，页面里的草稿还在。');
    } finally {
      state.saving=false;
      if(again)state.saveTimer=setTimeout(()=>{state.saveTimer=undefined;void save();},170);
    }
  },[presence,state]);

  const onChange:NonNullable<ExcalidrawProps['onChange']>=useCallback((elements,appState)=>{
    if(state.applying||!state.allowed||!state.committed)return;
    const background=/^#[0-9a-f]{6}$/i.test(appState.viewBackgroundColor)?appState.viewBackgroundColor:'#ffffff';
    const signature=sign(elements,background);
    if(signature===state.signature)return;
    const first=!state.draft;
    state.signature=signature;state.blocked=false;
    state.draft={type:'excalidraw',version:2,source:'V-Excalibur',
      elements:structuredClone(elements.filter(e=>!e.isDeleted)) as unknown as Document['elements'],
      appState:{viewBackgroundColor:background},files:{}};
    if(first)presence(true);
    if(state.conflict)return;
    setStage('saving');setError('');
    clearTimeout(state.saveTimer);
    state.saveTimer=setTimeout(()=>{state.saveTimer=undefined;void save();},220);
  },[presence,save,state]);

  useEffect(()=>{
    if(!api || !/^[0-9a-f]{48}$/.test(token))return;
    let stop=false,syncing=false,timer:ReturnType<typeof setTimeout>|undefined, delay=450;
    state.stopped=false;
    async function sync() {
      if(stop||syncing)return;
      syncing=true;
      try {
        if(state.saving){return;}
        const observed=state.committed?.revision;
        const query=observed&&!state.conflict?'?after='+encodeURIComponent(observed):'';
        const res=await request('/api/live'+query);
        if(stop||state.saving||observed!==state.committed?.revision)return;
        if(res.status===401) {
          state.invalid=true;setStage('invalid');setError('这次会话已结束。仍可下载页面上的原稿。');return;
        }
        if(res.status===204) {
          if(state.draft&&!state.conflict&&!state.pointerDown&&!state.saveTimer)void save();
          else if(!state.draft){setStage('ready');setError('');}
        } else if(res.ok) {
          const data=await res.json() as Payload;
          if(stop||state.saving||observed!==state.committed?.revision)return;
          setTitle(data.title);
          if(state.draft) {
            state.conflict=data.snapshot;
            setStage('conflict');setError('另一处已更新。你的草稿仍在这里，没有被覆盖。');
          } else if(!state.pointerDown) {
            apply(data.snapshot);
            setStage('ready');setError('');
          }
        } else throw new Error('unavailable');
        delay=450;
      } catch {
        if(!stop){ setStage('offline');setError('连接暂断，正在重连。你仍可下载当前原稿。');delay=1300; }
      } finally {
        syncing=false;
        if(!stop&&!state.invalid)timer=setTimeout(()=>void sync(),delay);
      }
    }
    void sync();
    const refresh=()=>{ if(!state.saving&&state.draft&&!state.conflict&&!state.pointerDown) void save(); };
    const foreground=()=>{ if(!document.hidden){clearTimeout(timer);void sync();} };
    const lease=setInterval(()=>{if(state.draft&&!state.invalid&&!state.blocked)presence(true);},4100);
    window.addEventListener('online',refresh);document.addEventListener('visibilitychange',foreground);
    return ()=>{
      state.stopReveal?.();
      stop=true;state.stopped=true;clearTimeout(timer);clearInterval(lease);clearTimeout(state.saveTimer);
      window.removeEventListener('online',refresh);document.removeEventListener('visibilitychange',foreground);
    };
  },[api,apply,presence,save,state]);

  useEffect(()=>{
    const release=()=>{
      state.pointerDown=false;
      if(!state.draft||state.conflict)return;
      clearTimeout(state.saveTimer);
      state.saveTimer=setTimeout(()=>{state.saveTimer=undefined;void save();},220);
    };
    window.addEventListener('pointerup',release);
    window.addEventListener('pointercancel',release);
    window.addEventListener('blur',release);
    return ()=>{
      window.removeEventListener('pointerup',release);
      window.removeEventListener('pointercancel',release);
      window.removeEventListener('blur',release);
    };
  },[save,state]);

  const status={connecting:'正在连接',ready:'实时连接',saving:'正在保存',conflict:'有更新冲突',offline:'暂时离线',invalid:'链接不可用',unsaved:'未保存'}[stage];
  const pending=state.draft || state.committed?.scene;
  function loadLatest() {
    if(!state.conflict)return;
    const conflict=state.conflict;
    setBackup(state.draft);
    state.draft=undefined;presence(false);apply(conflict);setStage('ready');setError('');
  }
  return <div className="live-app">
    <header className="live-top">
      <div className="live-name">
        <img src="/live-icon.svg" width={25} height={25} alt="" aria-hidden="true"/>
        <div className="live-title"><span className="live-kicker">V-EXCALIBUR / LIVE</span><strong>{title}</strong></div>
      </div>
      <div className="live-toolbar">
        <span className={'live-state '+stage} role="status"><i/>{status}</span>
        <button type="button" aria-label="适应画布" title="适应画布" disabled={!view.count} onClick={()=>api?.scrollToContent(api.getSceneElements(),{fitToContent:true,viewportZoomFactor:.86,animate:true})}><Maximize size={16}/></button>
        <button type="button" title="下载原生可编辑图稿" disabled={!pending?.elements.length} onClick={()=>pending&&download(pending,state.draft?'-draft':'')}><Download size={16}/><span>下载原稿</span></button>
      </div>
    </header>
    <div className="live-board" onPointerDownCapture={()=>{state.allowed=true;state.autofit=false;state.pointerDown=true;}} onKeyDownCapture={()=>{state.allowed=true;state.autofit=false;}}>
      <Excalidraw excalidrawAPI={setApi} langCode="zh-CN" onChange={onChange} theme="light"
        UIOptions={{tools:{image:false},canvasActions:{loadScene:false,saveToActiveFile:false,export:false,saveAsImage:false,clearCanvas:false}}}
        onLinkOpen={(_element,event)=>event.preventDefault()}
        onPaste={(value)=>!value.files || !Object.keys(value.files).length} />
      {!view.count&&!state.draft&&<div className="live-empty">
        <span className="live-empty-mark" aria-hidden="true"><i/><i/><i/><i/></span>
        <strong>{stage==='invalid'?'请使用 Agent 提供的本机会话链接':'这张画布已为本次会话预留'}</strong>
        <p>{stage==='invalid'?'旧链接关闭后无法重新连接。':'Agent 画出的第一段内容会直接出现在这里。你也可以先动笔。'}</p>
      </div>}
    </div>
    <footer className="live-foot">
      <span>仅本机 · 原生可编辑 {view.revision&&<span className="live-rev">/ {view.revision}</span>}</span>
      {error&&<span className="live-notice">{error}</span>}
      {stage==='conflict'&&<button title="会保留当前草稿供另行下载" onClick={loadLatest}><RotateCcw size={13}/>载入最新版</button>}
      {backup&&<button onClick={()=>download(backup,'-conflict-draft')}><Download size={13}/>下载保留的草稿</button>}
    </footer>
  </div>;
}
createRoot(document.getElementById('app')!).render(<Viewer/>);
