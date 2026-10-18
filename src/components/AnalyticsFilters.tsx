import type {AnalyticsFilters as Filters, HarvestFactDto} from '../shared/api/analytics';
export default function AnalyticsFilters({filters,onChange,facts,seasonMode,onSeasonChange}:{filters:Filters;onChange:(filters:Filters) => void;facts:HarvestFactDto[];seasonMode:string;onSeasonChange:(mode:string) => void}) {
  const options = (dimension:'field'|'crop'|'season') => Array.from(new Map(facts.map(fact => [fact[`${dimension}Id`],fact[`${dimension}Name`]])));
  const selectClass = 'w-full min-w-0 border rounded-lg px-3 py-2 bg-white';
  return <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
    <label className="min-w-0">Сезоны аналитики<select aria-label="Сезоны аналитики" className={selectClass} value={seasonMode} onChange={event => onSeasonChange(event.target.value)}>
      <option value="selected">Общий выбранный сезон</option><option value="all">Все сезоны</option>
      {seasonMode.startsWith('snapshot:') && !options('season').some(([id]) => 'snapshot:'+id === seasonMode) && <option value={seasonMode}>ID {seasonMode.slice(9)} — отсутствует среди фактов снимка</option>}
      {options('season').map(([id,name]) => <option key={id} value={'snapshot:'+id}>{name}</option>)}
    </select></label>
    {(['field','crop'] as const).map(dimension => <label className="min-w-0" key={dimension}>{dimension === 'field' ? 'Поле' : 'Культура'}<select aria-label={dimension === 'field' ? 'Поле аналитики' : 'Культура аналитики'} className={selectClass} value={filters[`${dimension}Id`] ?? ''} onChange={event => onChange({...filters,[`${dimension}Id`]:event.target.value || undefined})}>
      <option value="">Все</option>{filters[`${dimension}Id`] && !options(dimension).some(([id]) => id === filters[`${dimension}Id`]) && <option value={filters[`${dimension}Id`]}>ID {filters[`${dimension}Id`]} — отсутствует среди фактов снимка</option>}{options(dimension).map(([id,name]) => <option key={id} value={id}>{name}</option>)}
    </select></label>)}
    {(['dateFrom','dateTo'] as const).map(key => <label className="min-w-0" key={key}>{key === 'dateFrom' ? 'Дата с' : 'Дата по'}<input className={selectClass} type="date" aria-label={key === 'dateFrom' ? 'Дата с' : 'Дата по'} value={filters[key] ?? ''} onChange={event => onChange({...filters,[key]:event.target.value || undefined})} /></label>)}
  </div>;
}
