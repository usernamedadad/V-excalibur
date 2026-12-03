import {LibraryBig,Search,LoaderCircle,Check,AlertCircle} from 'lucide-react';
import type {LibraryActivity as Activity} from '@/lib/shared/libraryActivity';
import './LibraryActivity.css';

export default function LibraryActivity({value,en=false,pending=false}:{value:Activity;en?:boolean;pending?:boolean}){
 const running=value.calls.some(call=>call.state==='running');
 if(!value.calls.length&&!value.used.length)return null;
 return <details className="library-activity" data-library-activity>
  <summary>{running?<LoaderCircle size={13} className="animate-spin"/>:<LibraryBig size={13}/>}
   <span>{running?(en?'Searching the library…':'正在查询素材库…'):value.used.length?(en?`Used ${value.used.length} library items`:`已使用 ${value.used.length} 项素材`):(en?'Library queried':'已查询素材库')}</span>
  </summary>
  <div className="library-activity-body">
   {value.calls.map(call=><div key={call.id} className="library-activity-call">
    <div>{call.state==='running'?<LoaderCircle size={12} className="animate-spin"/>:call.state==='complete'?<Check size={12}/>:<AlertCircle size={12}/>}<span>{call.tool==='search_library'?(en?'Search library':'查找素材'):(en?'Inspect items':'查看素材')}{call.queries.length?`：${call.queries.join('、')}`:''}</span></div>
    <p>{call.state==='running'?(en?'Searching…':'查询中…'):call.state==='error'?(en?'Query failed':'查询失败'):call.state==='cancelled'?(en?'Cancelled':'已取消'):call.matches.length?(en?`Found ${call.matches.length}: `:`找到 ${call.matches.length} 项：`)+call.matches.slice(0,6).map(item=>item.name).join('、')+(call.matches.length>6?'…':''):(en?'No matching items':'未找到匹配素材')}</p>
   </div>)}
   {value.used.length>0?<div className="library-activity-used"><Search size={12}/><span>{en?'Used in this drawing: ':'本次实际使用：'}{value.used.map(item=>item.name).join('、')}</span></div>:!running&&!pending&&<p>{en?'No library item was used in this result.':'本次结果未使用库中素材。'}</p>}
  </div>
 </details>;
}
