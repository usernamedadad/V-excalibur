"use client";
import DemoVideo from '@/components/DemoVideo';
import {useRef,useState} from 'react';

const chapters=[
 {time:1.8,title:['AI 起稿','AI drafting']},
 {time:14,title:['AI 局部修改','AI editing']},
 {time:23.5,title:['风格切换','Change style']},
 {time:28.95,title:['流向演示','Flow playback']},
];
export default function ProductTour({en}:{en:boolean}){
 const ref=useRef<HTMLVideoElement>(null);
 const [time,setTime]=useState(0),lang=en?1:0;
 const index=time>=35.5?-1:chapters.findLastIndex(chapter=>time>=chapter.time);
 const select=(seconds:number)=>{
  const video=ref.current;if(!video)return;
  video.currentTime=seconds;setTime(seconds);void video.play().catch(()=>{});
 };
 return <div role="group" className="product-tour" aria-label={en?'Product walkthrough':'功能演示'}>
  <div className="product-tour-screen"><DemoVideo film="overview" en={en} ref={ref} preload="metadata" onTimeUpdate={event=>setTime(event.currentTarget.currentTime)}/></div>
  <div className="product-tour-chapters" role="group" aria-label={en?'Choose chapter':'选择演示章节'}>
   {chapters.map((item,i)=><button type="button" id={['tour-start','tour-edit','tour-style','tour-flow'][i]} key={item.time} className="workbench-button" aria-pressed={index===i} onClick={()=>select(item.time)}>{item.title[lang]}</button>)}
  </div>
 </div>;
}
