import type { SceneElement } from './design';
import { inspectNativeReadability } from './inspection';
import { frontOcclusions, type PreviewIssue } from './previewOcclusion';
import {elementContent} from './elementContent';

type PreviewSignature = Map<string, string>;

function visualSignature(scene: readonly SceneElement[]): PreviewSignature {
  return new Map(scene.filter(element => !element.isDeleted).map(element => [
    element.id,
    elementContent(element),
  ]));
}

function changedSince(reference: PreviewSignature, next: PreviewSignature) {
  const changed = new Set([...reference.keys(), ...next.keys()].filter(id => reference.get(id) !== next.get(id)));
  const oldOrder = [...reference.keys()].filter(id => next.has(id));
  const newOrder = [...next.keys()].filter(id => reference.has(id));
  newOrder.forEach((id, index) => {
    if (id !== oldOrder[index]) changed.add(id);
  });
  return changed;
}

function issueKey(issue: PreviewIssue) {
  return JSON.stringify([issue.kind, ...[...issue.elementIds].sort()]);
}

function previewIssues(scene: readonly SceneElement[], touched?: ReadonlySet<string>) {
  return [...inspectNativeReadability(scene, touched), ...frontOcclusions(scene, touched)];
}

function groups(element: SceneElement) {
  return Array.isArray(element.groupIds) ? element.groupIds as string[] : [];
}

function references(element: SceneElement) {
  const target = (value: unknown) => (value as { elementId?: string } | null)?.elementId;
  const caption = (element.customData as { autoFlowConnectorCaption?: { arrowId: string } } | undefined)?.autoFlowConnectorCaption;
  return [element.containerId, element.frameId, target(element.startBinding), target(element.endBinding), caption?.arrowId]
    .filter((id): id is string => typeof id === 'string');
}

function overlaps(a: SceneElement, b: SceneElement) {
  const box = (element: SceneElement) => {
    const x = Number(element.x), y = Number(element.y);
    return { x, y, right: x + Number(element.width), bottom: y + Number(element.height) };
  };
  const newBox = box(a), oldBox = box(b);
  if (b.type === 'frame' || (b.customData as { nativeScope?: unknown } | undefined)?.nativeScope) return false;
  const contained = oldBox.x <= newBox.x && oldBox.y <= newBox.y && oldBox.right >= newBox.right && oldBox.bottom >= newBox.bottom;
  if (contained && b.type === 'rectangle' && !b.boundElements
    && Number(b.width) * Number(b.height) > 4 * Number(a.width) * Number(a.height)) return false;
  return newBox.x < oldBox.right && oldBox.x < newBox.right && newBox.y < oldBox.bottom && oldBox.y < newBox.bottom;
}

function independentAdditions(candidate: SceneElement[], shown: SceneElement[], held: Set<string>, locked: Set<string>) {
  const heldGroups = new Set([...candidate, ...shown].filter(element => held.has(element.id)).flatMap(groups));
  const visible = shown.filter(element => !element.isDeleted);
  const shownSignatures = visualSignature(shown);
  const viableReferences = new Set([...visualSignature(candidate)].filter(([id, signature]) =>
    !held.has(id) && signature === shownSignatures.get(id)).map(([id]) => id));
  const known = new Set(shown.map(element => element.id));
  const additions = candidate.filter(element => !element.isDeleted && !known.has(element.id) && !locked.has(element.id));
  const allowed = new Set(additions.filter(element => !groups(element).some(group => heldGroups.has(group))
    && !held.has(element.id) && (['arrow', 'line'].includes(element.type) || !visible.some(existing => overlaps(element, existing)))).map(element => element.id));
  let previousSize = -1;
  // If a compound element is deferred, defer the associated labels and bindings too.
  while (previousSize !== allowed.size) {
    previousSize = allowed.size;
    const incompleteGroups = new Set(additions.filter(element => !allowed.has(element.id)).flatMap(groups));
    for (const element of additions) {
      if (!allowed.has(element.id)) continue;
      if (groups(element).some(group => incompleteGroups.has(group))
        || references(element).some(id => !allowed.has(id) && !viableReferences.has(id))) {
        allowed.delete(element.id);
      }
    }
  }
  const scene = [...shown, ...additions.filter(element => allowed.has(element.id))];
  const visibleIds = new Set(scene.filter(element => !element.isDeleted).map(element => element.id));
  const candidateById = new Map(candidate.map(element => [element.id, element]));
  return scene.map(element => {
    type Binding = { id: string; type: string };
    const original = element.boundElements as Binding[] | null | undefined;
    const proposed = candidateById.get(element.id)?.boundElements as Binding[] | null | undefined;
    const newReferences = viableReferences.has(element.id)
      ? proposed?.filter(item => allowed.has(item.id) && !original?.some(previous => previous.id === item.id)) ?? [] : [];
    if (!newReferences.length && !original?.some(item => !visibleIds.has(item.id))) return element;
    const boundElements = [...(original ?? []).filter(item => visibleIds.has(item.id)), ...newReferences];
    return { ...element, boundElements };
  });
}

/** Apply readable scene updates, including measured reflow. Defer conflicting
 * components together without freezing every previously displayed element. */
export class NativePreview {
  private baseline?: PreviewSignature;
  private baselineIssues?: Set<string>;
  private shown?: PreviewSignature;
  private shownElements: SceneElement[] = [];
  private locked = new Set<string>();

  accept(candidate: SceneElement[], base: readonly SceneElement[]) {
    this.baseline ??= visualSignature(base);
    const prior = this.shown ?? this.baseline;
    let elements = candidate;
    let next = visualSignature(elements);
    if (!next.size) return;
    const held = new Set<string>();
    const previous = this.shown ? this.shownElements : [...base];
    const conflicts = (scene: SceneElement[], touched: Set<string>) => {
      const issues = previewIssues(scene, touched);
      if (!issues.length) return issues;
      const baseIssues = this.baselineIssues ??= new Set(previewIssues(base).map(issueKey));
      return issues.filter(issue => !baseIssues.has(issueKey(issue)));
    };
    // Let unrelated parts continue even if a new node or connection is premature.
    const initialIssues = conflicts(elements, changedSince(prior, next));
    for (const issue of initialIssues) {
      const [a, b] = issue.elementIds;
      if (issue.kind !== 'text-overlap') held.add(a);
      else if (!prior.has(a) || !prior.has(b)) {
        if (!prior.has(a)) held.add(a);
        if (!prior.has(b)) held.add(b);
      } else {
        held.add(a);
        held.add(b);
      }
    }
    if (held.size) {
      elements = independentAdditions(candidate, previous, held, this.locked);
      next = visualSignature(elements);
    }

    const changed = changedSince(prior, next);
    if (!changed.size) return;
    if (held.size && conflicts(elements, changed).length) return;

    this.shown = next;
    this.shownElements = elements;
    changed.forEach(id => this.locked.add(id));
    return elements;
  }
}
