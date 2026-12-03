import {normalizeLibraryName as norm} from './metadata';
import {matchesLibraryTerm} from './matchTerm';

// A rendering qualifier does not change an object's identity. A substantive
// trailing noun does: user database is a database, not a user picture.
const finish=/^(?:(?:icon|symbol|outline|drawing|sketch|illustration|glyph|shape|silhouette|cylinder|card|panel|appliance|device)|(?:图标|图形|符号|轮廓|外形|圆柱|卡片|面板|设备))*$/;
export function matchesSubjectQuery(query:string,term:string){
  const t=norm(term),q=norm(query);
  if(!t||!matchesLibraryTerm(query,t))return false;
  return finish.test(q.slice(q.lastIndexOf(t)+t.length));
}
