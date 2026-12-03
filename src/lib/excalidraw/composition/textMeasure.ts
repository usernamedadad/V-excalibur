/** Wrap with the same font measurement used to render the native text. Keep
 * words together when possible and allow CJK labels to wrap by character. */
export function wrapMeasuredText(text:string,limit:number,width:(value:string)=>number){
 if(!Number.isFinite(limit)||limit<=0)return text;
 return text.split('\n').map(paragraph=>{
  const lines:string[]=[];let line='';
  const tokens=paragraph.match(/[a-zA-Z0-9_./#+@-]+|\s+|./gu)||[];
  for(const token of tokens){
   if(width(line+token)<=limit){line+=token;continue;}
   if(line.trim()){lines.push(line.trimEnd());line='';}
   const value=token.trimStart();
   for(const character of value){
    if(line&&width(line+character)>limit){lines.push(line);line='';}
    line+=character;
   }
  }
  lines.push(line.trimEnd());return lines.join('\n');
 }).join('\n');
}
