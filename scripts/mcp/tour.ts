import { z } from 'zod';
import type { Graph } from '../../src/lib/excalidraw/library/graph';

export const focus = z.object({
  from: z.string().min(1).max(46),
  to: z.string().min(1).max(46).optional().describe('Shortest directed route. Omit for all reachable dependencies.'),
  upstream: z.boolean().optional().describe('Traverse edges in reverse.'),
}).strict();
export const slide = focus.extend({ title: z.string().trim().min(1).max(90) });

export function trace(graph: Graph, spec: z.infer<typeof focus>) {
  const {from,to,upstream} = spec;
  if (![from,...(to ? [to] : [])].every(id => graph.nodes.some(n => n.id === id))) throw Error('Unknown node');
  const queue = [from], seen = new Set(queue);
  const prev = new Map<string,{node:string,index:number}>();
  const edges:number[] = [];
  for (const node of queue) {
    graph.edges.forEach((e,index) => {
      const [a,b] = upstream ? [e.to,e.from] : [e.from,e.to];
      const next = node === a ? b : node === b && e.kind === 'both' ? a : undefined;
      if (!next) return;
      if (!edges.includes(index)) edges.push(index);
      if (seen.has(next)) return;
      seen.add(next);
      prev.set(next,{node,index});
      queue.push(next);
    });
  }
  if (!to) return {nodes:queue,edges};
  if (!seen.has(to)) throw Error('No directed path for this revision');
  const path = [to], steps:number[] = [];
  while (path[0] !== from) {
    const p = prev.get(path[0])!;
    path.unshift(p.node);
    steps.unshift(p.index);
  }
  return {nodes:path,edges:steps};
}

export function handoff(title:string, scene:unknown, slides:{title:string;png:string}[]) {
  const escape = (s:string) => s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
  return `<!doctype html><html lang="zh"><meta charset="utf-8"><meta name="viewport" content="width=device-width">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'; script-src 'unsafe-inline'">
<title>${escape(title)}</title>
<style>
*{box-sizing:border-box}body{margin:auto;color:#152c47;font:16px system-ui;height:100dvh;display:flex;flex-direction:column}
header,nav{display:flex;gap:12px;align-items:center;flex-wrap:wrap;padding:16px 4vw;background:#f3f6fa}
strong{flex:1}a{color:#234db6;text-decoration:none;font-weight:600}main{flex:1;min-height:0;overflow:auto}
img{width:100%;height:100%;object-fit:contain;cursor:zoom-in}main.zoom img{width:auto;height:auto;cursor:zoom-out}
button{font:inherit;color:inherit;padding:9px 16px;border:none;border-radius:8px;background:#fff;cursor:pointer}
button[aria-pressed=true]{background:#204ec2;color:white}nav{justify-content:center}
</style><header><strong>${escape(title)}</strong><a download="diagram.excalidraw" href="data:application/json;base64,${Buffer.from(JSON.stringify(scene)).toString('base64')}">↓ Excalidraw</a>
<a id="png" download="diagram.png" href="data:image/png;base64,${slides[0].png}">↓ PNG</a></header>
<main>${slides.map(({png},i)=>`<img ${i?'hidden':''} alt="View ${i+1}" src="data:image/png;base64,${png}">`).join('')}</main>
<nav>${slides.map((s,i)=>`<button aria-pressed="${!i}">${escape(s.title)}</button>`).join('')}</nav>
<script>
const buttons=[...document.querySelectorAll("button")],pics=[...document.images],main=document.querySelector("main");
let index=0;
buttons.forEach((button,i)=>button.onclick=()=>{
 index=i;buttons.forEach((b,j)=>{b.setAttribute("aria-pressed",i===j);pics[j].hidden=i!==j});
 document.getElementById("png").href=pics[i].src;
});
main.onclick=()=>main.classList.toggle("zoom");
onkeydown=e=>{if(["ArrowLeft","ArrowRight"].includes(e.key)){
 const b=buttons[(index+(e.key==="ArrowRight"?1:-1)+buttons.length)%buttons.length];b.click();b.focus()
}};
</script></html>`;
}
