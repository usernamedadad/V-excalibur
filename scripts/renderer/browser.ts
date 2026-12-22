import { exportToCanvas, restoreElements } from '@excalidraw/excalidraw';
import { NativeDesign, type SceneElement } from '../../src/lib/excalidraw/native/design';
import { NativeSceneConverter } from '../../src/lib/excalidraw/native/convert';
import { recordSchema } from '../../src/lib/excalidraw/native/protocol';
import { sceneQuality } from '../../src/lib/excalidraw/native/quality';
import { planEdits } from '../../src/lib/excalidraw/native/editPlan';
import { localLibrary } from '../../src/lib/excalidraw/library/load';

export async function replay({ prompt, elements, selectedIds, records, overview,composition,emphasis,skipPng,workbench }: {
  skipPng?:boolean; workbench?:boolean;
  composition?:import('../../src/lib/excalidraw/composition/plan').CompositionPlan; emphasis?:(string|undefined)[];
  prompt: string; elements: SceneElement[]; selectedIds: string[]; records: unknown[]; overview: boolean;
}) {
  await localLibrary();
  const design = new NativeDesign(elements, selectedIds);
  design.composition=composition;
  for (const record of records) design.accept(recordSchema.parse(record));
  const converter = new NativeSceneConverter(design, prompt, undefined, {preserveComposition: !!workbench && !elements.length});
  converter.overview = overview;
  const generated = await converter.render(true);
  if(composition) for(const element of generated){
    const match=/^nc-edge-e(\d+)(-caption)?$/.exec(element.id);
    if(!match)continue;
    const i=Number(match[1]),role=emphasis?.[i];
    element.strokeColor=role==='focus'?'#1b63b5':role==='exception'||composition.relations[i]?.kind==='event'?'#af5127':role==='support'?'#71849a':'#374b63';
    if(!match[2])element.strokeWidth=role==='focus'?2.6:1.7;
  }
  const plan = planEdits(elements, generated, selectedIds);
  const scene = elements.length ? plan.select(plan.defaults).elements : generated;
  const quality = sceneQuality(scene);
  const data = { type: 'excalidraw', version: 2, source: 'V-Excalibur', elements: scene,
    appState: { viewBackgroundColor: '#ffffff' }, files: {} };
  const restored = restoreElements(JSON.parse(JSON.stringify(scene)), null);
  const restoredQuality = sceneQuality(restored as unknown as SceneElement[]);
  const canvas = skipPng?null:await exportToCanvas({ elements: restored, files: {}, exportPadding: 28,
    appState: { exportBackground: true, viewBackgroundColor: '#ffffff' }, maxWidthOrHeight: 2048 });
  return { data, report: { ...quality, restored: restoredQuality.metrics,
    missing: restoredQuality.dangling,
    omitted: [...converter.omittedConnections], edits: elements.length ? plan.groups : undefined },
    png: canvas?.toDataURL().split(',')[1]??'' };
}

/** Keep the entire composition in place, including bound captions and nested artwork. */
export async function spotlight({elements, nodes, edges,indices}: {
  elements: SceneElement[]; nodes: string[]; edges: number[];indices?:number[];
}) {
  const ids = new Set(['_title', ...nodes, ...edges.map(i => '_edge'+i)]);
  const groups = new Set(nodes.map(id => '_group-'+id));
  indices?.forEach(i=>groups.add('nc-subject-n'+i));
  edges.forEach(i=>{ids.add('nc-edge-e'+i);ids.add('nc-edge-e'+i+'-caption');});
  const scene = elements.map(e => {
    const meta = e.customData as {autoFlowConnectorCaption?: {arrowId:string},autoFlowLibrary?:{instanceId:string}} | undefined;
    const visible = /^nc-(title|heading-|note-|g\d+$)/.test(e.id) || ids.has(e.id) || ids.has(String(e.containerId)) ||
      ids.has(String(meta?.autoFlowConnectorCaption?.arrowId)) ||
      nodes.some(id => meta?.autoFlowLibrary?.instanceId === '_icon-'+id) ||
      (Array.isArray(e.groupIds) && e.groupIds.some(id => groups.has(id)));
    return visible ? e : {...e,opacity:Math.round(Number(e.opacity ?? 100)*0.14)};
  });
  return renderSnapshot(scene,'#ffffff');
}

export async function renderSnapshot(scene:SceneElement[],viewBackgroundColor:string){
  const canvas = await exportToCanvas({elements:restoreElements(scene as never,null),files:{},exportPadding:28,
    appState:{exportBackground:true,viewBackgroundColor},maxWidthOrHeight:2048});
  return canvas.toDataURL().split(',')[1];
}
