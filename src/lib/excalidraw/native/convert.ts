"use client";
import type { ExcalidrawElementSkeleton } from "@excalidraw/excalidraw/data/transform";
import { loadSkeletonFonts } from "@/lib/converter/loadSkeletonFonts";
import { NativeDesign, type SceneElement } from "./design";
import {elementContent} from './elementContent';
import {NativeCompositionRenderer} from '../composition/render';
import { restoreRegionPorts } from './regionPorts';
import { reconcileEndpoints } from "./endpoints";
import { instantiateLibrary } from "../library/instantiate";
import { placeLibraryCaptions } from "../library/captionPlacement";
import { convertibleBindings, convertWithFrames } from './skeletonBindings';
import { followBoundArrows } from './followBindings';
import { routeNativeArrows, separateDraftBranches } from './localRouting';
import { observeNativeConversion } from './observation';
import { insertLibraryParts } from './libraryOrder';
import { resolveConnection } from './connection';
import { fitNativeTextFrames } from './textFrames';
import { coordinateSequenceSpace, clearSequenceGuides, restoreMessageRows } from './sequenceSpace';
import { fitNativeLayout } from './layoutConstraints';
import { coordinateNativePorts } from './portRouting';
import { coordinateSubjectCaptions } from './subjectCaptions';
import { fitSubjectContents } from './subjectContents';
import { preservesExactRelations } from './regionRelations';
import { separateRegionSideCards, spaceConnectedRegions } from './regionSpacing';
import { nativeTextFont } from './typography';
import type { NativeLineStyle } from './drawingStyle';
import { layoutSubjectCards } from './subjectLayout';
import { hasLibraryBusinessCaption } from './libraryCaptionOwnership';
import { ownedPaintOrder } from './ownedPaintOrder';
import { coordinateArrowLabels } from './coordinateArrowLabels';
import { detachSideArrowCaptions, followSideArrowCaptions } from './sideArrowCaptions';
import { layoutCardContents } from './cardContentLayout';
import { alignGraphTitle, fitTitleDecorations, fitPanelHeadings } from './titleDecoration';
import { ensureNativeTextContrast } from './textContrast';
import { deduplicateOwnedLabels } from './ownedLabelDedup';
import { layoutNativeMindmap, type MindmapLayoutState } from './mindmapLayout';
import { separateFieldTables } from './fieldTableLayout';
import { reserveCaptionSpace } from './draftSpacing';
import {pinsRouting,refineDraftCorridors} from './draftRoutePolicy';
import {storeNativeMotion} from '@/lib/svgMotion/native';
import {encloseLibraryCaptions,refreshCaptionConnections} from './librarySubjectBounds';
import {placeNewConnectedSubjects} from './newSubjectPlacement';

/** Keep the AI composition; final routing may avoid a measured obstruction locally. */
export class NativeSceneConverter {
  overview = false;
  private compositionRenderer?:NativeCompositionRenderer;
  readonly omittedConnections = new Set<string>();
  private seed = new Map<string, SceneElement>();
  private content = new Map<string, string>();
  private libraryInstances = new Map<string, Promise<SceneElement[]>>();
  private textFrameMeasurements = new Map<string, SceneElement | undefined>();
  private cardTextMeasurements = new Map<string, Pick<SceneElement, 'text' | 'width' | 'height'>>();
  private mindmapLayout: MindmapLayoutState = { branchSides: new Map() };
  constructor(readonly design: NativeDesign, private readonly intentPrompt = '', private readonly drawingLineStyle?: NativeLineStyle,
    private readonly options: { preserveComposition?: boolean } = {}) {}
  async render(final = false): Promise<SceneElement[]> {
    const design=this.design.snapshot();
    if (final) design.assertComplete();
    if(design.composition&&!design.base.size){
      this.compositionRenderer??=new NativeCompositionRenderer();
      return this.compositionRenderer.render(design.composition,design.changes.values(),final);
    }
    const { convertToExcalidrawElements, FONT_FAMILY, restoreElements, getCommonBounds } = await import("@excalidraw/excalidraw");
    // Style defaults are for fresh scenes only; unrelated native edits keep saved strokes.
    const lineStyle = design.base.size ? undefined : this.drawingLineStyle;
    const denseSchema = !design.base.size && /\bER\b|实体关系|类图|\bclass diagram\b/i.test(this.intentPrompt || design.title);
    const isDenseFieldText = (text: Parameters<typeof nativeTextFont>[0]) => {
      const value = String(text.text || '');
      return denseSchema && /\n/.test(value)
        && /\b(?:PK|FK|VARCHAR|INT|BIGINT|TEXT|UUID|DATETIME|DECIMAL|BOOLEAN|STRING|NUMBER|CHAR|DATE|FLOAT)\b|[+#-]\s*\w+\s*[:(]/i.test(value);
    };
    const textFont = (text: Parameters<typeof nativeTextFont>[0]) =>
      lineStyle === 'plain' ? FONT_FAMILY.Helvetica
        : lineStyle !== 'handdrawn' && isDenseFieldText(text) ? FONT_FAMILY.Nunito
        : lineStyle === 'handdrawn' || lineStyle === 'default' ? FONT_FAMILY.Excalifont
        : nativeTextFont(text);
    const roughness = (change: {type: string; roughness?: number}, previous?: SceneElement) => {
      const authored = change.roughness ?? previous?.roughness ?? 1;
      if (!['rectangle', 'ellipse', 'diamond', 'line', 'arrow'].includes(change.type)) return authored;
      return lineStyle === 'plain' ? 0 : lineStyle === 'handdrawn' ? Math.max(1, Number(authored)) : authored;
    };
    const ids = design.ids();
    const source: Record<string, unknown>[] = [...design.base.values()]
      .filter(element => ids.has(element.id)).map(element => structuredClone(element));
    const emitted = new Set<string>();
    const libraryParts:SceneElement[]=[];
    const boundLabelStyles = new Map<string, Record<string, unknown>>();
    const labelOnlyHosts = new Set<string>();
    let changes = [...design.changes.values()].filter(element => ids.has(element.id) && design.ready(element)).map(element=>
      element.label && !ids.has(design.labelId(element.id)) ? {...element,label:undefined} : element);
    const linkedAssets = changes.some(e => e.type === 'library') && changes.filter(e => e.connection).length >= 2;
    const graph = changes.filter(e => e.connection).length >= 3;
    const preserve = !design.base.size && this.options.preserveComposition;
    const refineCorridors = !design.base.size && refineDraftCorridors(this.intentPrompt || design.title, linkedAssets || graph);
    if (final && refineCorridors && !/固定位置|原位|坐标|fixed positions|coordinates/i.test(this.intentPrompt)) {
      await loadSkeletonFonts(changes.filter(e=>e.connection && e.label).map(e=>
        ({...e, label: {...e.label!, fontFamily: textFont(e.label!)}})), FONT_FAMILY);
      changes = reserveCaptionSpace(changes, label => convertToExcalidrawElements([
        { ...label, type: 'text', x: 0, y: 0, fontFamily: textFont(label) }
      ])[0].width);
    }
    if (final && !design.base.size && changes.some(e=>e.contentSlots) && !/字号|font size|坐标|coordinates/i.test(this.intentPrompt)) {
      await loadSkeletonFonts(changes.filter(e=>e.type==='text').map(e=>({...e,fontFamily:textFont(e)})),FONT_FAMILY);
      changes=fitPanelHeadings(changes,(text,fontSize)=>convertToExcalidrawElements([
        {type:'text',x:0,y:0,text,fontSize,fontFamily:lineStyle === 'plain' ? FONT_FAMILY.Helvetica : FONT_FAMILY.Excalifont}
      ])[0].width);
    }
    changes.push(...followBoundArrows(design.base, changes).filter(e=>ids.has(e.id)));
    const positioned = new Map(changes.map(e=>[e.id,e]));
    const structuredTextIds = new Set(changes.flatMap(change => change.contentSlots
      ? [change.contentSlots.title, change.contentSlots.body, change.contentSlots.footer].filter(Boolean) : []));
    const captionIds = new Set(changes.filter(change => {
      if (structuredTextIds.has(change.id)) return false;
      const previous = design.base.get(change.id);
      return change.type === "text" && (!previous || ["x", "y", "width", "height", "text", "fontSize"].some(field =>
        change[field as keyof typeof change] !== undefined && change[field as keyof typeof change] !== previous[field]));
    }).map(change => change.id));
    for (const change of changes) {
      // Measure subjects before deriving paths. Forward references can arrive
      // later; scene-wide corridors wait for finish so their bounds are final.
      if (change.connection) {
        const index = source.findIndex(element => element.id === change.id);
        if (index >= 0) source.splice(index, 1);
        const labelIndex = source.findIndex(element => element.id === design.labelId(change.id));
        if (labelIndex >= 0) source.splice(labelIndex, 1);
        continue;
      }
      if (change.type === "library") {
        const businessCaption=hasLibraryBusinessCaption(change,changes);
        const owner = changes.find(e => e.contentLayout && e.children?.includes(change.id));
        const captionText = owner?.label?.text;
        const iconSlot = !design.base.size && owner?.contentLayout === 'icon-top' && owner.children?.length === 1 &&
          owner.height && owner.width && change.width && change.height && Math.max(change.width,change.height) <= 112 &&
          !/尺寸|像素|大小|原样|exact size|\d+\s*px/i.test(this.intentPrompt)
          ? Math.min(80,owner.height*.53,owner.width*.6,Math.max(change.width,change.height)*1.12) : undefined;
        const options = {businessCaption,captionText,iconSlot};
        const key = JSON.stringify([change,options]);
        if(!this.libraryInstances.has(key))this.libraryInstances.set(key,instantiateLibrary(change,options));
        const [anchor,...parts]=structuredClone(await this.libraryInstances.get(key)!);
        parts.forEach(element=>{delete element.index;});
        source.push(anchor);libraryParts.push(...parts);
        [anchor,...parts].forEach(element=>emitted.add(element.id));
        continue;
      }
      const previous = design.base.get(change.id);
      if (change.label) {
        const labelIndex = source.findIndex(element => element.id === design.labelId(change.id));
        if (labelIndex >= 0) source.splice(labelIndex, 1);
      }
      const { contentSlots: unusedSlots, ...drawable } = change; void unusedSlots;
      const value = { ...previous, ...drawable, fontFamily: textFont({ ...previous, ...change }), roughness: roughness(change, previous),
        // Explicit null unbinds; an omitted endpoint preserves its existing binding.
        ...(change.start === null ? { start: undefined, startBinding: null } : {}),
        ...(change.end === null ? { end: undefined, endBinding: null } : {}),
        ...(change.type === "text" ? { originalText: change.text } : {}),
        ...(change.label ? { label: { ...change.label, id: design.labelId(change.id), fontFamily: textFont(change.label) } } : {}) };
      const index = source.findIndex(element => element.id === change.id);
      if (index >= 0) source[index] = value; else source.push(value);
      emitted.add(change.id);
      if (change.label) emitted.add(design.labelId(change.id));
    }
    // Existing native labels are owned by their containers. Reflow resized/moved
    // cards through the official label path instead of converting their text as
    // an independent centered anchor (which subtracts its width a second time).
    for (const host of [...source]) {
      const previous = design.base.get(String(host.id));
      if (!previous || host.label || host.type === "text") continue;
      const labelId = design.labelId(String(host.id));
      const resized = emitted.has(String(host.id)) && ["x", "y", "width", "height", "angle", "points"]
        .some(field => JSON.stringify(host[field]) !== JSON.stringify(previous[field]));
      if (!resized && !emitted.has(labelId)) continue;
      const index = source.findIndex(element => element.id === labelId && element.containerId === host.id);
      if (index < 0) continue;
      const text = source[index];
      host.label = { id: labelId, text: text.originalText ?? text.text, fontFamily: textFont(text),
        ...Object.fromEntries(["fontSize", "textAlign", "verticalAlign"].filter(field => text[field] !== undefined)
          .map(field => [field, text[field]])) };
      boundLabelStyles.set(labelId, Object.fromEntries(["strokeColor", "opacity", "groupIds"]
        .filter(field => text[field] !== undefined).map(field => [field, text[field]])));
      source.splice(index, 1);
      emitted.add(labelId);
      if (!emitted.has(String(host.id))) labelOnlyHosts.add(String(host.id));
    }
    // Initialize the official font registry before synchronous text measurement.
    convertToExcalidrawElements([{ type: "text", x: 0, y: 0, text: "Aa中文", fontFamily: 5 },
      { type: 'text', x: 0, y: 0, text: 'RAG', fontFamily: 7 }]);
    await loadSkeletonFonts([...source, ...changes.filter(change => change.connection).map(change =>
      change.label ? {...change, label: {...change.label, fontFamily: textFont(change.label)}} : change)], FONT_FAMILY);
    const convertSource = () => convertWithFrames(convertibleBindings(source, !final), skeletons =>
      convertToExcalidrawElements(skeletons as ExcalidrawElementSkeleton[], { regenerateIds: false }) as unknown as SceneElement[]);
    let converted = convertSource();
    converted = this.restoreFreeTextBounds(converted,design,positioned);
    const fitTextFrames = (elements: SceneElement[]) => design.base.size ? elements : fitNativeTextFrames(elements, changes,
      candidate => restoreElements([candidate] as never, null, { repairBindings: true, refreshDimensions: true })[0] as unknown as SceneElement,
      this.textFrameMeasurements);
    converted = fitTextFrames(converted);
    if (libraryParts.length) converted=restoreElements(insertLibraryParts(converted,libraryParts) as never,null) as unknown as SceneElement[];
    observeNativeConversion("measured", converted, final);
    const measureBounds = (element: SceneElement) => getCommonBounds([element as never]);
    converted = placeLibraryCaptions(converted, captionIds, measureBounds);
    const measureCardText = (element: SceneElement, width: number): SceneElement => {
      const key = JSON.stringify([element.originalText ?? element.text, element.fontSize, element.fontFamily, element.lineHeight, width]);
      if (!this.cardTextMeasurements.has(key)) {
        const fitted = restoreElements([{ ...element, width, autoResize: false }] as never, null,
          { repairBindings: true, refreshDimensions: true })[0] as unknown as SceneElement;
        this.cardTextMeasurements.set(key, { text: fitted.text, width: fitted.width, height: fitted.height });
      }
      return { ...element, ...this.cardTextMeasurements.get(key)! };
    };
    const fitLayout = (elements: SceneElement[]) => {
      // Explicit changed card interiors also apply to edits and automatic
      // repairs based on a streamed draft. Do not infer/reflow other content.
      const unique = design.base.size ? elements : deduplicateOwnedLabels(elements, changes);
      const arranged = layoutSubjectCards(unique, changes);
      if (!design.base.size) {
        const mindmap = layoutNativeMindmap(arranged, changes, this.intentPrompt || design.title, measureCardText,
          { partial: !final, state: this.mindmapLayout, preserveComposition: this.options.preserveComposition });
        if (mindmap !== arranged) return mindmap;
      }
      if (design.base.size) return placeNewConnectedSubjects(arranged,changes,new Set(design.base.keys()),measureBounds);
      const intent = this.intentPrompt || design.title, exact = preservesExactRelations(intent);
      // Explicit card interiors do not change a flow's topology or impose a
      // peer grid. Honor that authored contract in formal flows as well.
      const content = !exact ? fitSubjectContents(arranged, changes) : arranged;
      const captions = !exact ? coordinateSubjectCaptions(content) : content;
      const composed = layoutCardContents(captions, changes, measureCardText, measureBounds,
        (text, line) => convertToExcalidrawElements([{type:'text',x:0,y:0,text:line,fontSize:Number(text.fontSize),
          fontFamily:Number(text.fontFamily)}] as ExcalidrawElementSkeleton[])[0]?.width ?? Infinity, preserve);
      const measured = fitNativeLayout(composed, changes, measureBounds);
      const fields = separateFieldTables(measured, changes, intent);
      const contained = !exact ? separateRegionSideCards(fields, changes, measureBounds) : fields;
      return this.overview ? spaceConnectedRegions(contained, changes, measureBounds, intent) : contained;
    };
    converted = fitLayout(converted);
    // Use measured target bounds, including text and label-expanded cards.
    const targets = new Map(converted.map(element => [element.id, element]));
    let corrected = false;
    for (const change of changes.filter(change => change.connection)) {
      const { connection, ...styles } = change;
      const previous = design.base.get(change.id);
      // Preview subjects may still be waiting for their children. Their IDs
      // exist in the design before measured geometry is available. Defer such
      // paths instead of aborting the stream; finish still validates strictly.
      let geometry: ReturnType<typeof resolveConnection>;
      try { geometry = resolveConnection(change.id, connection!, converted); }
      catch {
        // Never abort the entire diagram over one unresolvable connector; omit only this edge.
        if (final) this.omittedConnections.add(change.id);
        continue;
      }
      const value: Record<string, unknown> = { ...previous, ...styles,
        ...geometry, angle: 0, roundness: null, elbowed: false,
        fontFamily: 5, roughness: roughness(change, previous),
        ...(change.label ? { label: { ...change.label, id: design.labelId(change.id), fontFamily: textFont(change.label) } } : {}) };
      delete value.width; delete value.height;
      source.push(value); emitted.add(change.id);
      if (change.label) emitted.add(design.labelId(change.id));
      corrected = true;
    }
    changes.forEach(change => {
      const value = reconcileEndpoints(change, targets, !design.base.size);
      if (value === change) return;
      const index = source.findIndex(element => element.id === change.id);
      source[index] = { ...source[index], x: value.x, y: value.y, points: value.points, start: value.start, end: value.end };
      corrected = true;
    });
    if (corrected) {
      converted = convertSource();
      converted = this.restoreFreeTextBounds(converted,design,positioned);
      converted = fitTextFrames(converted);
      if (libraryParts.length) converted=restoreElements(insertLibraryParts(converted,libraryParts) as never,null) as unknown as SceneElement[];
      converted = placeLibraryCaptions(converted, captionIds, measureBounds);
      converted = fitLayout(converted);
    }
    const baseline = design.base;
    // Only complete new sequence diagrams are coordinated; preserve manual edits.
    const sequence = !baseline.size
      ? coordinateSequenceSpace(converted, `${this.intentPrompt}\n${design.title}`, this.options.preserveComposition) : { elements: converted, messageIds: new Set<string>() };
    // Measured geometry is already fitted. Only a sequence reflow introduces new bounds.
    const fitted = preserve && sequence.elements === converted ? converted : fitLayout(sequence.elements);
    converted = restoreMessageRows(fitted,sequence.messageIds,changes);
    // A text-only edit keeps the container intact unless official text fitting
    // requires a local size change; unrelated containers are never reflowed.
    converted.forEach(element => {
      if (labelOnlyHosts.has(element.id) && ["width", "height"].some(field => element[field] !== baseline.get(element.id)?.[field])) {
        emitted.add(element.id);
      }
    });
    // Group dragging moves selected arrows wholesale and rebinds them on release.
    // AI-redesigned connector geometry must follow endpoints too. Unrelated
    // existing connectors and style-only edits retain manual groups.
    const redesignedArrows = new Set(changes.filter(change => change.type === "arrow" && design.changes.has(change.id)
      && design.base.has(change.id) && ["x", "y", "points"].some(field =>
        JSON.stringify(change[field as keyof typeof change]) !== JSON.stringify(design.base.get(change.id)?.[field])))
      .map(change => change.id));
    // Explicit paths also draw annotations, loops and timelines. Keep their
    // geometry after endpoint reconciliation. Route declarative links normally.
    const flexiblePorts = new Set(changes.filter(change => change.type === 'arrow'
      && !(preserve && !change.connection && change.points?.length)
      && (!change.connection?.channels?.length || (refineCorridors && !preserve))
      && (!baseline.has(change.id) || redesignedArrows.has(change.id))).map(change => change.id));
    const routeIds = new Set([...flexiblePorts].filter(id => !sequence.messageIds.has(id)));
    const constraints=new Map(changes.filter(change=>change.connection&&(!refineCorridors || preserve))
      .map(change=>[change.id,change.connection!]));
    // Valid explicit faces may distribute along that face, but not silently
    // become a different side in a later obstacle-routing fallback.
    for(const [id,connection] of constraints){
      if([connection.start,connection.end].some(port=>port.side&&port.side!=='auto'))flexiblePorts.delete(id);
    }
    const layoutArrowLabel = (arrow: SceneElement, label: SceneElement) => {
        const skeleton:Record<string,unknown>={...arrow,boundElements:undefined,label:{
          text:String(label.originalText??label.text??''),fontSize:label.fontSize,fontFamily:label.fontFamily??5,
          textAlign:label.textAlign,verticalAlign:label.verticalAlign}};
        const measured=convertToExcalidrawElements([skeleton] as ExcalidrawElementSkeleton[],{regenerateIds:false})
          .find(element=>element.type==='text'&&element.containerId===arrow.id) as unknown as SceneElement|undefined;
        if(!measured)return;
        return {...label,...Object.fromEntries(['x','y','width','height','text'].map(field=>[field,measured[field]]))};
      };
    if(refineCorridors){
      const subjects=encloseLibraryCaptions(converted,changes);
      converted=refreshCaptionConnections(subjects.elements,changes,subjects.changed,layoutArrowLabel);
    }
    const regionPorts = restoreRegionPorts(converted, changes, layoutArrowLabel);
    converted = regionPorts.elements;
    regionPorts.locked.forEach(id => { routeIds.delete(id); flexiblePorts.delete(id); });
    {
      converted = coordinateArrowLabels(converted, routeIds);
      observeNativeConversion('before-port-routing', converted, final);
      converted = coordinateNativePorts(converted, routeIds, layoutArrowLabel,constraints);
      // Routing sees the final port distribution. No later stage may move nodes
      // or ports and invalidate the obstacle-free path.
      converted = routeNativeArrows(converted, routeIds, layoutArrowLabel, { flexiblePorts,shortenDetours:refineCorridors?new Set(changes.filter(c=>c.connection&&routeIds.has(c.id)).map(c=>c.id)):undefined });
      // A clean declarative path stays as drawn. On a new canvas, model-chosen
      // ports/channels must not force a connector through a label or a node.
      // Keep explicit point paths, sequence positions and user-pinned routes.
      if (final && preserve && !pinsRouting(this.intentPrompt)) {
        const declared = new Set(changes.filter(c => c.connection && !flexiblePorts.has(c.id)
          && !regionPorts.locked.has(c.id) && !sequence.messageIds.has(c.id)).map(c => c.id));
        converted = routeNativeArrows(converted, declared, layoutArrowLabel, { flexiblePorts: declared, avoidCrossings: true });
      }
      if (final && refineCorridors) converted = separateDraftBranches(converted, flexiblePorts, layoutArrowLabel);
      converted = detachSideArrowCaptions(coordinateArrowLabels(converted, routeIds), routeIds);
    }
    const followingArrows = new Set(converted.filter(element => element.type === "arrow"
      && (!baseline.has(element.id) || redesignedArrows.has(element.id))
      && (element.startBinding || element.endBinding)).map(element => element.id));
    observeNativeConversion("postprocessed", converted, final);
    let output: SceneElement[] = converted.map((element): SceneElement => {
      if (baseline.has(element.id) && !emitted.has(element.id)) return structuredClone(baseline.get(element.id)!);
      const old = this.seed.get(element.id) || baseline.get(element.id);
      const followsEndpoints = followingArrows.has(element.id)
        || (!baseline.has(element.id) && followingArrows.has(String(element.containerId)));
      return { ...element, ...boundLabelStyles.get(element.id), ...(old ? { seed: old.seed } : {}),
        ...(followsEndpoints ? { groupIds: [] } : {}) };
    });
    if (!baseline.size) output = fitTitleDecorations(output, changes);
    if (final && refineCorridors && !preserve && routeIds.size >= 3) output = alignGraphTitle(output, this.intentPrompt);
    if (baseline.size) {
      // Detachment is deliberate editor metadata, not independent free text.
      // Record its following position as part of the compiled AI operation,
      // before persistence creates an undo delta. A later canvas onChange
      // must not become the first owner of this actual authored adjustment.
      const previous=[...baseline.values()].filter(e=>!design.changes.has(e.id) || e.type!=='text');
      const captioned=followSideArrowCaptions(previous,output);
      if(captioned!==output) {
        const originalOutput=new Map(output.map(e=>[e.id,e]));
        captioned.forEach(e=>{if(originalOutput.get(e.id)!==e)emitted.add(e.id);});
        output=[...captioned];
      }
    }
    const readableText = new Set(output.filter(element => !baseline.has(element.id)
      || design.changes.get(element.id)?.strokeColor !== undefined
      || design.changes.get(element.id)?.opacity !== undefined).map(element => element.id));
    output = storeNativeMotion(ensureNativeTextContrast(output, readableText),changes,baseline);
    // Binding bookkeeping is the sole permitted change to an untouched endpoint.
    const byId = new Map(output.map(element => [element.id, element]));
    output.forEach(element => {
      if (typeof element.frameId==='string' && !byId.has(element.frameId) && design.removed.has(element.frameId)) {
        element.frameId=null;
        emitted.add(element.id);
      }
      // Existing connectors may be explicitly rebound or unbound in the same
      // edit. An omitted old binding must never survive a target deletion.
      for (const side of ['start','end']) {
        const binding=element[side+'Binding'] as {elementId?:string}|null|undefined;
        if (binding?.elementId && !byId.has(binding.elementId) && design.base.has(binding.elementId) && !ids.has(binding.elementId)) {
          element[side+'Binding']=null; emitted.add(element.id);
        }
      }
      const bound = element.boundElements as Array<{ id: string; type: string }> | undefined;
      const seen = new Set<string>();
      if (bound) element.boundElements = bound.filter(item => {
        // SDK construction appends a bound label even when the edited
        // container already carries that reverse reference. Commit exactly
        // one identical reference, without changing untouched baseline data.
        if (emitted.has(element.id)) {
          const key=JSON.stringify(Object.entries(item).sort(([a],[b])=>a.localeCompare(b)));
          if(seen.has(key))return false;
          seen.add(key);
        }
        const target = byId.get(item.id);
        if (!target) return false;
        if (item.type !== "arrow") return target.containerId === element.id;
        const bindings = [target.startBinding, target.endBinding] as Array<{ elementId?: string } | null>;
        return bindings.some(binding => binding?.elementId === element.id);
      });
    });
    converted.forEach(element => {
      if (!emitted.has(element.id)) return;
      const bindings = [element.startBinding, element.endBinding] as Array<{ elementId?: string } | null>;
      bindings.forEach(binding => {
        const target = binding?.elementId && byId.get(binding.elementId);
        if (!target) return;
        const bound = target.boundElements as Array<{ id: string; type: string }> | undefined;
        if (!bound?.some(item => item.id === element.id)) target.boundElements = [...(bound || []), { id: element.id, type: "arrow" }];
      });
    });
    // Excalidraw detects history changes by versionNonce, not by version alone.
    // Keep a nonce stable across identical previews, but never reuse the baseline
    // nonce for changed content (otherwise a successful AI edit is not undoable).
    output.forEach(element => {
      const original = baseline.get(element.id);
      if (!emitted.has(element.id) && JSON.stringify(element.boundElements) === JSON.stringify(original?.boundElements)) return;
      const key = elementContent(element);
      const old = this.seed.get(element.id);
      const unchanged = old && this.content.get(element.id) === key;
      element.versionNonce = unchanged ? old.versionNonce : (Number(old?.versionNonce ?? original?.versionNonce ?? 0) + 1) % 2_147_483_647;
      element.version = unchanged ? old.version : Number(old?.version ?? original?.version ?? 0) + 1;
      this.seed.set(element.id, { ...element });
      this.content.set(element.id, key);
    });
    if (final && sequence.messageIds.size) output = clearSequenceGuides(output);
    const ordered = ownedPaintOrder(output, changes);
    observeNativeConversion("final", ordered, final);
    return ordered;
  }

  private restoreFreeTextBounds(elements: SceneElement[], design:NativeDesign, positioned:NativeDesign["changes"]): SceneElement[] {
    // Our scene protocol uses upper-left bounds consistently, unlike the
    // official constructor's center/right and middle/bottom anchor coordinates.
    return elements.map(element => {
      const base = design.base.get(element.id);
      if (element.type !== "text" || element.containerId) return element;
      const change = positioned.get(element.id);
      if(base?.type === "text")return { ...element, x: change?.x ?? base.x, y: change?.y ?? base.y };
      if(!change)return element;
      const width=Number(element.width)||0,height=Number(element.height)||0;
      const horizontal=change.textAlign==="center"?.5:change.textAlign==="right"?1:0;
      const vertical=change.verticalAlign==="middle"?.5:change.verticalAlign==="bottom"?1:0;
      return {...element,x:change.x+(Number(change.width??width)-width)*horizontal,
        y:change.y+(Number(change.height??height)-height)*vertical};
    });
  }
}
