"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowUpRight, Star } from "lucide-react";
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
import {libraryScope,type LibraryScope} from './ownership';
import './library-browser.css';

const categoryGroups = new Map(browseCategories.map(entry => [entry.id, entry.group]));
const packs = new Map(libraryCatalog.packs.map(pack => [pack.id, pack]));

export default function LibraryManager() {
  const detailTrigger = useRef<HTMLButtonElement>(null);
  const [busy, setBusy] = useState(false), [loading, setLoading] = useState(true);
  const [items, setItems] = useState<LibraryItems>([]);
  const [metadata, setMetadata] = useState<Record<string, LibraryMetadata>>({});
  const [active, setActive] = useState(""), [query, setQuery] = useState("");
  const [tab, setTab] = useState<LibraryScope>("builtin"), [limit,setLimit] = useState(30);
  const [group, setGroup] = useState<BrowseGroup | ''>('');
  const [category, setCategory] = useState<BrowseCategory>('all');
  const [collection,setCollection]=useState('all'),[kind,setKind]=useState('all');
  useEffect(() => {
    let cancelled = false;
    void Promise.all([localLibrary(), readLibraryMetadata()]).then(([library, saved]) => {
      if (cancelled) return;
      setItems(library); setMetadata(saved);
      setActive('');
      setLoading(false);
    }).catch(() => {toast.error("素材库读取失败");setLoading(false);});
    return () => { cancelled = true; };
  }, []);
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
  const normalizedQuery = query.trim().toLowerCase();
  const visible = items.filter(item => belongs(item.id, tab)
    && (tab !== 'builtin' || matchesCategory(item.id, group, category))
    && (tab !== 'builtin' || collection === 'all' || catalogItems.get(item.id)?.packId === collection)
    && (kind === 'all' || Boolean(builtinDefinition(item.id)?.template) === (kind === 'templates'))
    && [label(item.id), ...(metadata[item.id]?.aliases || []), ...(materialPolicy(item.id)?.aliases || []),
      ...(builtinDefinition(item.id)?.searchTerms || [])].join(' ').toLowerCase().includes(normalizedQuery));
  if (tab === 'builtin' && !group && !normalizedQuery && collection === 'all' && kind === 'all') {
    visible.sort((a, b) => Number(browseCategory(b.id) === 'aws') - Number(browseCategory(a.id) === 'aws'));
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
    if (input.aliases.length > 10 || input.aliases.some(value => value.length > 80)) { toast.error("最多填写 10 个别名，每个不超过 80 字"); return; }
    setBusy(true);
    try {
      await nameLibraryItem(active, input);
      const [library, saved] = await Promise.all([localLibrary(), readLibraryMetadata()]);
      setItems(library); setMetadata(saved);
      toast.success(input.preferred ? "已保存，下次 AI 优先使用此素材" : "素材设置已保存");
    } catch (error) { toast.error(error instanceof Error ? error.message : "素材保存失败"); }
    finally { setBusy(false); }
  };
  const switchTab=(next:typeof tab)=>{if(busy)return;setTab(next);setLimit(30);setActive('');setCollection('all');setKind('all');};
  const hasFilters = Boolean(group || collection !== 'all' || kind !== 'all');
  const chooseCategory = (value: BrowseCategory) => { setCategory(value); setCollection('all'); setLimit(30); };
  const chooseGroup = (value: BrowseGroup | '') => { setGroup(value); chooseCategory('all'); };
  const resetFilters = () => { chooseGroup(''); setKind('all'); };
  return <div className="library-hub">
    <div className="wb-toolbar library-hub-toolbar">
      <SegmentedControl label="素材范围" value={tab} onChange={switchTab} disabled={busy || loading} options={[
        { value: 'builtin', label: <>内置素材 <small>{counts.all}</small></> },
        { value: 'imported', label: <>外部素材 <small>{items.filter(item=>libraryScope(item)==='imported').length}</small></> },
        { value: 'personal', label: <>我的素材 <small>{items.filter(item=>libraryScope(item)==='personal').length}</small></> },
      ]}/>
      <SearchField value={query} onValueChange={value => { setQuery(value); setLimit(30); }} label="搜索素材"/>
    </div>
    {tab === 'builtin' && <LibraryCategoryFilter group={group} value={category} counts={counts} disabled={busy || loading}
      onGroupChange={chooseGroup} onChange={chooseCategory}/>}
    <div className="library-results">
      <p className="library-result-count" role="status">{loading ? '正在读取素材…' : `${visible.length} 项素材`}</p>
      {tab === 'builtin' && <div className="library-filter-options">
        <ChoiceSelect label="素材来源" placeholder="全部来源" value={collection} disabled={busy || loading}
          options={[{ value: 'all', label: '全部来源' }, ...collections.map(pack => ({ value: pack.id, label: pack.name }))]}
          onChange={value => { setCollection(value); setLimit(30); }}/>
        <ChoiceSelect label="素材类型" placeholder="全部类型" value={kind} disabled={busy || loading}
          options={[{ value: 'all', label: '全部类型' }, { value: 'artwork', label: '图标与组件' }, { value: 'templates', label: '组合模板' }]}
          onChange={value => { setKind(value); setLimit(30); }}/>
        {hasFilters && <button type="button" className="library-clear" onClick={resetFilters}>清除筛选</button>}
      </div>}
    </div>
    {!loading && <div className="library-grid">
      {visible.slice(0, limit).map(item => {
        const name = label(item.id);
        const pack = packs.get(catalogItems.get(item.id)?.packId ?? '');
        return <button type="button" key={item.id} disabled={busy} aria-haspopup="dialog" className="library-card"
          onClick={event => { detailTrigger.current = event.currentTarget; setActive(item.id); }}>
          <LibraryPreview elements={item.elements} name={name} compact/>
          <span className="library-card-meta">
            <strong title={name}>{name}</strong>
            {metadata[item.id]?.preferred && <Star aria-label="AI 优先使用" size={14}/>}
            <small>{builtinDefinition(item.id)?.template ? '组合模板' : pack?.name ?? (libraryScope(item)==='imported'?'外部导入':'个人素材')}</small>
          </span>
        </button>;
      })}
    </div>}
    {!loading && !visible.length && <p className="library-empty">
      {tab === 'personal' && !query ? '在画布中选中图形，点「保存为素材」，就会出现在这里。' : tab==='imported'&&!query?'通过画布素材库导入的外部素材会保留在这里。':'没有找到素材'}
    </p>}
    {visible.length > limit && <button type="button" onClick={() => setLimit(value => value + 30)}
      className="workbench-button is-outline library-more">加载更多 · {visible.length - limit}</button>}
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
