/** Screen edges in scene coordinates. A first title can be much smaller than
 * the eventual drawing; do not leave later streamed objects below the view. */
export function previewFitsViewport(bounds:readonly number[],state:{width:number;height:number;scrollX:number;scrollY:number;zoom:{value:number}}){
  const zoom=state.zoom.value;
  if(!(zoom>0)||!bounds.every(Number.isFinite))return true;
  const left=-state.scrollX+20/zoom,top=-state.scrollY+64/zoom;
  const right=-state.scrollX+(state.width-20)/zoom,bottom=-state.scrollY+(state.height-50)/zoom;
  return bounds[0]>=left&&bounds[1]>=top&&bounds[2]<=right&&bounds[3]<=bottom;
}
