import type {CompositionPlan} from './plan';

export type CompositionStyle={strokeColor:string;backgroundColor:string;textColor:string};
const colours=['#3976b8','#258276','#a97821','#8163b0','#b65a72'];
function rgb(value:string){
 const hex=value.replace(/^#([a-f\d])([a-f\d])([a-f\d])$/i,'#$1$1$2$2$3$3');
 return /^#[a-f\d]{6}$/i.test(hex)?[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)):null;
}
export function paleColour(value:string,white=.94){
 const channels=rgb(value);return channels?'#'+channels.map(v=>Math.round(v+(255-v)*white).toString(16).padStart(2,'0')).join(''):'#f5f7fa';
}
function accentFromFill(value:string|undefined){
 const channels=value&&rgb(value);if(!channels)return;
 const low=Math.min(...channels),range=Math.max(...channels)-low;
 if(low<180||range<6)return;
 return '#'+channels.map(v=>Math.round(70+(v-low)*70/range).toString(16).padStart(2,'0')).join('');
}
/** Scope colours are inherited by peers and owned resources. Explicit styles
 * remain authoritative, including a white or transparent background. */
export function compositionStyles(plan:CompositionPlan){
 const result=new Map<string,CompositionStyle>(),groups=new Map(plan.groups.map(g=>[g.id,g]));
 const subjects=new Map(plan.subjects.map(s=>[s.id,s])),base=rgb(plan.accent);
 const monochrome=base&&Math.max(...base)-Math.min(...base)<24;
 let index=0;
 function visit(id:string,inherited:string){
  const group=groups.get(id),subject=subjects.get(id),item=group||subject;if(!item)return;
  const fallback=group?.role==='scope'?(monochrome?plan.accent:[plan.accent,...colours.slice(1)][index++%colours.length]):inherited;
  const stroke=item.style?.strokeColor||(monochrome?undefined:accentFromFill(item.style?.backgroundColor))||fallback;
  const style={strokeColor:stroke,textColor:item.style?.textColor||plan.ink,
   backgroundColor:item.style?.backgroundColor??(group?(group.appearance==='tint'?paleColour(stroke):'transparent')
    :subject?.presentation==='card'||subject?.presentation==='bar'?paleColour(item.style?.strokeColor||stroke,.95):'transparent')};
  result.set(id,style);
  group?.children.forEach(child=>visit(child,style.strokeColor));
  if(subject)plan.subjects.filter(s=>s.ownerId===id).forEach(child=>visit(child.id,style.strokeColor));
 }
 plan.roots.forEach(id=>visit(id,plan.accent));return result;
}
