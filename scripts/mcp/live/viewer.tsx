import {useCallback,useEffect,useRef,useState} from 'react';
import {createRoot} from 'react-dom/client';
import {Excalidraw,CaptureUpdateAction,restoreElements} from '@excalidraw/excalidraw';
import type {ExcalidrawImperativeAPI,ExcalidrawProps} from '@excalidraw/excalidraw/types';
import type {Document,Snapshot} from './state';
import {Download,Maximize,RotateCcw,Square} from 'lucide-react';
import '@excalidraw/excalidraw/index.css';
import './viewer.css';

const token=location.hash.slice(1);
const key=crypto.randomUUID();
type Work={id:string;baseRevision:string;sequence:number;scene:Document;state:'drawing'|'paused'};
type Observation={id:string;sequence:number};
type Payload={title:string;snapshot:Snapshot;cursor?:string;viewerReady?:boolean;working?:Work;lastOperation?:{id:string;status:'completed'|'cancelled';revision:string}};
type Stage='connecting'|'ready'|'drawing'|'paused'|'saving'|'conflict'|'offline'|'invalid'|'unsaved';
type LocalDraft={baseRevision:string;scene:Document};
const draftKey='vex-live-pending:'+token;

// This is a tab-local recovery copy, not a second history. Do not keep it after
// successful synchronization or an explicit decision to load the saved version.
function keepLocalDraft(value?:LocalDraft) {
  try {
    if(value)sessionStorage.setItem(draftKey,JSON.stringify(value));
    else sessionStorage.removeItem(draftKey);
    return true;
  } catch {return false;}
}
function recoverLocalDraft():LocalDraft|undefined {
  try {
    const raw=sessionStorage.getItem(draftKey);
    if(!raw)return;
    const value=JSON.parse(raw) as LocalDraft;
    if(typeof value.baseRevision==='string'&&value.scene?.type==='excalidraw'&&value.scene.version===2&&
       Array.isArray(value.scene.elements)&&typeof value.scene.appState?.viewBackgroundColor==='string')return value;
  }catch{/* A corrupted recovery copy must not replace the real canvas. */}
}

function sign(elements:readonly {id:string;version:number;versionNonce:number;isDeleted?:boolean}[],paper:string) {
  return elements.filter(e=>!e.isDeleted).map(e=>[e.id,e.version,e.versionNonce].join('/')).join('|')+'-'+paper;
}

async function request(path:string,data?:unknown,keepalive=false) {
  return fetch(path,{
    method:data===undefined?'GET':'POST',
    headers:{Authorization:'Bearer '+token,...(data===undefined?{}:{'Content-Type':'application/json'})},
    body:data===undefined?undefined:JSON.stringify(data),
    cache:'no-store',keepalive,signal:keepalive?undefined:AbortSignal.timeout(4500),
  });
}

function download(scene:Document,suffix='') {
  const url=URL.createObjectURL(new Blob([JSON.stringify(scene,null,2)],{type:'application/json'}));
  const a=document.createElement('a');
  a.href=url;a.download='V-Excalibur-live'+suffix+'.excalidraw';a.click();
  setTimeout(()=>URL.revokeObjectURL(url),3000);
}

// A page preview, pre-rendered tab or merely downloaded HTML is not a viewer.
// Wait until Excalidraw has a sized, visible drawing surface and the current
// snapshot/working batch has actually had a paint opportunity.
function visibleCanvas() {
  const canvas=document.querySelector<HTMLCanvasElement>('.live-board canvas.excalidraw__canvas.static');
  const bounds=canvas?.getBoundingClientRect();
  return Boolean(document.visibilityState==='visible'&&
    !('prerendering' in document&&document.prerendering)&&
    canvas?.isConnected&&bounds&&bounds.width>0&&bounds.height>0);
}

function Viewer() {
  const [api,setApi]=useState<ExcalidrawImperativeAPI|null>(null);
  const [title,setTitle]=useState('V-Excalibur Live');
  const [stage,setStage]=useState<Stage>(/^[0-9a-f]{48}$/.test(token)?'connecting':'invalid');
  const [view,setView]=useState({count:0,revision:''});
  const [work,setWork]=useState<Work>();
  const [cancelling,setCancelling]=useState(false);
  const [backup,setBackup]=useState<Document>();
  const [switchToken,setSwitchToken]=useState<string>();
  const [error,setError]=useState('');
  const local=useRef<{
    committed?:Snapshot; draft?:Document; draftBase?:string; recoveryChecked?:boolean; persistenceFailed?:boolean; conflict?:Snapshot; signature:string; allowed:boolean;
    working?:Work;cursor?:string;painted?:{revision:string;observed?:Observation};
    paintEpoch?:number;painting?:{revision:string;observed?:Observation};readySerial?:number;lastOperation?:string;cancelledRevision?:string;
    autofit:boolean; applying:boolean; saving:boolean; pointerDown:boolean; stopped:boolean; invalid:boolean; blocked:boolean;
    saveTimer?:ReturnType<typeof setTimeout>;recoveryTimer?:ReturnType<typeof setTimeout>;
  }>({signature:'',allowed:false,autofit:true,applying:false,saving:false,pointerDown:false,stopped:false,invalid:false,blocked:false});
  const state=local.current;

  const presence=useCallback((dirty:boolean)=>{
    void request('/api/presence',{clientId:key,dirty}).catch(()=>{});
  },[]);

  const persistDraft=useCallback(()=>{
    clearTimeout(state.recoveryTimer);state.recoveryTimer=undefined;
    if(state.draft&&state.draftBase)state.persistenceFailed=!keepLocalDraft({baseRevision:state.draftBase,scene:state.draft});
  },[state]);

  const sendReady=useCallback((visible:boolean,keepalive=false)=>{
    const revision=state.committed?.revision;
    if(!revision)return;
    const painted=state.painted;
    if(visible&&(!painted||painted.revision!==revision||!visibleCanvas()))return;
    const observed=painted?.observed;
    void request('/api/ready',{
      clientId:key,revision,visible,serial:state.readySerial=(state.readySerial||0)+1,
      ...(visible&&observed?{observed}:{}),
    },keepalive).catch(()=>{});
  },[state]);

  const afterPaint=useCallback((revision:string,observed?:Observation)=>{
    const pending=state.painting;
    if(pending?.revision===revision&&pending.observed?.id===observed?.id&&pending.observed?.sequence===observed?.sequence)return;
    const epoch=(state.paintEpoch||0)+1;
    state.paintEpoch=epoch;
    state.painting={revision,observed};
    state.painted=undefined;
    requestAnimationFrame(()=>requestAnimationFrame(()=>{
      if(epoch!==state.paintEpoch)return;
      state.painting=undefined;
      if(state.stopped||state.committed?.revision!==revision||
         !visibleCanvas()||state.draft||state.conflict||state.pointerDown)return;
      // Verify the acknowledged working batch is still what the user can see.
      if(observed&&(state.working?.id!==observed.id||state.working?.sequence!==observed.sequence))return;
      if(!observed&&state.working)return;
      state.painted={revision,...(observed?{observed}:{})};
      sendReady(true);
    }));
  },[sendReady,state]);

  const display=useCallback((scene:Document,revision:string,forceFit=false)=>{
    if(!api)return;
    state.applying=true;state.allowed=false;
    const elements=restoreElements(scene.elements as never,null);
    const appState={viewBackgroundColor:scene.appState.viewBackgroundColor};
    api.updateScene({elements,appState,captureUpdate:CaptureUpdateAction.NEVER});
    state.signature=sign(elements,appState.viewBackgroundColor);
    state.applying=false;
    setView({count:elements.length,revision:revision.slice(0,8)});
    if((forceFit||state.autofit)&&elements.length)requestAnimationFrame(()=>{
      if(state.committed?.revision!==revision||state.pointerDown||(!state.autofit&&!forceFit))return;
      api.scrollToContent(elements,{fitToContent:true,viewportZoomFactor:.86,animate:false});
    });
  },[api,state]);

  const apply=useCallback((snapshot:Snapshot,forceFit=false)=>{
    if(!api) return;
    state.committed=snapshot;state.conflict=undefined;state.working=undefined;
    setWork(undefined);setCancelling(false);
    display(snapshot.scene,snapshot.revision,forceFit);
    afterPaint(snapshot.revision);
  },[api,display,afterPaint,state]);

  const applyWorking=useCallback((snapshot:Snapshot,working:Work)=>{
    if(!api||working.baseRevision!==snapshot.revision)return;
    const previous=state.working;
    state.committed=snapshot;state.conflict=undefined;state.working=working;
    state.allowed=false;
    setWork(working);
    if(previous?.id!==working.id||previous.sequence!==working.sequence){
      display(working.scene,snapshot.revision);
      afterPaint(snapshot.revision,{id:working.id,sequence:working.sequence});
    }
  },[api,display,afterPaint,state]);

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
      state.cursor=undefined;
      // A second gesture can finish while the first save is on the wire.
      if(state.draft===sending) {
        state.draft=undefined;state.draftBase=undefined;state.persistenceFailed=false;keepLocalDraft();
        presence(false);
        afterPaint(snapshot.revision);
        setStage('ready');setError('');
      } else {
        state.draftBase=snapshot.revision;
        if(state.draft)state.persistenceFailed=!keepLocalDraft({baseRevision:snapshot.revision,scene:state.draft});
        presence(true);again=true;
      }
      setView({count:snapshot.scene.elements.length,revision:snapshot.revision.slice(0,8)});
    } catch {
      setStage('offline');setError('连接暂断，页面里的草稿还在。');
    } finally {
      state.saving=false;
      if(again)state.saveTimer=setTimeout(()=>{state.saveTimer=undefined;void save();},170);
    }
  },[presence,afterPaint,state]);

  const onChange:NonNullable<ExcalidrawProps['onChange']>=useCallback((elements,appState)=>{
    if(state.applying||state.working||!state.allowed||!state.committed)return;
    const background=/^#[0-9a-f]{6}$/i.test(appState.viewBackgroundColor)?appState.viewBackgroundColor:'#ffffff';
    const signature=sign(elements,background);
    if(signature===state.signature)return;
    const first=!state.draft;
    state.signature=signature;state.blocked=false;state.cancelledRevision=undefined;
    state.draft={type:'excalidraw',version:2,source:'V-Excalibur',
      elements:structuredClone(elements.filter(e=>!e.isDeleted)) as unknown as Document['elements'],
      appState:{viewBackgroundColor:background},files:{}};
    if(first)state.draftBase=state.committed.revision;
    if(first)persistDraft();
    else if(!state.recoveryTimer)state.recoveryTimer=setTimeout(persistDraft,120);
    if(first){
      presence(true);
      sendReady(false);
      state.painted=undefined;
    }
    if(state.conflict)return;
    setStage('saving');setError('');
    clearTimeout(state.saveTimer);
    state.saveTimer=setTimeout(()=>{state.saveTimer=undefined;void save();},220);
  },[presence,persistDraft,sendReady,save,state]);

  useEffect(()=>{
    if(!api || !/^[0-9a-f]{48}$/.test(token))return;
    let stop=false,syncing=false,timer:ReturnType<typeof setTimeout>|undefined, delay=450;
    state.stopped=false;
    function stageFor(working?:Work) {
      setStage(working?working.state:'ready');
      if(working)state.cancelledRevision=undefined;
      setError(!working&&state.cancelledRevision===state.committed?.revision&&state.cancelledRevision?
        '绘制已停止，已保存的版本没有改变。':'');
    }
    function acknowledgeVisible(renew=false) {
      if(!state.committed||state.invalid||state.draft||state.conflict||state.pointerDown||state.saving)return;
      const current=state.working;
      if(state.painted?.revision===state.committed.revision&&
         state.painted.observed?.id===current?.id&&state.painted.observed?.sequence===current?.sequence){
        if(renew)sendReady(true);
      } else afterPaint(state.committed.revision,current?{id:current.id,sequence:current.sequence}:undefined);
    }
    async function sync() {
      if(stop||syncing)return;
      syncing=true;
      try {
        if(state.saving){return;}
        const observed=state.committed?.revision;
        const query=new URLSearchParams();
        if(observed&&state.cursor&&!state.conflict&&!state.pointerDown){
          query.set('after',observed);query.set('cursor',state.cursor);
        }
        const res=await request('/api/live'+(query.size?'?'+query:''));
        if(stop||state.saving||observed!==state.committed?.revision)return;
        if(res.status===401) {
          state.invalid=true;state.painted=undefined;setStage('invalid');setError('本次会话已结束，可以下载页面上的原稿。');return;
        }
        if(res.status===204) {
          if(state.draft&&!state.conflict&&!state.pointerDown&&!state.saveTimer)void save();
          else if(!state.draft&&!state.conflict){stageFor(state.working);acknowledgeVisible();}
        } else if(res.ok) {
          const data=await res.json() as Payload;
          if(stop||state.saving||observed!==state.committed?.revision)return;
          setTitle(data.title);
          // Do not consume an update while the user is dragging an element or
          // typing a local edit. No acknowledgement means no next draft batch.
          if(state.pointerDown)return;
          if(!state.recoveryChecked){
            state.recoveryChecked=true;
            const recovered=recoverLocalDraft();
            if(recovered){
              const recoveredElements=restoreElements(recovered.scene.elements as never,null);
              const serverElements=restoreElements(data.snapshot.scene.elements as never,null);
              if(sign(recoveredElements,recovered.scene.appState.viewBackgroundColor)===
                 sign(serverElements,data.snapshot.scene.appState.viewBackgroundColor)){
                keepLocalDraft();
              }else{
                state.committed=data.snapshot;state.draft=recovered.scene;state.draftBase=recovered.baseRevision;
                display(recovered.scene,data.snapshot.revision,true);
                state.cursor=data.cursor;sendReady(false);presence(true);
                if(recovered.baseRevision===data.snapshot.revision){
                  setStage('saving');setError('正在恢复未保存的草稿。');
                  void save();
                }else{
                  state.conflict=data.snapshot;setStage('conflict');
                  setError('已恢复未保存的草稿，远端版本已更新。请下载草稿或加载最新版。');
                }
                return;
              }
            }
          }
          if(state.draft) {
            if(data.snapshot.revision!==state.committed?.revision) {
              state.conflict=data.snapshot;
              setStage('conflict');setError('另一端已修改，当前草稿仍在本页，没有被覆盖。');
            } else if(!state.conflict&&!state.saveTimer)void save();
          } else if(data.working) {
            applyWorking(data.snapshot,data.working);
            stageFor(data.working);
          } else {
            if(state.working||data.snapshot.revision!==state.committed?.revision)apply(data.snapshot);
            stageFor();
            if(data.lastOperation?.id!==state.lastOperation){
              state.lastOperation=data.lastOperation?.id;
              if(data.lastOperation?.status==='cancelled'){
                state.cancelledRevision=data.lastOperation.revision;
                setError('绘制已停止，已保存的版本没有改变。');
              }
            }
          }
          state.cursor=data.cursor;
          acknowledgeVisible();
        } else throw new Error('unavailable');
        delay=450;
      } catch {
        if(!stop){setStage('offline');setError('连接暂时中断，当前原稿仍在本页。');delay=1300;}
      } finally {
        syncing=false;
        if(!stop&&!state.invalid)timer=setTimeout(()=>void sync(),delay);
      }
    }
    void sync();
    const refresh=()=>{if(!state.saving&&state.draft&&!state.conflict&&!state.pointerDown)void save();};
    const foreground=()=>{
      clearTimeout(timer);
      if(document.hidden){sendReady(false,true);state.painted=undefined;state.painting=undefined;state.paintEpoch=(state.paintEpoch||0)+1;}
      else {void sync();acknowledgeVisible(true);}
    };
    const leaving=()=>{persistDraft();sendReady(false,true);};
    const lease=setInterval(()=>{if(state.draft&&!state.invalid&&!state.blocked)presence(true);},4100);
    const readyLease=setInterval(()=>{if(document.visibilityState==='visible')acknowledgeVisible(true);},1800);
    window.addEventListener('online',refresh);document.addEventListener('visibilitychange',foreground);
    window.addEventListener('pagehide',leaving);
    return ()=>{
      persistDraft();sendReady(false,true);
      stop=true;state.stopped=true;clearTimeout(timer);clearInterval(lease);clearInterval(readyLease);clearTimeout(state.saveTimer);
      state.painted=undefined;state.painting=undefined;state.paintEpoch=(state.paintEpoch||0)+1;
      window.removeEventListener('online',refresh);document.removeEventListener('visibilitychange',foreground);
      window.removeEventListener('pagehide',leaving);
    };
  },[api,apply,applyWorking,display,afterPaint,presence,persistDraft,sendReady,save,state]);

  useEffect(()=>{
    const release=()=>{
      state.pointerDown=false;
      if(!state.draft||state.conflict){
        if(state.committed&&!state.conflict&&!state.working)afterPaint(state.committed.revision);
        return;
      }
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
  },[save,afterPaint,state]);

  useEffect(()=>{
    const switchCanvas=()=>{
      const next=location.hash.slice(1);
      if(next===token)return;
      // Links share one loopback origin: changing just the fragment otherwise
      // leaves the old JavaScript session/token active. Never discard a local
      // draft or interrupt an in-flight user edit to follow a different link.
      if(state.draft||state.saving||state.pointerDown){
        history.replaceState(history.state,'',location.pathname+location.search+'#'+token);
        setSwitchToken(next);
        return;
      }
      sendReady(false,true);location.reload();
    };
    window.addEventListener('hashchange',switchCanvas);
    return ()=>window.removeEventListener('hashchange',switchCanvas);
  },[sendReady,state]);

  const status={drawing:'正在绘制',paused:'正在等待本地修改保存',connecting:'正在连接',ready:'实时连接',saving:'正在保存',conflict:'有更新冲突',offline:'暂时离线',invalid:'链接不可用',unsaved:'未保存'}[stage];
  const pending=state.draft || state.committed?.scene;
  function loadLatest() {
    if(!state.conflict)return;
    const conflict=state.conflict;
    setBackup(state.draft);
    state.draft=undefined;state.draftBase=undefined;state.persistenceFailed=false;keepLocalDraft();state.cursor=undefined;presence(false);apply(conflict);setStage('ready');setError('');
  }
  async function cancelWork(){
    const current=state.working;
    if(!current||cancelling)return;
    setCancelling(true);
    try {
      const response=await request('/api/cancel',{id:current.id});
      if(!response.ok)throw new Error('cancel');
    } catch {
      setCancelling(false);setError('停止请求失败，请稍后重试。');
    }
  }
  function followNewLink(){
    if(switchToken===undefined||state.pointerDown||state.saving)return;
    if(state.draft)download(state.draft,'-local-draft');
    sendReady(false,true);
    history.replaceState(history.state,'',location.pathname+location.search+'#'+switchToken);
    location.reload();
  }
  return <div className="live-app">
    <header className="live-top">
      <div className="live-name">
        <img src="/live-icon.svg" width={25} height={25} alt="" aria-hidden="true"/>
        <div className="live-title"><span className="live-kicker">V-EXCALIBUR / LIVE</span><strong>{title}</strong></div>
      </div>
      <div className="live-toolbar">
        <span className={'live-state '+stage} role="status"><i/>{status}</span>
        {work&&<button type="button" aria-label="停止绘制" title="停止本次绘制，保留已保存的版本" onClick={()=>void cancelWork()} disabled={cancelling}><Square size={14}/><span>停止绘制</span></button>}
        <button type="button" aria-label="适应画布" title="适应画布" disabled={!view.count} onClick={()=>api?.scrollToContent(api.getSceneElements(),{fitToContent:true,viewportZoomFactor:.86,animate:true})}><Maximize size={16}/></button>
        <button type="button" title="下载原生可编辑图稿" disabled={!pending?.elements.length} onClick={()=>pending&&download(pending,state.draft?'-draft':'')}><Download size={16}/><span>下载原稿</span></button>
      </div>
    </header>
    <div className="live-board" data-work-id={work?.id} data-work-sequence={work?.sequence} onPointerDownCapture={()=>{if(state.working)return;state.allowed=true;state.autofit=false;state.pointerDown=true;sendReady(false);}} onKeyDownCapture={()=>{if(state.working)return;state.allowed=true;state.autofit=false;}}>
      <Excalidraw excalidrawAPI={setApi} langCode="zh-CN" onChange={onChange} theme="light" viewModeEnabled={Boolean(work)}
        UIOptions={{tools:{image:false},canvasActions:{loadScene:false,saveToActiveFile:false,export:false,saveAsImage:false,clearCanvas:false}}}
        onLinkOpen={(_element,event)=>event.preventDefault()}
        onPaste={(value)=>!value.files || !Object.keys(value.files).length} />
      {work&&view.count>0&&<div className="live-drawing-hint" aria-live="polite">绘制中的草稿 · 完成或停止后可继续编辑</div>}
      {!view.count&&!state.draft&&<div className="live-empty">
        <span className="live-empty-mark" aria-hidden="true"><i/><i/><i/><i/></span>
        <strong>{stage==='invalid'?'请使用 Agent 提供的本机会话链接':'这张画布已为本次会话预留'}</strong>
        <p>{stage==='invalid'?'旧链接关闭后无法重新连接。':'Agent 画出的第一段内容会直接出现在这里。你也可以先动笔。'}</p>
      </div>}
    </div>
    <footer className="live-foot">
      <span>仅本机 · 原生可编辑 {view.revision&&<span className="live-rev">/ {view.revision}</span>}</span>
      {error&&<span className="live-notice">{error}</span>}
      {state.draft&&state.persistenceFailed&&<span className="live-notice">草稿无法自动保存到本页的恢复空间，离开前请下载原稿。</span>}
      {switchToken!==undefined&&<>
        <span className="live-notice">切换画布前先保留当前更改。</span>
        <button onClick={followNewLink} disabled={state.saving}>{state.draft?'下载草稿并切换':'切换画布'}</button>
        <button onClick={()=>setSwitchToken(undefined)}>留在当前画布</button>
      </>}
      {stage==='conflict'&&<button title="会保留当前草稿供另行下载" onClick={loadLatest}><RotateCcw size={13}/>载入最新版</button>}
      {backup&&<button onClick={()=>download(backup,'-conflict-draft')}><Download size={13}/>下载保留的草稿</button>}
    </footer>
  </div>;
}
createRoot(document.getElementById('app')!).render(<Viewer/>);
