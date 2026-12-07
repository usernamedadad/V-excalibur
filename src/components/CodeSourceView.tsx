"use client";

import {useLayoutEffect,useMemo,useRef,useState} from 'react';

const lineHeight=22;
const overscan=12;

/** Keep large diagnostic records readable without laying out the entire file. */
export default function CodeSourceView({code,followOutput}:{code:string;followOutput:boolean}) {
  const viewport=useRef<HTMLDivElement>(null),follow=useRef(true);
  const [position,setPosition]=useState({top:0,height:400});
  const lines=useMemo(()=>code.split('\n'),[code]);
  const virtual=lines.length>1000;
  const width=useMemo(()=>lines.reduce((max,line)=>Math.max(max,line.length),0),[lines]);
  useLayoutEffect(()=>{
    const node=viewport.current;
    if(!node)return;
    const measure=()=>setPosition({top:node.scrollTop,height:node.clientHeight});
    const observer=new ResizeObserver(measure);observer.observe(node);measure();
    return ()=>observer.disconnect();
  },[]);
  useLayoutEffect(()=>{
    const node=viewport.current;
    if(!node)return;
    if(!followOutput)node.scrollTop=0;
    else if(follow.current)node.scrollTop=node.scrollHeight;
    setPosition({top:node.scrollTop,height:node.clientHeight});
  },[code,followOutput]);
  const start=virtual?Math.max(0,Math.floor(position.top/lineHeight)-overscan):0;
  const end=virtual?Math.min(lines.length,Math.ceil((position.top+position.height)/lineHeight)+overscan):lines.length;
  return <div ref={viewport} className="code-source-viewport" tabIndex={0} aria-label="Source code"
    onWheel={event=>event.stopPropagation()} onPointerDown={event=>event.stopPropagation()}
    onScroll={event=>{
      const node=event.currentTarget;
      follow.current=node.scrollHeight-node.scrollTop-node.clientHeight<30;
      if(virtual)setPosition({top:node.scrollTop,height:node.clientHeight});
    }}>
    {virtual ? <div className="code-source-lines" style={{height:lines.length*lineHeight,minWidth:`${width+2}ch`}}>
      <pre style={{top:start*lineHeight,lineHeight:`${lineHeight}px`}}><code>{lines.slice(start,end).join('\n')}</code></pre>
    </div> : <pre className="code-source-small"><code>{code}</code></pre>}
  </div>;
}
