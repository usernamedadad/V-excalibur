import type {NativeSkeleton} from './protocol';

/** Accept the one-element spelling of the reserved scene scope only when it
 * cannot denote a real declared element. Other missing references stay errors. */
export function normalizeSceneChannelScope(changes:Map<string,NativeSkeleton>,ids:ReadonlySet<string>){
  if(ids.has('scene'))return;
  for(const [id,element]of changes){
    const connection=element.connection;
    if(!connection?.channels?.some(c=>Array.isArray(c.of)&&c.of.length===1&&c.of[0]==='scene'))continue;
    changes.set(id,{...element,connection:{...connection,channels:connection.channels.map(c=>
      Array.isArray(c.of)&&c.of.length===1&&c.of[0]==='scene'?{...c,of:'scene' as const}:c)}});
  }
}
