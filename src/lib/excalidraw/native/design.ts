import type { NativeRecord, NativeSkeleton } from "./protocol";
import { catalogItems, libraryInstanceId } from "../library/catalog";
import { connectionReferences } from './connection';
import { hasConnectionOutline } from './connectionOutline';
import { expandGroupMembership } from './groupMembership';
import { normalizeSceneChannelScope } from './sceneChannelScope';
import {parseCompositionPlan} from '../composition/plan';
import {NativeSceneFailure} from './failure';
import {effectiveNativeMotion,assertNativeMotionReferences} from '@/lib/svgMotion/native';

export type SceneElement = Record<string, unknown> & { id: string; type: string };
/** Only exact native ownership and bound endpoints count as deletion dependencies.
 * A geometric neighbour is never a deletion dependency. */
export function captionOwner(element: SceneElement) {
  const link = (element.customData as {autoFlowConnectorCaption?:{arrowId?:string;captionId?:string}} | undefined)?.autoFlowConnectorCaption;
  return link?.captionId === element.id ? link.arrowId : undefined;
}
export function deletionDependencies(base: ReadonlyMap<string,SceneElement>, seeds: Iterable<string>, changes: ReadonlyMap<string,NativeSkeleton> = new Map()) {
  const deleted = new Set(seeds);
  if (!deleted.size) return deleted;
  // Existing labels and stock strokes belong to their owner. An unchanged
  // connector loses its meaning if any of its bound endpoints is deleted.
  // Explicit rewiring in the same response takes precedence over this closure.
  let grew = true;
  while(grew) {
    grew = false;
    for (const e of base.values()) {
      if (deleted.has(e.id)) continue;
      const change = changes.get(e.id);
      const instance = libraryInstanceId(e);
      const ownerDeleted = [e.containerId,captionOwner(e),instance !== e.id ? instance : undefined].some(id=>typeof id==='string' && deleted.has(id));
      const lostEndpoint = ['arrow','line'].includes(e.type) && ['start','end'].some(side=>{
        const key = side as 'start'|'end';
        const specified = change?.connection ? change.connection[key].id : change?.[key] !== undefined ? change[key]?.id :
          (e[key+'Binding'] as {elementId?:string}|null|undefined)?.elementId;
        return !!specified && deleted.has(specified);
      });
      if (ownerDeleted || (lostEndpoint && !change)) { deleted.add(e.id); grew = true; }
    }
  }
  return deleted;
}
export class NativeDesign {
  composition?:import('../composition/plan').CompositionPlan;
  readonly base = new Map<string, SceneElement>();
  readonly changes = new Map<string, NativeSkeleton>();
  readonly removed = new Set<string>();
  private finished = false;
  title = "";
  private allowedLibraryIds: Set<string>;
  private readonly scope:Set<string>;
  constructor(elements: SceneElement[] = [], scope: readonly string[] = [], libraryIds: Iterable<string> = catalogItems.keys()) {
    this.allowedLibraryIds = new Set(libraryIds);
    this.scope=new Set(scope);
    if (new Set(elements.map(element => element.id)).size !== elements.length) throw new Error("当前场景包含重复 ID");
    elements.forEach(element => this.base.set(element.id, structuredClone(element)));
    // A selected card includes its native bound label, not unrelated neighbours.
    const selected = new Set(scope);
    // Expand only this design's permissions; never mutate the request/repair scope.
    elements.forEach(element => { if (selected.has(String(element.containerId)) || selected.has(captionOwner(element) || "") || selected.has(libraryInstanceId(element) || "")) this.scope.add(element.id); });
  }
  accept(record: NativeRecord) {
    if (this.finished) throw new Error("结束标记后不允许修改场景");
    if (record.type === "upsert") {
      const ids = record.elements.map(element => element.id);
      if (new Set(ids).size !== ids.length) throw new Error("同一批次包含重复元素 ID");
      record.elements.forEach(element => {
        if (element.type === "library" && !this.allowedLibraryIds.has(element.libraryItemId || ""))
          throw new NativeSceneFailure(`模型引用了本次候选清单之外的素材：${element.libraryItemId}（元素 ${element.id}）。请使用本次目录中已提供的真实 ID，或自绘该对象`,
            {stage:'material',code:'unknown-library-id',elementId:element.id,libraryItemId:element.libraryItemId});
        this.assertScope(element.id);
        if (this.base.get(element.id)?.type === "image") throw new Error("文字编辑不能替换图片元素");
        this.removed.delete(element.id);
        this.changes.set(element.id, element);
      });
    } else if (record.type === "remove") {
      // Allow a model to explicitly list the same attached elements that our
      // deletion closure removes anyway, but not an unrelated neighbour.
      const permitted = deletionDependencies(this.base,
        [...this.removed,...record.ids.filter(id=>!this.scope.size || !this.base.has(id) || this.scope.has(id))],this.changes);
      record.ids.forEach(id => {
        if (!permitted.has(id)) this.assertScope(id);
        if (!this.base.has(id) && !this.changes.has(id) && !this.ids().has(id)) throw new Error("删除引用了不存在的元素");
      });
      record.ids.forEach(id=>{this.removed.add(id);this.changes.delete(id);});
    } else if (record.type === "finish") {
      expandGroupMembership(this.changes, this.base, this.removed);
      normalizeSceneChannelScope(this.changes,this.ids());
      this.title = record.title;
      this.finished = true;
      this.assertComplete();
    }
    if (this.ids().size > 2000) throw new Error("场景元素过多");
  }
  private assertScope(id: string) {
    if (this.scope.size && this.base.has(id) && !this.scope.has(id)) throw new Error("模型尝试修改选区外的元素");
  }
  ids() {
    const deleted = deletionDependencies(this.base,this.removed,this.changes);
    const ids = new Set([...this.base.keys(), ...this.changes.keys()].filter(id => !deleted.has(id)));
    this.base.forEach(element => {
      const instance=libraryInstanceId(element);
      if (instance && element.id !== instance && (deleted.has(instance) || this.changes.get(instance)?.type === "library")) ids.delete(element.id);
    });
    this.changes.forEach(element => { if (element.label && ids.has(element.id) && !deleted.has(this.labelId(element.id))) ids.add(this.labelId(element.id)); });
    return ids;
  }
  /** Renderers consume immutable input while the SSE reader accepts new records. */
  snapshot(){
    const copy=new NativeDesign([...this.base.values()], [...this.scope],this.allowedLibraryIds);
    this.changes.forEach((element,id)=>copy.changes.set(id,structuredClone(element)));
    this.removed.forEach(id=>copy.removed.add(id));
    copy.title=this.title;copy.finished=this.finished;
    copy.composition=this.composition&&structuredClone(this.composition);
    return copy;
  }
  labelId(id: string) {
    const bound = this.base.get(id)?.boundElements as Array<{ id: string; type: string }> | undefined;
    return bound?.find(element => element.type === "text")?.id || `${id}__label`;
  }
  ready(element: NativeSkeleton) {
    const ids = this.ids();
    return [element.start?.id, element.end?.id, element.frameId, ...(element.children || []), ...connectionReferences(element.connection),
      ...(element.motion||[]).flatMap(effect=>effect.type==='path'?[effect.pathId]:[])]
      .filter(Boolean).every(id => ids.has(id!));
  }
  private validateReferences(element: NativeSkeleton) {
    const target = (id: string) => this.changes.get(id) || this.base.get(id);
    const endpoints = element.connection ? [element.connection.start.id, element.connection.end.id]
      : [element.start?.id, element.end?.id].filter(Boolean) as string[];
    for (const id of endpoints) {
      if (id === element.id || !["rectangle", "ellipse", "diamond", "text", "image", "library", "line"].includes(String(target(id)?.type))) {
        throw new Error(`元素 ${element.id} 的端点不可绑定`);
      }
      if (element.connection && (!hasConnectionOutline(target(id)!) || target(id)?.angle)) {
        const subject = target(id)!;
        const detail = subject.angle ? `目标 ${id} 带旋转角度；保留其图形，用已输出的紧贴图形的透明、未旋转形状作为 connection 端点`
          : `目标 ${id} 是开放轮廓；若它是时序生命线，消息必须保留所在时间行的 points，并用 start/end:{id} 引用生命线，不使用 connection 或 side；其他组合图形需输出透明、未旋转的闭合主体作为端点`;
        throw new Error(`元素 ${element.id} 的声明式端点不可绑定：${detail}`);
      }
    }
    if (element.connection?.channels?.some(channel => channel.of !== 'scene' && channel.of.some(id =>
      id === element.id || (!target(id) || (!hasConnectionOutline(target(id)!) && target(id)?.type !== 'frame')) || target(id)?.angle))) {
      throw new Error(`元素 ${element.id} 的通道引用无效`);
    }
    if (element.frameId && (element.frameId === element.id || target(element.frameId)?.type !== "frame")) {
      throw new Error(`元素 ${element.id} 的 frameId 无效`);
    }
    if (element.children?.some(id => id === element.id || target(id)?.type === "frame")) throw new Error("不支持自身引用或嵌套区域框");
    if (element.contentRows?.flat().some(id => !element.children?.includes(id) || !target(id)
      || ['arrow', 'line', 'frame'].includes(String(target(id)?.type)))) throw new Error(`元素 ${element.id} 的内部行必须引用实际主体`);
    // Row coordination is optional. Existing coordinates and containment are
    // sufficient for a valid scene, including intermediate streamed records.
    // Validate explicit rows above; never require an extra layout declaration
    // merely because a child uses structured card content.
    if (element.contentSlots) {
      const slots = element.contentSlots;
      if ([slots.title, slots.body, slots.footer].filter(Boolean).some(id => target(id!)?.type !== 'text')
        || slots.supplementalArtwork && target(slots.supplementalArtwork)?.type !== 'library'
        || slots.artwork.some(id => !['rectangle', 'ellipse', 'diamond', 'text', 'line', 'library'].includes(String(target(id)?.type)))) {
        throw new Error(`元素 ${element.id} 的组合内容角色无效`);
      }
    }
    if (element.label) {
      const labelId = this.labelId(element.id);
      const existing = target(labelId);
      if (existing && (!('containerId' in existing) || existing.containerId !== element.id)) throw new Error("标签 ID 与独立元素冲突");
      if (this.changes.has(labelId)) throw new Error("同一标签不能同时通过形状和文字更新");
    }
  }
  /** Check resolvable references before streaming them into the browser. */
  assertRenderable(defer?: (element: NativeSkeleton) => boolean) {
    // Later edit records may repair an endpoint's rotation/type or its owned
    // content. The immutable base is not the final reference target. Scope and
    // material permissions remain enforced on accept; final references below
    // are always checked before a scene can be committed.
    if (this.base.size) return;
    this.changes.forEach(element => { if (this.ready(element) && !defer?.(element)) this.validateReferences(element); });
  }
  /** Clean non-essential dangling metadata (children, contentRows, bad channels,
   * invalid frameId) without inventing content or dropping valid subjects. */
  sanitizeMetadata() {
    expandGroupMembership(this.changes, this.base, this.removed);
    normalizeSceneChannelScope(this.changes, this.ids());
    const ids = this.ids();
    const target = (id: string) => this.changes.get(id) || this.base.get(id);
    for (const [id, raw] of [...this.changes.entries()]) {
      let element = raw;
      let dirty = false;
      if (element.frameId && (element.frameId === id || !ids.has(element.frameId) || target(element.frameId)?.type !== 'frame')) {
        element = { ...element, frameId: null };
        dirty = true;
      }
      if (element.children) {
        const validChildren = [...new Set(element.children.filter(child =>
          child !== id && ids.has(child) && target(child)?.type !== 'frame'))];
        if (validChildren.length !== element.children.length) {
          element = { ...element, children: validChildren };
          if (element.contentLayout && !validChildren.length) {
            const { contentLayout: unused, ...rest } = element; void unused;
            element = rest;
          }
          dirty = true;
        }
      }
      if (element.contentRows) {
        const childSet = new Set(element.children || []);
        const seen = new Set<string>();
        const rows = element.contentRows
          .map(row => row.filter(item => {
            if (seen.has(item) || !childSet.has(item) || !ids.has(item)) return false;
            const t = target(item);
            if (!t || ['arrow', 'line', 'frame'].includes(String(t.type))) return false;
            seen.add(item);
            return true;
          }))
          .filter(row => row.length > 0);
        if (JSON.stringify(rows) !== JSON.stringify(element.contentRows)) {
          if (rows.length) element = { ...element, contentRows: rows };
          else { const { contentRows: unused, ...rest } = element; void unused; element = rest; }
          dirty = true;
        }
      }
      if (element.connection?.channels?.length) {
        const validChannels = element.connection.channels.filter(channel =>
          channel.of === 'scene' || channel.of.every(ref =>
            ref !== id && ids.has(ref) && target(ref)
            && (hasConnectionOutline(target(ref)!) || target(ref)?.type === 'frame')
            && !target(ref)?.angle));
        if (validChannels.length !== element.connection.channels.length) {
          const { channels: unused, ...restConn } = element.connection; void unused;
          element = {
            ...element,
            connection: validChannels.length ? { ...restConn, channels: validChannels } : restConn,
          };
          dirty = true;
        }
      }
      if (element.contentSlots) {
        const slots = element.contentSlots;
        const slotsInvalid = [slots.title, slots.body, slots.footer].filter(Boolean).some(ref => !ids.has(ref!) || target(ref!)?.type !== 'text')
          || (slots.supplementalArtwork && (!ids.has(slots.supplementalArtwork) || target(slots.supplementalArtwork)?.type !== 'library'))
          || slots.artwork.some(ref => !ids.has(ref) || !['rectangle', 'ellipse', 'diamond', 'text', 'line', 'library'].includes(String(target(ref)?.type)));
        if (slotsInvalid) {
          const { contentSlots: unused, ...rest } = element; void unused;
          element = rest;
          dirty = true;
        }
      }
      if (element.label) {
        const labelId = this.labelId(id);
        const existing = target(labelId);
        const conflict = (existing && (!('containerId' in existing) || existing.containerId !== id)) || this.changes.has(labelId);
        if (conflict) {
          const { label: unused, ...rest } = element; void unused;
          element = rest;
          dirty = true;
        }
      }
      if (element.motion?.length) {
        const validMotion = element.motion.filter(effect =>
          effect.type !== 'path' || (ids.has(effect.pathId) && ['arrow', 'line'].includes(String(target(effect.pathId)?.type))));
        if (validMotion.length !== element.motion.length) {
          element = { ...element, motion: validMotion.length ? validMotion : null };
          dirty = true;
        }
      }
      if (dirty) this.changes.set(id, element);
    }
  }
  /** Best-effort salvage before failing a nearly complete diagram: drops only
   * individual broken arrows/elements whose references cannot be resolved,
   * never modifying user base elements or weakening selection scope. */
  salvage(title?: string) {
    if (title && !this.title) this.title = title;
    this.sanitizeMetadata();
    let changed = true;
    while (changed) {
      changed = false;
      const ids = this.ids();
      const target = (id: string) => this.changes.get(id) || this.base.get(id);
      for (const [id, element] of [...this.changes.entries()]) {
        // Check explicit endpoint bindings or declarative connections.
        const missingConn = element.connection
          ? [element.connection.start.id, element.connection.end.id].some(ref =>
              !ids.has(ref) || ref === id || !target(ref) || !hasConnectionOutline(target(ref)!) || Boolean(target(ref)?.angle))
          : false;
        if (missingConn) {
          this.changes.delete(id);
          changed = true;
          continue;
        }
        if (!element.connection && (element.start || element.end)) {
          const invalidEnd = [element.start?.id, element.end?.id].some(ref =>
            ref && (!ids.has(ref) || ref === id
              || !['rectangle', 'ellipse', 'diamond', 'text', 'image', 'library', 'line'].includes(String(target(ref)?.type))));
          if (invalidEnd) {
            this.changes.delete(id);
            changed = true;
            continue;
          }
        }
        try {
          this.validateReferences(element);
        } catch {
          this.changes.delete(id);
          changed = true;
        }
      }
      if (changed) this.sanitizeMetadata();
    }
    this.finished = true;
  }
  assertComplete() {
    if (!this.finished) throw new Error("模型没有完成场景");
    // A validated composition owns its cards, text and connectors. Artwork is
    // optional; an empty primitive delta is not an empty composition.
    if (!this.ids().size && !this.composition?.subjects.length && !(this.base.size && this.removed.size)) throw new Error("模型没有生成可显示内容");
    if (!this.ids().size && this.composition) parseCompositionPlan(this.composition);
    const ids = this.ids();
    const finalElements=[...ids].flatMap(id=>{
      const old=this.base.get(id),change=this.changes.get(id),element=change||old;
      return element?[{...old,...element,motion:effectiveNativeMotion(element,old)||null}]:[];
    });
    assertNativeMotionReferences(finalElements);
    const missing = [...this.changes.values()].flatMap(element => {
      const refs = [element.start?.id, element.end?.id, element.frameId, ...(element.children || []), ...connectionReferences(element.connection)]
        .filter((id): id is string => Boolean(id) && !ids.has(id!));
      return refs.length ? [`元素 ${element.id} 存在无效引用：${[...new Set(refs)].join('、')}`] : [];
    });
    if (missing.length) throw new Error(missing.slice(0, 12).join('；'));
    this.changes.forEach(element => {
      this.validateReferences(element);
    });
    // Preserved connectors must not be orphaned by a deletion.
    const retainedIds=this.ids();
    this.base.forEach(element => {
      if (!retainedIds.has(element.id) || this.changes.has(element.id)) return;
      const start = element.startBinding as { elementId?: string } | null;
      const end = element.endBinding as { elementId?: string } | null;
      // A deleted frame is unwrapped, not an instruction to delete its members.
      if ([start?.elementId, end?.elementId, element.frameId].filter(Boolean).some(id => !retainedIds.has(String(id)) &&
        !(id === element.frameId && this.removed.has(String(id))))) {
        throw new Error(`删除导致保留元素 ${element.id} 的绑定失效`);
      }
    });
  }
}
