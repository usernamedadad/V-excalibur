"use client";
import {useRef,useState} from 'react';

const chapters=[
 {time:2.2,title:['AI 起稿','AI drafting']},
 {time:13.2,title:['AI 局部修改','AI editing']},
 {time:21.2,title:['风格切换','Change style']},
 {time:29.2,title:['流向演示','Flow playback']},
];
export default function ProductTour({en}:{en:boolean}){
 const ref=useRef<HTMLVideoElement>(null);
 const [time,setTime]=useState(0),lang=en?1:0;
 const index=chapters.findLastIndex(chapter=>time>=chapter.time);
 const select=(seconds:number)=>{
  const video=ref.current;if(!video)return;
  video.currentTime=seconds;setTime(seconds);void video.play().catch(()=>{});
 };
 return <section className="product-tour" aria-label={en?'Product walkthrough':'功能演示'}>
  <div className="product-tour-heading"><h3>{en?'Product demo':'功能演示'}</h3></div>
  <div className="product-tour-screen"><video ref={ref} src="/showcase/product-demo.mp4" poster="/showcase/product-demo.jpg" controls playsInline preload="metadata" onTimeUpdate={event=>setTime(event.currentTarget.currentTime)} aria-label={en?'Product demonstration':'功能演示'}>
   <track kind="subtitles" src="/showcase/product-demo.en.vtt" srcLang="en" label="English" default={en}/>
  </video></div>
  <div className="product-tour-chapters" role="group" aria-label={en?'Choose chapter':'选择演示章节'}>
   {chapters.map((item,i)=><button type="button" key={item.time} className="workbench-button" aria-pressed={index===i} onClick={()=>select(item.time)}>{item.title[lang]}</button>)}
  </div>
 </section>;
}
