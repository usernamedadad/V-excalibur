import { z } from 'zod';

// All strokes are local to the subject. Only the composition renderer places
// them on the canvas, so an illustration can be reused in either orientation.
const coord = z.number().min(-200).max(300);
const color = z.string().regex(/^(transparent|#[0-9a-fA-F]{6})$/);
const size = z.number().positive().max(300);
export const stroke = z.object({
  type:z.enum(['ellipse','rectangle','diamond','line']), x:coord,y:coord,
  width:size.optional(),height:size.optional(),
  points:z.array(z.array(coord).length(2)).min(2).max(64).optional(),
  strokeColor:color.optional(),backgroundColor:color.optional(),
  fillStyle:z.enum(['solid','hachure','cross-hatch']).optional(),
  strokeWidth:z.number().min(.5).max(5).optional(),
}).strict().refine(s=>s.type==='line'?s.points?.[0][0]===0 && s.points[0][1]===0:
  !!(s.width && s.height && !s.points),'Use positive dimensions or relative line points starting at [0,0].')
  .refine(s=>{
    const inside=(x:number,y:number)=>x>=0&&x<=100&&y>=0&&y<=80;
    return inside(s.x,s.y)&&(s.type==='line'
      ? s.points?.some(([x,y])=>x!==0||y!==0)&&s.points.every(([x,y])=>inside(s.x+x,s.y+y))
      : inside(s.x+(s.width??0),s.y+(s.height??0)));
  },'Keep all drawing points inside 100 × 80.');
export const motif = z.enum(['person','cloud','server','database','browser','document','queue',
  'ai','terminal','folder','phone','check','search','gear','mail','decision','clock','coins','model','picture','desktop','download']);
const roles:Record<string,z.infer<typeof motif>>={
  'End user':'person','User profile':'person','User group':'person','Customer support':'person',
  'Cloud platform':'cloud','Public internet':'cloud','Application server':'server','Backend service':'server',
  'Compute node':'server','Relational database':'database','Database backup':'database','Data warehouse':'database',
  'Web application':'browser','Desktop client':'desktop','Image asset':'picture','File download':'download','Document':'document','Source file':'document',
  'Message queue':'queue','Message broker':'queue','Retry queue':'queue','AI agent':'ai','Language model':'model',
  'Command line':'terminal','File storage':'folder','Object storage':'folder','Mobile client':'phone',
  'Identity verification':'check','Test runner':'check','Search engine':'search','Document retrieval':'search',
  'Workflow engine':'gear','Background worker':'gear','Email service':'mail','Scheduled job':'clock','Digital wallet':'coins',
};
export function roleMotif(name:string) { return roles[name]; }

export function sketch(kind:z.infer<typeof motif>, accent:string, wash:string) {
  const ink='#25344a',sun='#ffce67',paper='#ffffff';
  const parts:z.infer<typeof stroke>[]=[];
  function box(x:number,y:number,width:number,height:number,backgroundColor=paper,type:'rectangle'|'ellipse'|'diamond'='rectangle',strokeColor=ink){
    parts.push({type,x,y,width,height,backgroundColor,strokeColor});
  }
  const oval=(x:number,y:number,w:number,h:number,c=paper,s=ink)=>box(x,y,w,h,c,'ellipse',s);
  function line(...p:number[]){
    const [x,y]=p;
    parts.push({type:'line',x,y,points:Array.from({length:p.length/2},(_,i)=>[p[2*i]-x,p[2*i+1]-y])});
  }
  const paint=(c:string)=>Object.assign(parts.at(-1)!,{backgroundColor:c});
  const pen=(c:string,w=3)=>Object.assign(parts.at(-1)!,{strokeColor:c,strokeWidth:w});
  const tick=()=>{line(34,43,47,56,72,24);pen(accent,4);};
  switch(kind){
    case 'person':
      line(17,78,20,61,32,51,46,48,64,49,79,56,87,78,17,78);paint(wash);
      oval(32,5,40,45,'#ffe2ba');line(32,23,36,9,51,4,68,10,72,20,59,15,51,21,32,23);paint(ink);
      oval(43,26,2,3,ink);oval(59,26,2,3,ink);line(47,38,54,40,60,36);line(35,60,35,77);line(71,60,71,77);break;
    case 'download':case 'cloud':
      line(20,67,8,62,3,49,7,35,19,30,23,20,35,11,50,9,65,16,71,28,83,25,95,32,100,45,96,59,84,67,20,67);
      paint(wash);
      if(kind==='download'){line(35,62,50,78,65,62);pen(accent);line(50,33,50,76);pen(accent);}
      else{for(const x of [34,51,68])oval(x,40,5,5,accent,accent);}break;
    case 'model':
      line(24,13,54,4,83,18,94,45,75,70,47,78,20,62,10,37,24,13);paint(wash);
      line(24,19,48,40,24,61);line(48,40,77,22,77,58,48,40);
      line(48,40,48,11);line(48,40,49,70);
      for(const [x,y] of [[24,19],[24,61],[48,11],[49,70],[77,22],[77,58]])oval(x-4,y-4,8,8);
      oval(39,31,18,18,sun);break;
    case 'desktop':
      box(43,56,18,17,wash);line(29,75,76,75);pen(ink,3);
      box(4,3,96,58,wash);box(10,9,84,44);line(27,43,41,20,57,38,76,18);pen(accent);break;
    case 'picture':
      box(10,9,89,69,sun);box(3,2,89,69,paper);oval(56,11,17,17,sun);
      line(4,55,30,25,53,51,70,35,92,56,92,71,4,71,4,55);paint(wash);break;
    case 'server':
      for(const y of [7,32,57]){box(12,y,78,21,y===7?wash:paper);oval(20,y+7,7,7,sun);line(52,y+10,79,y+10);pen(accent);}
      break;
    case 'coins':
      for(const y of [60,48,36]){
        line(6,y,6,y+10,14,y+14,53,y+14,63,y+10,63,y,6,y);paint(sun);
        oval(6,y-5,57,11,'#fff0b7');
      }
      oval(38,5,59,59,sun);oval(45,12,45,45,'#ffec9f',accent);
      line(67,17,72,28,84,29,75,38,77,50,67,44,57,50,59,38,50,29,62,28,67,17);paint(sun);break;
    case 'database':
      for(const y of [50,30,10]){
        line(17,y,17,y+19,27,y+26,53,y+29,78,y+26,88,y+19,88,y,17,y);paint(wash);
        oval(17,y-8,71,18,paper);
        line(27,y+13,27,y+19);pen(accent);
      }break;
    case 'terminal':case 'browser':
      box(10,14,90,65,wash,'rectangle',accent);box(4,6,90,65,kind==='browser'?paper:ink);box(4,6,90,14,wash);
      for(const x of [11,19,27])oval(x,11,4,4,x===11?sun:accent);
      if(kind==='browser'){box(13,30,24,31,wash);for(const y of [32,44,56]){line(48,y,82,y);pen(y===32?accent:ink,2);}}
      else{line(20,34,33,45,20,55);pen(sun);line(42,56,64,56);pen(paper);}break;
    case 'check':oval(16,5,72,72,wash);tick();break;
    case 'document':
      box(30,9,54,72,wash);line(21,3,61,3,76,19,76,74,21,74,21,3);paint(paper);line(61,3,61,20,76,20);paint(sun);
      for(const y of [29,42,55]){line(32,y,y===55?52:64,y);pen(y===29?accent:ink,2);}break;
    case 'phone':
      box(30,3,46,80,wash);box(34,13,38,57);line(48,8,59,8);oval(51,74,4,4,ink);oval(43,30,20,20,sun);break;
    case 'queue':
      for(const x of [3,38,73])box(x,26,28,33,x===38?sun:wash);
      line(1,17,104,17);line(1,68,104,68);break;
    case 'folder':
      line(9,72,9,10,38,10,47,19,92,19,92,72,9,72);paint(sun);box(18,25,63,39);
      line(9,72,21,35,102,35,90,72,9,72);paint(wash);break;
    case 'ai':
      line(51,10,51,25);oval(46,3,10,10,sun);box(5,36,94,21,accent);box(12,22,80,51,wash);
      for(const x of [31,63])oval(x,36,9,12,ink);line(42,58,52,62,63,58);break;
    case 'search':oval(12,5,55,55,wash);oval(20,13,39,39);line(60,51,87,77);pen(ink,5);line(30,30,36,23,43,22);pen(accent);break;
    case 'gear':
      for(let i=0;i<8;i++){const x=Math.cos(i*Math.PI/4),y=Math.sin(i*Math.PI/4);line(52+x*26,42+y*26,52+x*37,42+y*37);pen(ink,5);}
      oval(23,13,58,58,wash);oval(41,31,22,22);break;
    case 'mail':box(5,13,93,58,wash);line(5,71,49,32,98,71);paint(paper);line(5,13,52,51,98,13,5,13);paint(wash);break;
    case 'clock':oval(14,4,76,76,wash);oval(21,11,62,62);line(52,20,52,43,69,54);pen(accent);break;
    case 'decision':box(7,2,90,80,wash,'diamond');line(44,32,48,26,57,26,61,32,52,43,52,48);oval(51,55,3,3,ink);
  }
  return parts;
}
