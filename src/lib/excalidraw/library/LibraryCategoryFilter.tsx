import { browseCategories, browseGroups, type BrowseCategory, type BrowseGroup } from './browseCategories';

export default function LibraryCategoryFilter({ group, value, counts, disabled, onGroupChange, onChange }: {
  group: BrowseGroup | ''; value: BrowseCategory; counts: Record<BrowseCategory, number>; disabled: boolean;
  onGroupChange: (value: BrowseGroup | '') => void; onChange: (value: BrowseCategory) => void;
}) {
  return <div className="library-category-picker">
    <div className="library-category-families" role="group" aria-label="素材体系">
      <button type="button" aria-pressed={!group} disabled={disabled} onClick={() => onGroupChange('')}>全部分类</button>
      {browseGroups.map(item => <button key={item} type="button" aria-pressed={group === item}
        disabled={disabled} onClick={() => onGroupChange(item)}>{item}</button>)}
    </div>
    {group && <div className="library-category-options" role="group" aria-label="细分分类">
      <button type="button" aria-pressed={value === 'all'} disabled={disabled} onClick={() => onChange('all')}>全部{group}</button>
      {browseCategories.filter(category => category.group === group).map(category =>
        <button key={category.id} type="button" aria-pressed={value === category.id} disabled={disabled}
          onClick={() => onChange(category.id)}>
          {category.label}<small>{counts[category.id]}</small>
        </button>
      )}
    </div>}
  </div>;
}
