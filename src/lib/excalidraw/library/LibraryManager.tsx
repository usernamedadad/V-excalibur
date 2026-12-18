"use client";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import {useLanguage} from '@/components/LanguageProvider';
import { ArrowUpRight, Download, LoaderCircle, Package, Star, X } from "lucide-react";
import SearchField from '@/components/ui/SearchField';
import SegmentedControl from '@/components/workbench/SegmentedControl';
import { ChoiceSelect } from '@/components/ui/choice-select';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import type { LibraryItems } from "@excalidraw/excalidraw/types";
import { toast } from "sonner";
import { catalogItems,libraryCatalog } from "./catalog";
import { materialPolicy } from './curation';
import { localLibrary } from "./load";
import { nameLibraryItem, readLibraryMetadata } from "./personal";
import type { LibraryMetadata } from "./metadata";
import LibraryPreview from "./LibraryPreview";
import LibraryDetails from "./LibraryDetails";
import LibraryCategoryFilter from './LibraryCategoryFilter';
import {browseCategories,browseCategory,type BrowseCategory,type BrowseGroup} from './browseCategories';
import {builtinDefinition} from './builtinSelection';
import {searchQuery, searchScore, searchTerms} from './search';
import {downloadFile} from '@/lib/export/download';
import {libraryScope,type LibraryScope} from './ownership';
import './library-browser.css';

const categoryGroups = new Map(browseCategories.map(entry => [entry.id, entry.group]));
const packs = new Map(libraryCatalog.packs.map(pack => [pack.id, pack]));

// Keep a small, stable starter shelf. Searches, category filters and personal
// preferences retain their own ordering.
const starters=new Map([
  'lib-architecture-2','lib-architecture-1','lib-logos-12','lib-software-logos-12',
  'lib-software-logos-5','lib-aws-architecture-87','lib-system-symbols-46','lib-system-symbols-42',
  'lib-system-symbols-45','lib-system-symbols-11','lib-system-symbols-13','lib-system-symbols-79',
  'lib-logos-19','lib-logos-18','lib-logos-10','lib-technology-logos-3','lib-software-logos-6',
  'lib-architecture-0',
].map((id,i)=>[id,i]));

export default function LibraryManager() {
  const en=useLanguage().locale==='en';
  const detailTrigger = useRef<HTMLButtonElement>(null);
  const packTrigger = useRef<HTMLButtonElement>(null);
  const packBar = useRef<HTMLElement>(null);
  const packBarId = useId();
  const focusPack = useRef<'trigger' | number | null>(null);
  const exporting = useRef(false);
  const [busy, setBusy] = useState(false), [loading, setLoading] = useState(true);
  const [items, setItems] = useState<LibraryItems>([]);
  const [metadata, setMetadata] = useState<Record<string, LibraryMetadata>>({});
  const [active, setActive] = useState(""), [query, setQuery] = useState("");
  const [tab, setTab] = useState<LibraryScope>("builtin"), [limit,setLimit] = useState(30);
  const [group, setGroup] = useState<BrowseGroup | ''>('');
  const [category, setCategory] = useState<BrowseCategory>('all');
  const [collection,setCollection]=useState('all'),[kind,setKind]=useState('all');
  const [selection, setSelection] = useState<Set<string> | null>(null);
  const [packError, setPackError] = useState(false);
  const packing = selection !== null;
  const pickedCount = selection?.size ?? 0;
  const cancelPack = () => {
    focusPack.current = 'trigger';
    setPackError(false);
    setSelection(null);
  };
  useEffect(() => {
    if (focusPack.current === null) return;
    if (focusPack.current === 'trigger') packTrigger.current?.focus();
    else {
      const buttons = packBar.current?.querySelectorAll<HTMLButtonElement>('[data-pack-remove]');
      (buttons?.[focusPack.current] ?? buttons?.[buttons.length - 1] ?? packBar.current)?.focus();
    }
    focusPack.current = null;
  }, [selection]);

  async function exportSelection() {
    if (!selection?.size || busy || exporting.current) return;
    exporting.current = true;
    setPackError(false);
    setBusy(true);
    try {
      const { serializeLibraryAsJSON } = await import('@excalidraw/excalidraw');
      const picked = items.filter(item => selection.has(item.id)).map(item => ({ ...item, name: label(item.id) }));
      if (picked.length !== selection.size) throw new Error('Some selected assets are unavailable');
      downloadFile(new Blob([serializeLibraryAsJSON(picked)], { type: 'application/json' }), 'V-Excalibur.excalidrawlib');
      cancelPack();
      toast.success(en ? `Download started · ${picked.length} assets` : `已发起下载 · ${picked.length} 项素材`);
    } catch { setPackError(true); }
    finally { exporting.current = false; setBusy(false); }
  }
  useEffect(() => {
    let cancelled = false;
    void Promise.all([localLibrary(), readLibraryMetadata()]).then(([library, saved]) => {
      if (cancelled) return;
      setItems(library); setMetadata(saved);
      setActive('');
      setLoading(false);
    }).catch(() => {toast.error(en?"Could not load assets":"素材库读取失败");setLoading(false);});
    return () => { cancelled = true; };
  }, [en]);
  const itemsById = useMemo(() => new Map(items.map(item => [item.id, item])), [items]);
  const label = (id: string) => metadata[id]?.name || catalogItems.get(id)?.name || itemsById.get(id)?.name || "未命名素材";
  const belongs = (id: string, value: typeof tab) => libraryScope(itemsById.get(id)!) === value;
  const counts = useMemo(() => {
    const next = Object.fromEntries(browseCategories.map(entry => [entry.id, 0])) as Record<BrowseCategory, number>;
    for (const item of items) {
      if (!catalogItems.has(item.id)) continue;
      next.all++;
      const category = browseCategory(item.id);
      if (category) next[category]++;
    }
    return next;
  }, [items]);
  const indexed = useMemo(() => items.map(item => {
    const id = item.id, def = builtinDefinition(id), saved = metadata[id], builtin = catalogItems.get(id);
    return { item, fields: searchTerms(saved?.name || builtin?.name || item.name || '', [
      ...(saved?.aliases || []), ...(materialPolicy(id)?.aliases || []), ...(def?.aliases || []),
      ...(def?.searchTerms || []), builtin?.name || '', item.name || '',
    ]) };
  }), [items, metadata]);
  const search = searchQuery(query);
  const visible = indexed.filter(({item}) => belongs(item.id, tab)
    && (tab !== 'builtin' || matchesCategory(item.id, group, category))
    && (tab !== 'builtin' || collection === 'all' || catalogItems.get(item.id)?.packId === collection)
    && (kind === 'all' || Boolean(builtinDefinition(item.id)?.template) === (kind === 'templates')))
    .map(({item,fields}) => ({item, score: searchScore(search, fields)}))
    .filter(entry => entry.score > 0)
    .sort((a,b) => b.score - a.score || Number(!!metadata[b.item.id]?.preferred) - Number(!!metadata[a.item.id]?.preferred))
    .map(entry => entry.item);
  if (tab === 'builtin' && !group && !search.key && collection === 'all' && kind === 'all') {
    const rank=(id:string)=>metadata[id]?.preferred?-1:starters.get(id)??starters.size;
    visible.sort((a,b)=>rank(a.id)-rank(b.id));
  }
  const activeItem = itemsById.get(active);
  const collections = useMemo(() => {
    const ids = new Set<string>();
    for (const item of items) {
      const packId = catalogItems.get(item.id)?.packId;
      if (packId && matchesCategory(item.id, group, category)) ids.add(packId);
    }
    return libraryCatalog.packs.filter(pack => ids.has(pack.id));
  }, [items, group, category]);
  const source = activeItem && packs.get(catalogItems.get(activeItem.id)?.packId ?? '');
  const save = async (input:Omit<LibraryMetadata,"updatedAt">) => {
    if (!active || busy) return;
    if (input.aliases.length > 10 || input.aliases.some(value => value.length > 80)) { toast.error(en?"Use up to 10 aliases of 80 characters each.":"最多填写 10 个别名，每个不超过 80 字"); return; }
    setBusy(true);
    try {
      await nameLibraryItem(active, input);
      const [library, saved] = await Promise.all([localLibrary(), readLibraryMetadata()]);
      setItems(library); setMetadata(saved);
      setActive('');
      toast.success(en?"Asset saved":input.preferred ? "已保存，下次 AI 优先使用此素材" : "素材设置已保存");
    } catch { toast.error(en?"Could not save. Check the name and browser storage.":"保存失败，请检查素材名称和浏览器存储空间。"); }
    finally { setBusy(false); }
  };
  const switchTab=(next:typeof tab)=>{if(busy)return;setTab(next);setLimit(30);setActive('');setCollection('all');setKind('all');};
  const hasFilters = Boolean(group || collection !== 'all' || kind !== 'all');
  const chooseCategory = (value: BrowseCategory) => { setCategory(value); setCollection('all'); setLimit(30); };
  const chooseGroup = (value: BrowseGroup | '') => { setGroup(value); chooseCategory('all'); };
  const resetFilters = () => { chooseGroup(''); setKind('all'); };
  return <div className="library-hub" onKeyDown={event => {
    if (event.key !== 'Escape' || event.defaultPrevented || !packing || busy) return;
    if (event.target instanceof Element && event.target.closest('input, textarea, [role="combobox"], [role="listbox"], [role="dialog"]')) return;
    event.preventDefault();
    cancelPack();
  }}>
    <div className="wb-toolbar library-hub-toolbar">
      <SegmentedControl label={en?'Asset collection':'素材范围'} value={tab} onChange={switchTab} disabled={busy || loading} options={[
        { value: 'builtin', label: <>{en?'Built-in':'内置素材'} <small>{counts.all}</small></> },
        { value: 'imported', label: <>{en?'Imported':'外部素材'} <small>{items.filter(item=>libraryScope(item)==='imported').length}</small></> },
        { value: 'personal', label: <>{en?'Personal':'我的素材'} <small>{items.filter(item=>libraryScope(item)==='personal').length}</small></> },
      ]}/>
      <SearchField value={query} onValueChange={value => { setQuery(value); setLimit(30); }} label={en?'Search assets':'搜索素材'}/>
    </div>
    {tab === 'builtin' && <LibraryCategoryFilter group={group} value={category} counts={counts} disabled={busy || loading}
      onGroupChange={chooseGroup} onChange={chooseCategory}/>}
    <div className="library-results">
      <div className="library-results-leading">
        <p className="library-result-count" role="status">{loading ? (en?'Loading…':'正在读取素材…') : (en?`${visible.length} items`:`${visible.length} 项素材`)}</p>
        <button ref={packTrigger} type="button" className="workbench-button is-outline library-pack-toggle"
          disabled={loading || busy} aria-pressed={packing} aria-controls={packing ? packBarId : undefined}
          onClick={() => { if (packing) cancelPack(); else setSelection(new Set()); }}>
          <Package size={15} aria-hidden="true"/>{en ? 'Create pack' : '打包素材'}
        </button>
      </div>
      {tab === 'builtin' && <div className="library-filter-options">
        <ChoiceSelect label={en?'Source':'素材来源'} placeholder={en?'All sources':'全部来源'} value={collection} disabled={busy || loading}
          options={[{ value: 'all', label: en?'All sources':'全部来源' }, ...collections.map(pack => ({ value: pack.id, label: pack.name }))]}
          onChange={value => { setCollection(value); setLimit(30); }}/>
        <ChoiceSelect label={en?'Type':'素材类型'} placeholder={en?'All types':'全部类型'} value={kind} disabled={busy || loading}
          options={[{ value: 'all', label: en?'All types':'全部类型' }, { value: 'artwork', label: en?'Icons and components':'图标与组件' }, { value: 'templates', label: en?'Templates':'组合模板' }]}
          onChange={value => { setKind(value); setLimit(30); }}/>
        {hasFilters && <button type="button" className="library-clear" onClick={resetFilters}>{en?'Clear filters':'清除筛选'}</button>}
      </div>}
    </div>
    {selection && <section id={packBarId} ref={packBar} tabIndex={-1} className="library-pack-bar"
      aria-label={en ? 'Asset pack' : '素材打包'} aria-busy={busy}>
      <div className="library-pack-line">
        <p className="library-pack-count" role="status">
          <strong>{en ? `${pickedCount} selected` : `已选 ${pickedCount} 项`}</strong>
          <span className="library-pack-format">.excalidrawlib</span>
        </p>
        <div className="library-pack-actions">
          <button type="button" onClick={cancelPack} disabled={busy} className="workbench-button library-pack-cancel">
            {en ? 'Cancel' : '取消打包'}
          </button>
          <button type="button" disabled={!pickedCount || busy} onClick={() => void exportSelection()} className="workbench-button is-primary">
            {busy ? <LoaderCircle className="animate-spin" size={15} aria-hidden="true"/> : <Download size={15} aria-hidden="true"/>}
            {busy ? (en ? 'Preparing…' : '准备下载…') : (en ? 'Download pack' : '下载素材包')}
          </button>
        </div>
      </div>
      <div className="library-pack-lane">
        {pickedCount ? <ol aria-label={en ? 'Selected assets' : '已选素材'}>
          {[...selection].map((id, index) => <li key={id}>
            <span title={label(id)}>{label(id)}</span>
            <button type="button" data-pack-remove disabled={busy} aria-label={(en ? 'Remove ' : '移除 ') + label(id)}
              onClick={() => {
                focusPack.current = index;
                setPackError(false);
                setSelection(previous => { const next = new Set(previous); next.delete(id); return next; });
              }}><X size={13} aria-hidden="true"/></button>
          </li>)}
        </ol> : <p>{en ? 'Select assets below. Your selection stays when you switch categories.' : '点击卡片选择素材，切换分类或来源时会保留选区。'}</p>}
      </div>
      {packError && <p className="library-pack-error" role="alert">
        {en ? 'Could not prepare the download. Your selection was kept. Try again.' : '无法准备下载，已保留所选素材，可以重试。'}
      </p>}
    </section>}
    {!loading && <div className="library-grid">
      {visible.slice(0, limit).map(item => {
        const name = label(item.id);
        const pack = packs.get(catalogItems.get(item.id)?.packId ?? '');
        return <button type="button" key={item.id} disabled={busy} aria-haspopup={selection ? undefined : 'dialog'}
          aria-pressed={selection?.has(item.id)} className="library-card"
          onClick={event => {
            if (!selection) { detailTrigger.current = event.currentTarget; setActive(item.id); return; }
            setPackError(false);
            setSelection(previous => {
              if (!previous) return previous;
              const next = new Set(previous);
              if (next.has(item.id)) next.delete(item.id); else next.add(item.id);
              return next;
            });
          }}>
          <LibraryPreview elements={item.elements} name={name} compact/>
          <span className="library-card-meta">
            <strong title={name}>{name}</strong>
            {metadata[item.id]?.preferred && <Star aria-label={en?'Preferred by AI':'AI 优先使用'} size={14}/>}
            <small>{builtinDefinition(item.id)?.template ? (en?'Template':'组合模板') : pack?.name ?? (libraryScope(item)==='imported'?(en?'Imported':'外部导入'):(en?'Personal':'个人素材'))}</small>
          </span>
        </button>;
      })}
    </div>}
    {!loading && !visible.length && <p className="library-empty">
      {en?(query||tab==='builtin'?'No matching assets':tab==='personal'?'Select a drawing on the canvas and save it as an asset.':'Import a library from the canvas to see its assets here.'):tab === 'personal' && !query ? '在画布中选中图形，点「保存为素材」，就会出现在这里。' : tab==='imported'&&!query?'通过画布素材库导入的外部素材会保留在这里。':'没有找到素材'}
    </p>}
    {visible.length > limit && <button type="button" onClick={() => setLimit(value => value + 30)}
      className="workbench-button is-outline library-more">{en?'Load more':'加载更多'} · {visible.length - limit}</button>}
    <Dialog open={Boolean(activeItem)} onOpenChange={open => { if (!open && !busy) setActive(''); }}>
      {activeItem && <DialogContent className="workbench-dialog library-asset-dialog"
        finalFocus={() => detailTrigger.current?.isConnected ? detailTrigger.current : true}>
        <DialogTitle>{label(activeItem.id)}</DialogTitle>
        <LibraryPreview elements={activeItem.elements} name={label(activeItem.id)}/>
        <LibraryDetails key={activeItem.id} name={label(activeItem.id)} metadata={metadata[activeItem.id]} busy={busy}
          onSave={input => void save(input)}/>
        {source && <a className="library-source" href={source.source} target="_blank" rel="noreferrer">
          {source.name}<ArrowUpRight size={13}/>
        </a>}
      </DialogContent>}
    </Dialog>
  </div>;
}

function matchesCategory(id: string, group: BrowseGroup | '', category: BrowseCategory) {
  if (!group) return true;
  const itemCategory = browseCategory(id);
  return category === 'all' ? Boolean(itemCategory && categoryGroups.get(itemCategory) === group) : itemCategory === category;
}
