import {useLanguage} from '@/components/LanguageProvider';
const groups:Record<string,string>={'云平台':'Cloud','界面与原型':'UI','专业图形':'Technical','科学与教学':'Science','生活与空间':'Spaces','软件与系统':'Systems','通用素材':'General'};
const topics:Record<string,string>={forms:'Forms',ui:'Wireframes',web:'Web',electrical:'Circuits',logic:'Logic',bpmn:'BPMN',dfd:'DFD',algorithms:'Algorithms',uml:'UML & ER',integration:'Integration',industrial:'Piping',signal:'Signals',charts:'Charts',math:'Math',chemistry:'Chemistry',astronomy:'Astronomy',biology:'Biology','machine-learning':'Machine learning','floor-plan':'Floor plans',transport:'Transport',games:'Games',music:'Music',architecture:'Networks',virtualization:'Compute',data:'Data','business-modeling':'Business models',development:'Developer tools',apps:'Apps',hardware:'Hardware',people:'People',places:'Places',symbols:'Symbols',office:'Office'};
import { browseCategories, browseGroups, type BrowseCategory, type BrowseGroup } from './browseCategories';

export default function LibraryCategoryFilter({ group, value, counts, disabled, onGroupChange, onChange }: {
  group: BrowseGroup | ''; value: BrowseCategory; counts: Record<BrowseCategory, number>; disabled: boolean;
  onGroupChange: (value: BrowseGroup | '') => void; onChange: (value: BrowseCategory) => void;
}) {
  const en=useLanguage().locale==='en';
  return <div className="library-category-picker">
    <div className="library-category-families" role="group" aria-label={en?'Categories':'素材体系'}>
      <button type="button" aria-pressed={!group} disabled={disabled} onClick={() => onGroupChange('')}>{en?'All':'全部分类'}</button>
      {browseGroups.map(item => <button key={item} type="button" aria-pressed={group === item}
        disabled={disabled} onClick={() => onGroupChange(item)}>{en?groups[item]:item}</button>)}
    </div>
    {group && <div className="library-category-options" role="group" aria-label={en?'Topics':'细分分类'}>
      <button type="button" aria-pressed={value === 'all'} disabled={disabled} onClick={() => onChange('all')}>{en?'All':('全部'+group)}</button>
      {browseCategories.filter(category => category.group === group).map(category =>
        <button key={category.id} type="button" aria-pressed={value === category.id} disabled={disabled}
          onClick={() => onChange(category.id)}>
          {en?topics[category.id]??category.label:category.label}<small>{counts[category.id]}</small>
        </button>
      )}
    </div>}
  </div>;
}
