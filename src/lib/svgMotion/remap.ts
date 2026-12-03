/** Keep the animation graph in the same namespace as imported native geometry. */
export function remapNativeMotionData(data:Record<string,unknown>,remap:(id:string)=>string){
  const effects=Array.isArray(data.vexMotion)?data.vexMotion.map(effect=>{
    if(!effect||typeof effect!=='object'||effect.type!=='path'||typeof effect.pathId!=='string')return effect;
    return {...effect,pathId:remap(effect.pathId)};
  }):undefined;
  const members=Array.isArray(data.vexMotionMembers)?data.vexMotionMembers.map(id=>typeof id==='string'?remap(id):id):undefined;
  return {...data,...effects?{vexMotion:effects}:{},...members?{vexMotionMembers:members}:{}};
}
