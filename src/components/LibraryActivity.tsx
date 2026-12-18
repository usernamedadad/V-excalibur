import {LibraryBig,Search,LoaderCircle} from 'lucide-react';
import type {LibraryActivity as Activity} from '@/lib/shared/libraryActivity';
import './LibraryActivity.css';

export default function LibraryActivity({value,en=false,pending=false}:{value:Activity;en?:boolean;pending?:boolean}){
 const running=value.calls.some(call=>call.state==='running');
 if(running || (pending&&value.calls.length&&!value.used.length))return <p role="status" className="library-activity flex items-center gap-2">
   <LoaderCircle size={13} className="animate-spin"/>{en?'Matching artwork…':'正在匹配素材…'}
 </p>;
 if(!value.used.length)return null;
 return <details className="library-activity" data-library-activity>
   <summary><LibraryBig size={13}/>{en?`Artwork used (${value.used.length})`:`已使用 ${value.used.length} 项素材`}</summary>
   <div className="library-activity-body"><div className="library-activity-used">
     <Search size={12}/><span>{value.used.map(item=>item.name).join(en?', ':'、')}</span>
   </div></div>
 </details>;
}
