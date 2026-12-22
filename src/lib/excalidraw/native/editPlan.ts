import { captionOwner, deletionDependencies, type SceneElement } from './design';
import { elementContent } from './elementContent';
import { decorationOwner, isStyleDecoration } from '../style/metadata';
import { libraryInstanceId } from '../library/catalog';
import { endpointIds } from './pathObstacles';

const visible = (e: SceneElement) => !e.isDeleted && !isStyleDecoration(e);
const content = (e: SceneElement) => elementContent({ ...e, isDeleted: false });
export type ChangeKind = 'added' | 'modified' | 'removed';

export function editChanges(original: readonly SceneElement[], edited: readonly SceneElement[]) {
  const remaining = new Map(original.filter(visible).map(element => [element.id, element]));
  const changes = new Map<string, ChangeKind>();
  for (const element of edited.filter(visible)) {
    const before = remaining.get(element.id);
    if (!before) changes.set(element.id, 'added');
    else if (content(before) !== content(element)) changes.set(element.id, 'modified');
    remaining.delete(element.id);
  }
  for (const id of remaining.keys()) changes.set(id, 'removed');
  return changes;
}

export interface EditGroup {
  id: string;
  ids: string[];
  title: string;
  locked: boolean;
  outside: boolean;
}

function owners(e: SceneElement) {
  return [e.containerId, e.frameId, captionOwner(e), libraryInstanceId(e), ...(Array.isArray(e.groupIds) ? e.groupIds.map(id => 'group:' + id) : [])]
    .filter((id): id is string => typeof id === 'string');
}

/** Join both versions of an attachment. A detached label still depends on its old host.
 * Unchanged nodes do not join every modified edge in the graph. */
export function planEdits(original: SceneElement[], edited: SceneElement[], scope: string[] = [], atomic = false) {
  for (const scene of [original, edited]) {
    if (new Set(scene.map(e => e.id)).size !== scene.length) throw Error('Duplicate element ID');
  }
  const changes = editChanges(original, edited);
  const before = new Map(original.filter(visible).map(e => [e.id, e]));
  const after = new Map(edited.filter(visible).map(e => [e.id, e]));
  const selected = new Set(scope);
  // A scoped deletion may necessarily remove an attached connector, its
  // label, or clean a reverse binding on an unselected endpoint. Do not treat
  // that structural maintenance as permission to edit the endpoint itself.
  const removed = deletionDependencies(before,[...selected].filter(id=>before.has(id)&&!after.has(id)));
  function deletionMaintenance(old:SceneElement) {
    const next = after.get(old.id);
    if (!next) return removed.has(old.id);
    const expected = {...old};
    if (Array.isArray(old.boundElements)) {
      expected.boundElements=old.boundElements.filter(item=>!removed.has(item.id));
    }
    if (typeof old.frameId==='string' && removed.has(old.frameId)) expected.frameId=null;
    return content(expected)===content(next);
  }
  const geometry = ['x','y','width','height','angle','points'] as const;
  const differs = (a:SceneElement|undefined,b:SceneElement|undefined,fields:readonly string[]) =>
    !!a && !!b && fields.some(key=>JSON.stringify(a[key])!==JSON.stringify(b[key]));
  const without = (element:SceneElement,fields:readonly string[]) =>
    content(Object.fromEntries(Object.entries(element).filter(([key])=>!fields.includes(key))) as SceneElement);
  const maintenanceGeometry = ['x','y','width','height','points'] as const;
  // In scoped edits the compiler may move previously bound connectors as part
  // of moving a selected endpoint. Let only their path/contact geometry vary;
  // never accept an unselected connector's new destination or appearance.
  const following = new Set<string>();
  for(const [id,old] of before){
    const next=after.get(id);
    if(!next || old.type!=='arrow' || !changes.has(id)) continue;
    const contacts=endpointIds(old);
    if(!contacts.some(target=>target&&selected.has(target)&&differs(before.get(target),after.get(target),geometry))) continue;
    if(JSON.stringify(contacts)!==JSON.stringify(endpointIds(next))) continue;
    if(without(old,[...maintenanceGeometry,'startBinding','endBinding','start','end'])===
       without(next,[...maintenanceGeometry,'startBinding','endBinding','start','end'])) following.add(id);
  }
  function relationMaintenance(old:SceneElement) {
    const next=after.get(old.id);
    if(!next)return false;
    if(following.has(old.id))return true;
    // A caption of a following connector may move to remain attached, but its
    // content, style and ownership are deliberately excluded from permission.
    const owner=String(old.containerId||captionOwner(old)||'');
    if(owner && following.has(owner) && old.type==='text' &&
       without(old,maintenanceGeometry)===without(next,maintenanceGeometry)) return true;
    // Editing selected bound text may resize its host without changing its
    // origin, style or relation graph.
    if(Array.isArray(old.boundElements)&&old.boundElements.some(item=>item.type==='text'&&selected.has(item.id)&&
      after.get(item.id)?.containerId===old.id)&&without(old,['width','height'])===without(next,['width','height'])) return true;
    if(without(old,['boundElements'])!==without(next,['boundElements']))return false;
    const previous=(Array.isArray(old.boundElements)?old.boundElements:[]) as {id:string;type:string}[];
    const current=(Array.isArray(next.boundElements)?next.boundElements:[]) as {id:string;type:string}[];
    const key=(item:{id:string;type:string})=>JSON.stringify(item);
    const oldKeys=new Set(previous.map(key)),newKeys=new Set(current.map(key));
    const attached=(scene:Map<string,SceneElement>,item:{id:string;type:string})=>{
      const reference=scene.get(item.id);
      return item.type==='arrow' && reference?.type==='arrow' && endpointIds(reference).includes(old.id);
    };
    // A reverse reference may only follow an actual changed connector's
    // endpoint, never a made-up dependency or arbitrary bound label edit.
    return previous.filter(item=>!newKeys.has(key(item))).every(item=>changes.has(item.id)&&attached(before,item)&&!attached(after,item))
      && current.filter(item=>!oldKeys.has(key(item))).every(item=>changes.has(item.id)&&!attached(before,item)&&attached(after,item))
      && new Set(current.map(item=>item.id)).size===current.length;
  }
  const protectedIds = new Set([...before.values()].filter(e => e.locked).map(e => e.id));
  const captions = new Map<string, string>();
  for (const element of [...before.values(), ...after.values()]) {
    if (typeof element.containerId === 'string' && typeof element.text === 'string') {
      captions.set(element.containerId, element.text);
    }
  }
  // Free-standing card headings have no containerId. Use the topmost
  // enclosed text as a display hint only. It grants no edit permissions.
  function heading(card: SceneElement | undefined) {
    if (card?.type !== 'rectangle' || card.angle) return;
    return [...after.values()].filter(e => e.type === 'text' && !e.containerId && !e.angle &&
      Number(e.x) >= Number(card.x) && Number(e.y) >= Number(card.y) &&
      Number(e.x)+Number(e.width)<=Number(card.x)+Number(card.width) &&
      Number(e.y)+Number(e.height)<=Number(card.y)+Number(card.height))
      .sort((a,b)=>Number(a.y)-Number(b.y))[0]?.text;
  }
  const links = new Map<string, Set<string>>();
  function join(a: string, b: string) {
    if (!links.has(a)) links.set(a, new Set());
    if (!links.has(b)) links.set(b, new Set());
    links.get(a)!.add(b);
    links.get(b)!.add(a);
  }
  for (const e of [...before.values(), ...after.values()]) {
    if (!changes.has(e.id)) continue;
    for (const owner of owners(e)) join(e.id, owner);
    for (const other of endpointIds(e)) if (other && (changes.has(other) || selected.has(other))) join(e.id, other);
    for (const bound of Array.isArray(e.boundElements) ? e.boundElements : []) {
      if (changes.has(bound.id)) join(e.id, bound.id);
    }
  }
  if (atomic) {
    const [first, ...others] = changes.keys();
    for (const key of others) join(first, key);
  }
  const groups: EditGroup[] = [];
  const seen = new Set<string>();
  for (const id of changes.keys()) {
    if (seen.has(id)) continue;
    const component = new Set([id]);
    for (const key of component) {
      seen.add(key);
      for (const other of links.get(key) ?? []) component.add(other);
    }
    const ids = [...component].filter(key => changes.has(key));
    const titles = ids.map(key => after.get(key)?.text || before.get(key)?.text || captions.get(key) || after.get(key)?.name || heading(after.get(key)));
    const title = String(titles.find(Boolean) || id).replace(/\s+/g, ' ').slice(0, 45);
    const locked = [...component].some(key => protectedIds.has(key));
    const outside = !!scope.length && (![...component].some(key => selected.has(key)) || ids.some(key => {
      const old = before.get(key);
      return old && !selected.has(key) && !owners(old).some(owner => selected.has(owner)) && !deletionMaintenance(old) && !relationMaintenance(old);
    }));
    groups.push({ id, ids, title, locked, outside });
  }
  const defaults = groups.filter(g => !g.locked && !g.outside).map(g => g.id);
  function select(accepted: readonly string[]) {
    const keys = new Set(accepted);
    const chosen = groups.filter(g => keys.has(g.id));
    if (chosen.length !== keys.size || chosen.some(g => g.locked)) throw Error('Unknown or locked edit group');
    const ids = new Set(chosen.flatMap(group => group.ids));
    const approved = (e: SceneElement) => ids.has(decorationOwner(e) ?? e.id);
    if (!ids.size) return { elements: original, changes: new Map<string, ChangeKind>() };
    // Keep the original z-order and versions for every declined edit, including removals.
    const replacements = new Map(edited.filter(approved).map(e => [e.id, e]));
    const existing = new Set(original.map(e => e.id));
    const elements = ids.size === changes.size ? edited : [
      ...original.flatMap(e => approved(e) ? replacements.get(e.id) ?? [] : e),
      ...edited.filter(e => approved(e) && !existing.has(e.id)),
    ];
    return { elements, changes: new Map([...changes].filter(([key]) => ids.has(key))) };
  }
  return { groups, defaults, select, changes };
}
export type EditPlan = ReturnType<typeof planEdits>;
