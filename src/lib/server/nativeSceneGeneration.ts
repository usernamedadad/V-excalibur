import type {LLMMessage} from './aiService';
import type { LLMRuntimeConfig } from './requestModelConfig';
import { nativePromptForMode } from './nativeExcalidrawPrompt';
import {nativeLibraryContext,nativeSceneLibraryContext} from './nativeLibraryContext';
import {nativeLibraryDirectory,nativeLibraryIntent,requestNativeLibrary} from './nativeRequestLibrary';
import {NativeProviderInterruption,nativeSceneLookupInstructions,streamNativeLibraryScene} from './nativeLibrarySceneStream';
import { nativeResponseFormat } from './nativeResponseFormat';
import { outputTokenBudget } from './outputTokenBudget';
import { isExperienceModelRequest,recordExperienceUsage,assertExperienceOriginalInput,experienceOutputLimit } from './experience/modelPolicy';
import { observeNativeGeneration, observeNativeUsage, observeNativeTermination } from './nativeGenerationObservation';
import { nativeGenerationTimeoutMs, type ReasoningEffort } from '@/lib/shared/reasoning';
import { NativeDesign, type SceneElement } from '@/lib/excalidraw/native/design';
import { framePatches, targetsFrame } from './nativeFrameCompatibility';
import { NativeSceneDecoder } from '@/lib/excalidraw/native/sceneStream';
import { nativeEditContext } from '@/lib/excalidraw/native/editContext';
import { nativeRepairContext } from '@/lib/excalidraw/native/repairContext';
import type { NativeEvent, NativeTiming } from '@/lib/excalidraw/native/protocol';
import type { DesignLibraryItem } from '@/lib/excalidraw/library/metadata';
import { reviewNativeScene } from './nativeSceneReview';
import { nativeRepairPreview } from './nativeRepairPreview';
import { repairNativeMaterials } from './nativeMaterialRepair';
import { NativeDraftRepair, type NativeAction } from './nativeDraftRepair';
import {nativeDraftCompletion} from './nativeDraftCompletion';
import { assertNativeGraphGeometry } from '@/lib/excalidraw/native/graphGeometry';
import {createPictorialTextCheck,nativePictorialOutputCheck,stripPictorialGlyphs} from './nativePictorialText';
import {needsSubjectPlanning} from '@/lib/excalidraw/library/subjectPlanning';
import {prepareSubjectMaterials,subjectMaterialsForDrawing} from './nativeSubjectMaterials';
import {assertSubjectMaterials} from '@/lib/excalidraw/library/subjectMaterials';
import {streamNativeComposition} from './nativeCompositionGeneration';
import type {NativeCompositionDocument} from '@/lib/excalidraw/composition/document';
import {artworkGuide, cardGuide, diagramDraftContract, freeDrawingContract, lookupGuide} from './nativeSceneContract';
import {compositionAdvice} from './nativeCompositionGuidance';
import {connectionReferences} from '@/lib/excalidraw/native/connection';
import {assertNativeMaterialIdentity} from './nativeMaterialIdentity';
import {nativeFailure,NativeSceneFailure} from '@/lib/excalidraw/native/failure';
import {svgMotionGuidance} from './svgMotionGuidance';
import {nativeMotionTargets} from '@/lib/svgMotion/native';
import {nativeFileIconPatches} from './nativeFileIconRepair';
import {nativeOptionalCardIcons} from './nativeOptionalCardIcons';
import {NativeOutcomeGate,parseNativeReply,nativeConversationContract,extractSceneJson,looksLikeDrawingFragment} from './nativeConversation';
import {skeletonSchema, type NativeSkeleton} from '@/lib/excalidraw/native/protocol';

type Input = { prompt: string; intentPrompt?: string; mode: 'generate' | 'edit'; reasoningEffort: ReasoningEffort; libraryCatalogue?:boolean;materialContract?:'subjects'|'composition';nativeComposition?:NativeCompositionDocument|null;
  replySupported?:boolean; elements: Record<string, unknown>[]; selectedIds: string[]; conversation?: { role: 'user' | 'assistant'; content: string }[] };
class SceneFormatError extends Error {}
class SceneRequirementsError extends Error {}
function checked<T>(work: () => T): T {
  try { return work(); } catch (error) {
    if (error instanceof SceneRequirementsError) throw error;
    const message = error instanceof Error ? error.message : '场景结构无效';
    const cause = nativeFailure(error) ? error : new NativeSceneFailure(message,
      {stage:'format',code:'invalid-scene',reason:message.slice(0,1200)});
    throw new SceneFormatError(message,{cause});
  }
}

/** One native contract for all subjects, with at most one structural correction.
 * The fallible model-based content reviewer remains an explicit experiment. */
export async function streamNativeScene(input: Input, config: LLMRuntimeConfig, library: DesignLibraryItem[],
  signal: AbortSignal, timing: NativeTiming, send: (event: NativeEvent) => void) {
  const base = input.mode === 'edit' ? input.elements as SceneElement[] : [];
  assertExperienceOriginalInput({prompt:input.prompt,intentPrompt:input.intentPrompt,conversation:input.conversation,
    ...(base.length?nativeEditContext(base,input.nativeComposition):{})});
  if (base.some(element => typeof element.id !== 'string' || typeof element.type !== 'string')) throw new Error('当前场景元素无效');
  if(input.materialContract==='composition'&&!base.length&&input.mode==='generate'&&needsSubjectPlanning(input.intentPrompt||input.prompt))
    return streamNativeComposition(input.prompt,config,library,input.reasoningEffort,signal,timing,send,
      {intentPrompt:input.intentPrompt,conversation:input.conversation,onLibraryTool:send});
  const repair = nativeRepairContext(base, input.intentPrompt ?? input.prompt, input.selectedIds);
  // Older explicit planning-contract clients retain their protocol. Ordinary
  // editor generation, including architecture, streams the native scene below.
  const grounded=input.materialContract==='subjects'&&!base.length&&input.mode==='generate'&&needsSubjectPlanning(input.intentPrompt||input.prompt);
  let subjects:Awaited<ReturnType<typeof prepareSubjectMaterials>>;
  if(grounded){
    send({type:'validation-status',stage:'expression'});
    subjects=await prepareSubjectMaterials(input.intentPrompt||input.prompt,library,config,signal);
    send({type:'validation-status',stage:'expression',state:subjects?'ready':'fallback'});
  }
  const subjectInstructions=subjects?subjectMaterialsForDrawing(subjects):undefined;
  const retainedIds=base.flatMap(element=>{
    const source=(element.customData as {autoFlowLibrary?:{libraryItemId?:string}}|undefined)?.autoFlowLibrary;
    return source?.libraryItemId?[source.libraryItemId]:[];
  });
  const materialIntent=nativeLibraryIntent(input.intentPrompt||input.prompt,input.prompt,
    library.filter(item=>retainedIds.includes(item.libraryItemId)));
  const chosen=grounded?(subjects?.library||[]):input.libraryCatalogue
    ?requestNativeLibrary(library,materialIntent,retainedIds):library;
  const allowedLibraryIds=chosen.map(item=>item.libraryItemId);
  const advice=compositionAdvice(input.intentPrompt||input.prompt,input.mode);
  const newDrawing = input.mode === 'generate' && !base.length && !input.materialContract;
  const drawingPrompt = newDrawing
    ? [
        advice.freeform ? freeDrawingContract : diagramDraftContract,
        advice.hint,
        chosen.length && artworkGuide,
        chosen.length && input.libraryCatalogue && lookupGuide,
        chosen.length && !advice.freeform && cardGuide,
        svgMotionGuidance(input.intentPrompt || input.prompt, false),
      ].filter(Boolean).join('\n')
    : nativePromptForMode(input.mode)+'\n\n'+advice.guidance
      +'\n'+svgMotionGuidance(input.intentPrompt||input.prompt,nativeMotionTargets(base).length>0)
      +(input.libraryCatalogue&&chosen.length?'\n'+nativeSceneLookupInstructions:'');
  const systemPrompt=drawingPrompt
    +(input.replySupported?'\n'+nativeConversationContract:'')
    +(chosen.length?'':'\n没有可引用的素材条目。用原生图形直接自绘，不要输出 type:library 或猜测素材 ID。');
  const initialLibrary=input.libraryCatalogue?nativeSceneLibraryContext(chosen,materialIntent.text,retainedIds)
    :input.mode==='generate'?nativeLibraryContext(chosen):chosen;
  const initiallyOffered=Array.isArray(initialLibrary)?initialLibrary.map(item=>item.libraryItemId):initialLibrary.rows.map(row=>String(row[0]));
  const messages:LLMMessage[] = [{ role: 'system', content: systemPrompt }, { role: 'user', content: JSON.stringify({
    mode: input.mode, ...(input.replySupported?{currentUserRequest:input.intentPrompt??input.prompt}:{}), request: subjectInstructions?`${input.prompt}\n\n${subjectInstructions}`:input.prompt, selectedIds: repair.scope, conversation: input.conversation,
    readabilityIssues: repair.issues, availableLibraryItems:initialLibrary,
    libraryItemsAvailable:chosen.length,
    ...(input.libraryCatalogue?{libraryDirectory:nativeLibraryDirectory(chosen)}:{}),
    ...(base.length ? nativeEditContext(base,input.nativeComposition) : {}),
  }) }];
  send({type:'context',context:{pipeline:'native-scene-v2',model:config.modelId,systemPromptChars:systemPrompt.length,
    libraryItems:chosen.map(item=>({id:item.libraryItemId,name:item.name})),
    initialLibraryIds:initiallyOffered}});
  let reasoningChars = 0, transportRetried = false;
  let draft: NativeDraftRepair | undefined;
  const allowedLibrarySet = new Set(allowedLibraryIds);
  const downgradeLibraryElement = (element: NativeSkeleton, existingIds: ReadonlySet<string>): NativeSkeleton => {
    const hasCaption = existingIds.has(`${element.id}__caption`);
    const labelText = !hasCaption ? (element.name?.trim() || element.libraryItemId || element.id) : undefined;
    return skeletonSchema.parse({
      id: element.id,
      type: 'rectangle',
      x: element.x,
      y: element.y,
      width: Math.max(Number(element.width) || 120, 120),
      height: Math.max(Number(element.height) || 56, 56),
      emphasis: 'peer',
      ...(element.groupIds ? { groupIds: element.groupIds } : {}),
      ...(element.frameId !== undefined ? { frameId: element.frameId } : {}),
      ...(element.children ? { children: element.children } : {}),
      ...(labelText ? { label: { text: labelText } } : {}),
    });
  };
  for (let attempt = 0; attempt < 2;) {
    const current = new AbortController(), abort = () => current.abort();
    signal.addEventListener('abort', abort, { once: true });
    if (signal.aborted) abort();
    let content = '', finished = false, receivedFinish = false, correctionPreviewAt = 0;
    let truncated = false, recoveredFromProse = false, salvaged = false;
    let assistantMessage:LLMMessage|undefined,lastTitle='';
    const warnings: string[] = [];
    const allowReply=input.replySupported&&!attempt;
    const gate=allowReply?new NativeOutcomeGate():undefined;
    // A no-op edit must not publish operation records. Defer metadata until
    // the first real mutation; drawing previews still stream immediately.
    let committedRecords=false;
    const deferredRecords:import('@/lib/excalidraw/native/protocol').NativeRecord[]=[];
    const scope = [...repair.scope, ...(draft && repair.scope.length ? draft.scene.filter(element => !base.some(old => old.id === element.id)).map(element => element.id) : [])];
    let design = new NativeDesign(draft?.scene ?? base, scope, allowedLibraryIds);
    let action: NativeAction = input.mode === 'edit' ? 'edit' : 'create', note = '';
    const fresh = input.mode === 'generate' && !base.length && !draft;
    const waitForFrame = fresh ? (element: import('@/lib/excalidraw/native/protocol').NativeSkeleton) =>
      targetsFrame(element, design.changes) : undefined;
    const published=new Set(base.map(element=>element.id));
    const pendingLinks=new Map<string,import('@/lib/excalidraw/native/protocol').NativeSkeleton>();
    const pictorialCheck=createPictorialTextCheck(base, input.intentPrompt || input.prompt);
    const withheldPictorial=new Set<string>();
    const canPreviewElement = (element: NativeSkeleton) => {
      if (base.length) return true;
      try {
        const probe = new NativeDesign([...design.base.values()], [...scope], allowedLibraryIds);
        design.changes.forEach((value, id) => probe.changes.set(id, value));
        probe.changes.set(element.id, element);
        probe.assertRenderable(waitForFrame);
        return true;
      } catch {
        return false;
      }
    };
    // A forward-referenced connection waits for its endpoints, not for EOF.
    // Actual measured endpoint geometry is gated again by the shared converter.
    const publish = (record: import('@/lib/excalidraw/native/protocol').NativeRecord) => {
      if(allowReply&&!committedRecords){
        if(record.type!=='upsert'&&record.type!=='remove'){deferredRecords.push(record);return;}
        committedRecords=true;deferredRecords.splice(0).forEach(record=>send({type:'record',record}));
        if(!lastTitle&&decoder.title){lastTitle=decoder.title;send({type:'title',title:lastTitle});}
      }
      if(record.type==='upsert'){
        const elements=record.elements.filter(element=>{
          if(pictorialCheck([element]).length>0){withheldPictorial.add(element.id);return false;}
          if(element.type==='arrow'){pendingLinks.set(element.id,element);return false;}
          published.add(element.id);if(element.label)published.add(design.labelId(element.id));return true;
        });
        if(elements.length)send({type:'record',record:{type:'upsert',elements}});
      }else{
        if(record.type==='remove')record.ids.forEach(id=>{published.delete(id);pendingLinks.delete(id);});
        send({type:'record',record});
      }
      for(const [id,element] of pendingLinks){
        const refs=[element.start?.id,element.end?.id,...connectionReferences(element.connection)].filter(Boolean);
        if(waitForFrame?.(element)||!design.ready(element)||refs.some(ref=>!published.has(ref!))||!canPreviewElement(element))continue;
        pendingLinks.delete(id);published.add(id);send({type:'record',record:{type:'upsert',elements:[element]}});
      }
    };
    // Within a correction of a NEW, unsaved draft, remove+upsert of the same
    // known ID is a replacement. Original user edits keep the strict contract.
    // Tolerant mode isolates individual bad elements instead of aborting the whole stream.
    const defaultAttemptAction: NativeAction | undefined = attempt > 0 ? (draft ? 'edit' : base.length ? 'edit' : 'create') : undefined;
    const makeDecoder = () => new NativeSceneDecoder(true, attempt && draft && !base.length ? new Set(draft.scene.map(e => e.id)) : undefined, fresh, true, defaultAttemptAction);
    let decoder = makeDecoder();
    let bufferedRecovery = false;
    let pendingFinish: Extract<import('@/lib/excalidraw/native/protocol').NativeRecord, { type: 'finish' }> | undefined;
    const accept = (text: string, final = false, suppressPublish = false) => checked(() => {
      let records: import('@/lib/excalidraw/native/protocol').NativeRecord[], decodeError: unknown;
      try { records = decoder.feed(text, final); }
      catch (error) { records = decoder.drainAcceptedRecords(); decodeError = error; }
      const delta = decoder.drainNoteDelta();
      if (delta && !attempt && !suppressPublish) send({ type: 'note-delta', text: delta });
      records.forEach(record => {
        if (record.type === 'upsert') {
          if (subjects) assertSubjectMaterials(record.elements, subjects.choices);
          const currentIds = new Set([...design.ids(), ...record.elements.map(e => e.id)]);
          let sanitized = record.elements;
          if (attempt > 0) {
            // On the final attempt, downgrade unknown/mismatched library items cleanly instead of failing.
            sanitized = record.elements.map(element => {
              if (element.type === 'library' && !subjects && !allowedLibrarySet.has(element.libraryItemId || '')) {
                return downgradeLibraryElement(element, currentIds);
              }
              if (input.libraryCatalogue && element.type === 'library') {
                try { assertNativeMaterialIdentity([element], chosen); }
                catch { return downgradeLibraryElement(element, currentIds); }
              }
              return element;
            });
          } else if (input.libraryCatalogue) {
            assertNativeMaterialIdentity(record.elements, chosen);
          }
          // Strip decorative newly-authored emojis early so clean text streams directly.
          record = { type: 'upsert', elements: stripPictorialGlyphs(sanitized, base, input.intentPrompt || input.prompt) };
        }
        if (record.type === 'remove') {
          const existingIds = design.ids();
          const validIds = record.ids.filter(id => design.base.has(id) || design.changes.has(id) || existingIds.has(id));
          if (validIds.length !== record.ids.length && (validIds.length > 0 || design.changes.size > 0 || design.removed.size > 0)) {
            if (!validIds.length) return;
            record = { type: 'remove', ids: validIds };
          }
        }
        if (record.type === 'action') {
          action = record.action;
          if (record.action !== 'edit' && input.selectedIds.length) throw new Error('选区修改不能替换整个画布');
          if (record.action === 'create' && base.length) throw new Error('已有画布需要明确声明替换或修改');
          if (record.action === 'replace') design = new NativeDesign([], [], allowedLibraryIds);
          if (draft && record.action === 'create' && !base.length) design = new NativeDesign([], [], allowedLibraryIds);
        }
        if (record.type === 'finish') {
          receivedFinish = true;
          if (fresh) {
            try {
              const patches = framePatches(design.changes, design.ids());
              for (let i = 0; i < patches.length; i += 150) {
                const patch = { type: 'upsert' as const, elements: patches.slice(i, i + 150) };
                design.accept(patch);
                if (!attempt && !suppressPublish) publish(patch);
              }
            } catch (frameError) {
              if (!attempt) throw frameError;
              // On the final attempt, downgrade conflicting frames cleanly to boundary rectangles.
              for (const [id, el] of [...design.changes.entries()]) {
                if (el.type === 'frame') {
                  design.changes.set(id, skeletonSchema.parse({ emphasis: 'boundary', ...el, type: 'rectangle', children: el.children ?? [] }));
                }
              }
              for (const [id, el] of [...design.changes.entries()]) {
                if (el.frameId && design.changes.get(el.frameId)?.type !== 'frame') {
                  design.changes.set(id, { ...el, frameId: null });
                }
              }
            }
          }
          // On the final attempt, prune dangling metadata (children/contentRows/channels/frameId)
          // instead of failing the user's diagram; attempt 0 still triggers targeted repair.
          if (attempt > 0) design.sanitizeMetadata();
        }
        if (record.type === 'finish' && attempt > 0) {
          try {
            design.accept(record);
          } catch (finishError) {
            // On the final attempt, salvage all valid subjects rather than failing over 1 broken arrow.
            design.salvage(record.title);
            if (!design.changes.size && !(base.length && design.removed.size)) throw finishError;
            salvaged = true;
          }
        } else {
          design.accept(record);
        }
        if (record.type === 'finish') pendingFinish = record;
        else if (!attempt && !suppressPublish) publish(record);
        else if ((record.type === 'upsert' || record.type === 'remove') && Date.now() - correctionPreviewAt >= 120) {
          const records = nativeRepairPreview(design, draft, action, base, repair.scope, allowedLibraryIds);
          if (records) {
            correctionPreviewAt = Date.now(); send({ type: 'repair-preview', records });
          }
        }
        if (record.type === 'note') note = record.text;
      });
      if(decoder.title){
        design.title=decoder.title;
        if(!attempt&&!suppressPublish&&(!allowReply||committedRecords)&&decoder.title!==lastTitle){lastTitle=decoder.title;send({type:'title',title:decoder.title});}
      }
      if (decodeError) throw decodeError;
    });
    try {
      const stream = streamNativeLibraryScene(messages, config, input.libraryCatalogue?chosen:[], { signal: current.signal,
        maxTokens: outputTokenBudget({ modelId: config.modelId, ceiling: config.maxTokens, inputChars: 0, requested: experienceOutputLimit() ?? 16000 }),
        timeoutMs: nativeGenerationTimeoutMs(input.reasoningEffort), reasoningEffort: input.reasoningEffort,
        useProviderOutputLimit: true, responseFormat: nativeResponseFormat(config, draft ? 'edit' : input.mode,!!allowReply), includeUsage: true },send,{
          intent:materialIntent.text,
          allowLookups:attempt===0,
          onSceneMessage:message=>{assistantMessage=message;},
          onNoteDelta:text=>{if(!attempt)send({type:'note-delta',text});},
        });
      for await (const data of stream) {
        if (data === '[DONE]') continue;
        const value = JSON.parse(data), choice = value.choices?.[0];
        observeNativeUsage(value.usage); await recordExperienceUsage(value.usage);
        if (value.error) throw new Error('模型服务返回错误，原图未更改');
        observeNativeTermination(choice?.finish_reason);
        if (['stop', 'end_turn'].includes(choice?.finish_reason)) finished = true;
        const reasoning = choice?.delta?.reasoning_content;
        if (typeof reasoning === 'string') {
          reasoningChars += reasoning.length; send({ type: 'reasoning-delta', text: reasoning });
        }
        if (['length', 'max_tokens'].includes(choice?.finish_reason) && reasoningChars && !timing.firstTokenAt)
          throw new Error('模型在思考阶段已达到服务端输出预算，尚未返回图形，原画布已保留');
        if (choice?.finish_reason === 'content_filter') throw new Error('模型输出被截断，原图未更改');
        if (['length', 'max_tokens'].includes(choice?.finish_reason)) {
          if (design.changes.size >= 3) { truncated = true; break; }
          throw new Error('模型输出被截断，原图未更改');
        }
        const text = choice?.delta?.content;
        if (typeof text !== 'string' || !text) continue;
        if (finished && !choice?.finish_reason) throw new Error('模型在结束后继续输出，原图未更改');
        content += text; observeNativeGeneration({ type: 'content', at: Date.now(), text });
        send({ type: 'source-delta', text });
        if (!timing.firstTokenAt) { timing.firstTokenAt = Date.now(); send({ type: 'first-token', at: timing.firstTokenAt }); }
        const drawing=gate?gate.feed(text):text;
        if(drawing){
          if (attempt > 0) {
            // Never abort the final repair stream mid-flight on leading prose or a JSON slip:
            // switch to buffered EOF extraction so the full response can still be recovered.
            if (!bufferedRecovery) {
              try { accept(drawing); }
              catch (streamErr) {
                if (streamErr instanceof SceneFormatError) { bufferedRecovery = true; }
                else throw streamErr;
              }
            }
          } else {
            accept(drawing);
          }
        }
      }
      if (truncated) {
        if (!attempt) {
          throw new SceneFormatError('模型输出达到长度上限被截断，已保留前面已解析的合法元素，请继续补齐剩余未完成的元素与连线');
        }
        design.salvage(decoder.title || '未命名图稿');
        if (design.changes.size < 3) throw new Error('模型输出被截断，原图未更改');
        salvaged = true;
        warnings.push('图表内容较长，已自动保留已完成的主体部分，可继续补充细节。');
      } else {
        if (!finished) throw new Error('模型连接提前结束，原图未更改');
        const remaining=gate?.feed('',true);
        if (attempt > 0 && bufferedRecovery) {
          const extracted = extractSceneJson(content, true);
          if (!extracted) checked(() => { throw new Error('模型场景 JSON 无效'); });
          design = new NativeDesign(draft?.scene ?? base, scope, allowedLibraryIds);
          decoder = makeDecoder();
          pendingFinish = undefined;
          recoveredFromProse = true;
          accept(extracted!, true, true);
        } else if(gate?.kind==='reply'||gate?.kind==='prose'){
          // Recover valid scene JSON even when wrapped in polite prose/markdown.
          const extracted = gate.kind === 'prose' ? extractSceneJson(content) : undefined;
          if (extracted) {
            recoveredFromProse = true;
            accept(extracted, true, true);
          } else {
            const text=checked(()=>parseNativeReply(content,gate.kind as 'reply'|'prose'));
            send({type:'reply',text});return;
          }
        } else {
          if(remaining)accept(remaining);
          accept('', true);
        }
        // If tolerant streaming skipped malformed elements on attempt 0, trigger the single
        // repair pass so the model can restore the missing node(s) cleanly.
        if (!attempt && decoder.skippedElementErrors.length > 0) {
          checked(() => { throw new Error(decoder.skippedElementErrors.slice(0, 5).join('；')); });
        }
      }
      checked(() => design.assertComplete());
      if (allowReply && base.length && action==='edit' && !design.changes.size && !design.removed.size){
        send({type:'reply',text:/[\u3400-\u9fff]/.test(input.intentPrompt||input.prompt)
          ?'画布未发生变化。':'The drawing was not changed.'});return;
      }
      if (base.length && !design.changes.size && !design.removed.size)
        throw new Error('模型没有返回可执行的修改，原画布已保留。请明确要修改的文字、节点或关系后重试。');
      const composed = draft ? checked(() => draft!.compose(design, base, repair.scope, allowedLibraryIds, note,
        attempt > 0 ? { tolerant: true, downgradeLibrary: !subjects ? downgradeLibraryElement : undefined } : undefined)) : undefined;
      if (composed) design = composed.design;
      const fileIcons = nativeFileIconPatches([...design.changes.values()], base, input.intentPrompt || input.prompt, design.ids());
      if (fileIcons.length) {
        fileIcons.forEach(element => { design.changes.set(element.id, element); withheldPictorial.delete(element.id); });
        checked(() => design.assertComplete());
        if (!attempt && !recoveredFromProse && !salvaged) for (let offset = 0; offset < fileIcons.length; offset += 150)
          publish({type:'upsert',elements:fileIcons.slice(offset,offset+150)});
      }
      // Strip any remaining newly authored decorative emojis without failing or re-requesting.
      const cleanedElements = stripPictorialGlyphs([...design.changes.values()], base, input.intentPrompt || input.prompt);
      const emojiPatched: NativeSkeleton[] = [];
      for (const element of cleanedElements) {
        const prior = design.changes.get(element.id);
        let next = element;
        // If a standalone non-file text element consisted solely of decorative emoji, replace with a clean marker.
        if (pictorialCheck([next]).length > 0 && next.type === 'text' && typeof next.text === 'string') {
          next = { ...next, text: '•' };
        }
        if ((prior && prior !== next) || withheldPictorial.has(next.id)) {
          design.changes.set(next.id, next);
          withheldPictorial.delete(next.id);
          emojiPatched.push(next);
        }
      }
      if (emojiPatched.length && !attempt && !recoveredFromProse && !salvaged) {
        for (let offset = 0; offset < emojiPatched.length; offset += 150)
          publish({ type: 'upsert', elements: emojiPatched.slice(offset, offset + 150) });
      }
      if (!base.length && !attempt) {
        try { assertNativeGraphGeometry([...design.changes.values()]); }
        catch (geometryError) {
          // Only trigger a retry when an arrow is wildly off-canvas; minor edge touches are handled by client routing.
          if (nativeFailure(geometryError)?.code === 'unbound-connector-outside') {
            checked(() => { throw geometryError; });
          }
        }
      }
      if (!base.length && process.env.NATIVE_MATERIAL_REPAIR === '1') {
        const repaired = await repairNativeMaterials([...design.changes.values()], library, config, current.signal, input.reasoningEffort);
        if (repaired.patches.length) {
          const candidate = new NativeDesign([], [], allowedLibraryIds);
          for (let i = 0; i < repaired.elements.length; i += 150)
            candidate.accept({ type: 'upsert', elements: repaired.elements.slice(i, i + 150) });
          candidate.accept({ type: 'finish', title: design.title });
          design = candidate;
          if (!attempt && !recoveredFromProse && !salvaged) for (let i = 0; i < repaired.patches.length; i += 150)
            publish({ type: 'upsert', elements: repaired.patches.slice(i, i + 150) });
        }
      }
      // A deterministic, request-scoped supplement on new drawings only. The
      // client checks the actual text and icon fit before showing anything.
      if (!base.length && input.mode === 'generate' && action === 'create'
        && !input.materialContract && input.libraryCatalogue) {
        const optionalIcons=nativeOptionalCardIcons([...design.changes.values()],chosen,initiallyOffered,
          input.intentPrompt || input.prompt,design.ids(),input.prompt);
        if (optionalIcons.length) {
          optionalIcons.forEach(element=>design.changes.set(element.id,element));
          checked(()=>design.assertComplete());
          if (!attempt && !recoveredFromProse && !salvaged) for(let offset=0;offset<optionalIcons.length;offset+=150)
            publish({type:'upsert',elements:optionalIcons.slice(offset,offset+150)});
        }
      }
      // Geometry has one owner: the measured browser compiler. Do not rewrite
      // the last scene from unmeasured server coordinates after streaming it.
      if (process.env.NATIVE_CONTENT_REVIEW === '1') {
        send({ type: 'validation-status', stage: 'content' });
        const review = await reviewNativeScene(input.prompt, input.mode, design, library, config, input.reasoningEffort, current.signal);
        if (!review.ok) throw new SceneRequirementsError(`图表仍缺少或违反明确要求：${review.issues.map(issue => `${issue.requirement}：${issue.problem}`).join('；')}`);
      }
      if (attempt || recoveredFromProse || salvaged) {
        const records = [
          { type: 'action' as const, action: draft?.action ?? action }, ...(note ? [{ type: 'note' as const, text: note }] : []),
          ...[...design.removed].map(id => ({ type: 'remove' as const, ids: [id] })),
          ...[...design.changes.values()].map(element => ({ type: 'upsert' as const, elements: [element] })),
          { type: 'finish' as const, title: design.title || '未命名图稿' },
        ];
        records.forEach(record => send({ type: 'record', record }));
      } else if (pendingFinish) {
        // Finish resolves transport aliases such as channels.of:['scene'].
        // Publish the final normalized arrows, not the queued pre-finish copies.
        const normalized = [...pendingLinks.keys()].flatMap(id => {
          const element = design.changes.get(id);
          return element?.type === 'arrow' && !design.removed.has(id) ? [element] : [];
        });
        if (normalized.length) publish({type:'upsert',elements:normalized});
        const remainingArrows = [...design.changes.values()].filter(e => e.type === 'arrow' && !design.removed.has(e.id) && !published.has(e.id));
        if (remainingArrows.length) {
          // Publish remaining valid arrows directly before finish so none are lost to deferred ordering.
          send({ type: 'record', record: { type: 'upsert', elements: remainingArrows } });
        }
        send({ type: 'record', record: pendingFinish });
      }
      timing.completedAt = Date.now();
      send({ type: 'complete', title: design.title || '未命名图稿', timing, ...(warnings.length ? { warnings } : {}) });
      return;
    } catch (error) {
      current.abort();
      // A rejected pure reply must never be retried under the drawing-only contract.
      // However, prose that wrapped a broken drawing JSON fragment IS eligible for structural repair.
      if (gate?.kind === 'reply' || (gate?.kind === 'prose' && !looksLikeDrawingFragment(content))) throw error;
      // One restart across this hosted request, before visible edits or
      // substantial output. BYOK must not incur an extra paid call on our guess.
      if (error instanceof NativeProviderInterruption && error.early && !attempt && !transportRetried &&
          isExperienceModelRequest() && !signal.aborted && Date.now()-timing.requestedAt<45_000 &&
          !design.changes.size && !design.removed.size) {
        transportRetried=true;reasoningChars=0;
        send({type:'generation-reset',reason:'transport',attempt:1});
        continue;
      }
      if (attempt || signal.aborted || !(error instanceof SceneFormatError || error instanceof SceneRequirementsError) || content.length > 180_000) {
        // Last-resort safety net: if the final repair attempt failed to parse/validate,
        // salvage the valid attempt-0 draft when it already holds a substantial diagram.
        if (attempt > 0 && !signal.aborted && error instanceof SceneFormatError && draft
          && (draft.draft.changes.size >= 3 || (base.length > 0 && draft.draft.removed.size > 0))) {
          try {
            const fallbackBase = draft.action === 'edit' ? base : [];
            const fallback = new NativeDesign(fallbackBase, [...repair.scope], allowedLibraryIds);
            const fallbackIds = new Set([...fallbackBase.map(e => e.id), ...draft.changes.keys()]);
            if (draft.action === 'edit') {
              const removedIds = [...draft.draft.removed];
              for (let i = 0; i < removedIds.length; i += 150) fallback.accept({ type: 'remove', ids: removedIds.slice(i, i + 150) });
            }
            const rawChanges = [...draft.changes.values()].map(element => {
              if (!subjects && element.type === 'library' && !allowedLibrarySet.has(element.libraryItemId || '')) {
                return downgradeLibraryElement(element, fallbackIds);
              }
              if (!subjects && input.libraryCatalogue && element.type === 'library') {
                try { assertNativeMaterialIdentity([element], chosen); }
                catch { return downgradeLibraryElement(element, fallbackIds); }
              }
              return element;
            });
            const cleaned = stripPictorialGlyphs(rawChanges, base, input.intentPrompt || input.prompt);
            for (let i = 0; i < cleaned.length; i += 150) fallback.accept({ type: 'upsert', elements: cleaned.slice(i, i + 150) });
            fallback.salvage(draft.draft.title || '未命名图稿');
            const icons = nativeFileIconPatches([...fallback.changes.values()], base, input.intentPrompt || input.prompt, fallback.ids());
            icons.forEach(element => fallback.changes.set(element.id, element));
            fallback.assertComplete();
            if (fallback.changes.size >= 3 || (base.length > 0 && fallback.removed.size > 0)) {
              const fallbackRecords = [
                { type: 'action' as const, action: draft.action },
                ...[...fallback.removed].map(id => ({ type: 'remove' as const, ids: [id] })),
                ...[...fallback.changes.values()].map(element => ({ type: 'upsert' as const, elements: [element] })),
                { type: 'finish' as const, title: fallback.title || '未命名图稿' },
              ];
              fallbackRecords.forEach(record => send({ type: 'record', record }));
              timing.completedAt = Date.now();
              send({ type: 'complete', title: fallback.title || '未命名图稿', timing,
                warnings: ['已自动保留已完成的主体图形并跳过异常片段。'] });
              return;
            }
          } catch { /* Fall through to report original error */ }
        }
        throw error;
      }
      attempt++;
      const format = error instanceof SceneFormatError;
      // Validated subjects survive even when a later streamed element is invalid.
      // Keep the partial draft; the correction must also complete missing content.
      if (design.changes.size || design.removed.size) draft = new NativeDraftRepair(design, action);
      send({ type: 'generation-reset', reason: format ? 'format' : 'requirements', attempt: 1,
        diagnostic:nativeFailure(error)||{stage:'format',code:format?'invalid-scene':'unmet-requirement',reason:error.message.slice(0,1200)} });
      const instruction = draft
        ? `上一次${receivedFinish ? '完整' : '已解析的部分'}草稿仍作为修正基线，优先用 action:edit 只返回需要修正的元素，不重复全部场景。未通过元素格式校验的元素尚未纳入基线，需要重新输出；同时补齐原请求中尚未生成的主体与关系，不能把半张图当成完成。修正实际错误引用或补出必要的缺失元素；不要通过删除主体或关系逃避检查。未改部分由程序保留。也可返回完整 create/replace 场景。`
        : `只修正字段类型、ID 与引用、JSON 完整性和报错的几何坐标。相对于用户原始画布返回完整的 ${input.mode === 'generate' ? 'action:create、removeIds:[] 的全部场景' : 'action:edit 的全部修改，不删除只在无效草稿里出现的元素'}。`;
      messages.push(assistantMessage||{ role: 'assistant', content }, { role: 'user', content: `上一次场景未通过${format ? '结构' : '内容'}校验：${error.message}。这是唯一一次修正。${instruction}${draft?`实际草稿状态：${nativeDraftCompletion(draft)}。`: ''}保留其余主体、关系和设计，不换主题或模板。选区和用户原始画布限制继续有效。${nativePictorialOutputCheck}` });
    } finally { signal.removeEventListener('abort', abort); }
  }
}
