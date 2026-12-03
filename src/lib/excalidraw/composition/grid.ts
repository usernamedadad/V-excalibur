import type {CompositionGrid} from './plan';

type Size={width:number;height:number};
/** Relative cells express alignment, not fixed pixels. Measured text, artwork
 * and nested scopes determine track sizes before any connector is routed. */
export function measureGrid(grid:CompositionGrid,size:(id:string)=>Size,gapX:number,gapY:number){
  const columns=Array.from({length:Math.max(...grid.map(c=>c.column+(c.columnSpan||1)))},()=>0);
  const rows=Array.from({length:Math.max(...grid.map(c=>c.row+(c.rowSpan||1)))},()=>0);
  function fit(axis:'width'|'height',tracks:number[],gap:number){
    const start=(c:CompositionGrid[number])=>axis==='width'?c.column:c.row;
    const span=(c:CompositionGrid[number])=>(axis==='width'?c.columnSpan:c.rowSpan)||1;
    for(const cell of [...grid].sort((a,b)=>span(a)-span(b))){
      const at=start(cell),count=span(cell),total=tracks.slice(at,at+count).reduce((n,v)=>n+v,0)+gap*(count-1);
      const extra=Math.max(0,size(cell.id)[axis]-total)/count;
      for(let i=at;i<at+count;i++)tracks[i]+=extra;
    }
  }
  fit('width',columns,gapX);fit('height',rows,gapY);
  const sum=(values:number[],gap:number)=>values.reduce((n,v)=>n+v,0)+Math.max(0,values.length-1)*gap;
  return {columns,rows,width:sum(columns,gapX),height:sum(rows,gapY)};
}

export function gridCells(grid:CompositionGrid,measured:ReturnType<typeof measureGrid>,width:number,gapX:number,gapY:number){
  const columns=measured.columns.map(v=>v+Math.max(0,width-measured.width)/measured.columns.length);
  const offset=(values:number[],index:number,gap:number)=>values.slice(0,index).reduce((n,v)=>n+v,0)+index*gap;
  return grid.map(cell=>({id:cell.id,x:offset(columns,cell.column,gapX),y:offset(measured.rows,cell.row,gapY),
    width:columns.slice(cell.column,cell.column+(cell.columnSpan||1)).reduce((n,v)=>n+v,0)+((cell.columnSpan||1)-1)*gapX}));
}
