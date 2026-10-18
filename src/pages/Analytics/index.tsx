import { useEffect, useMemo, useRef, useState } from 'react';
import { useAuth } from '../../features/auth';
import { IS_DEMO_MODE } from '../../shared/config';
import { useSeasonStore } from '../../store/seasonStore';
import { fetchCube, fetchAnalyticsFacts, refreshAnalytics, type AnalyticsFilters as Filters, type CubeResult, type Dimension, type FactsResult } from '../../shared/api/analytics';
import AnalyticsFilters from '../../components/AnalyticsFilters';
import HarvestPivotTable, {DIMENSIONS, measures, totals} from '../../components/HarvestPivotTable';
const message = (failure:unknown) => failure instanceof Error ? failure.message : String(failure);
export default function AnalyticsPage() {
  const {user} = useAuth();
  const selectedSeasonId = useSeasonStore(state => state.selectedSeasonId);
  const [seasonMode,setSeasonMode] = useState('selected');
  const [localFilters,setLocalFilters] = useState<Filters>({});
  const [rowDimension,setRowDimension] = useState<Dimension|''>('field');
  const [columnDimension,setColumnDimension] = useState<Dimension|''>('crop');
  const [version,setVersion] = useState(0);
  const [cubeState,setCubeState] = useState<{context:string;data:CubeResult|null;error:string|null;loading:boolean}|null>(null);
  const [catalog,setCatalog] = useState<FactsResult|null>(null);
  const [catalogError,setCatalogError] = useState<string|null>(null);
  const [refreshError,setRefreshError] = useState<string|null>(null);
  const [refreshing,setRefreshing] = useState(false);
  const refreshPending = useRef(false);
  const [drill,setDrill] = useState<{context:string;data:FactsResult|null;error:string|null}|null>(null);
  const drillRequest = useRef(0);
  const filters = useMemo(() => ({...localFilters,...(seasonMode === 'all' ? {} : {seasonId:seasonMode === 'selected' ? selectedSeasonId ?? undefined : seasonMode.slice(9)})}),[localFilters,seasonMode,selectedSeasonId]);
  const groupBy = useMemo(() => Array.from(new Set([rowDimension,columnDimension].filter((value):value is Dimension => !!value))),[rowDimension,columnDimension]);
  const context = JSON.stringify({filters,groupBy,version});
  const currentContext = useRef(context); currentContext.current=context;
  const cube = cubeState?.context === context ? cubeState.data : null;
  const error = cubeState?.context === context ? cubeState.error : null;
  const loading = cubeState?.context !== context || cubeState.loading;
  useEffect(() => {
    if (IS_DEMO_MODE) return;
    let active = true;
    setCatalogError(null);
    fetchAnalyticsFacts().then(result => {if (active) setCatalog(result);}).catch(failure => {if (active) setCatalogError(message(failure));});
    return () => {active=false;};
  },[version]);
  useEffect(() => {
    if (IS_DEMO_MODE) return;
    let active = true;
    setCubeState({context,data:null,error:null,loading:true}); setDrill(null); drillRequest.current++;
    fetchCube({groupBy,filters}).then(data => {if (active) setCubeState({context,data,error:null,loading:false});}).catch(failure => {if (active) setCubeState({context,data:null,error:message(failure),loading:false});});
    return () => {active=false;};
  },[context,filters,groupBy]);
  async function refresh() {
    if (refreshPending.current) return;
    refreshPending.current=true; setRefreshing(true); setRefreshError(null);
    try {await refreshAnalytics(); setVersion(value => value+1);}
    catch (failure) {setRefreshError(message(failure));}
    finally {refreshPending.current=false; setRefreshing(false);}
  }
  async function showDrill(cell:Filters) {
    const request = ++drillRequest.current;
    const requestedContext = context;
    // A month cell must retain a narrower date slice chosen by the user.
    const slice = {...filters,...cell};
    if (filters.dateFrom && slice.dateFrom && filters.dateFrom > slice.dateFrom) slice.dateFrom=filters.dateFrom;
    if (filters.dateTo && slice.dateTo && filters.dateTo < slice.dateTo) slice.dateTo=filters.dateTo;
    setDrill({context,data:null,error:null});
    try {
      const data = await fetchAnalyticsFacts(slice);
      if (request === drillRequest.current && requestedContext === currentContext.current) setDrill({context:requestedContext,data,error:null});
    } catch (failure) {
      if (request === drillRequest.current && requestedContext === currentContext.current) setDrill({context:requestedContext,data:null,error:message(failure)});
    }
  }
  function orientation(row:Dimension|'',column:Dimension|'') {setRowDimension(row); setColumnDimension(column);}
  return <div className="space-y-5 min-w-0">
    <h1 className="text-2xl font-bold">OLAP-анализ урожая</h1>
    {IS_DEMO_MODE ? <section data-testid="analytics-server-required" className="bg-white border rounded-xl p-5 space-y-3">
      <p>OLAP-анализ доступен при подключённом сервере PostgreSQL. Автономная демо-версия не создаёт и не читает аналитическое хранилище.</p>
      <p>Текущие графики демо-отчётов показывают оперативные данные и не являются OLAP-анализом снимка.</p>
    </section> : <>
      <section className="bg-white border rounded-xl p-4 space-y-3">
        <p>Данные последнего успешного снимка. Исправления и удаления в учёте появятся здесь после явного обновления хранилища. Названия и сезоны сохранены на момент снимка.</p>
        {cube && (cube.snapshot ? <p data-testid="analytics-snapshot" className="break-words">Обновлено: <time dateTime={cube.snapshot.completedAt}>{cube.snapshot.completedAt}</time> · Фактов: {cube.snapshot.factsCount} (всё хранилище)</p> : <p>Хранилище ещё не создано.{user?.role !== 'agronomist' && ' Для создания снимка обратитесь к агроному.'}</p>)}
        {user?.role === 'agronomist' && <button className="bg-green-primary text-white rounded-lg px-4 py-2 disabled:opacity-50" disabled={refreshing || loading} onClick={() => void refresh()}>{refreshing ? 'Обновляется…' : cube && !cube.snapshot ? 'Создать снимок' : 'Обновить хранилище'}</button>}
        {refreshError && <p role="alert" className="text-red-700">{refreshError} Прежний снимок сохранён.</p>}
      </section>
      <section className="bg-white border rounded-xl p-4 space-y-4 min-w-0">
        <AnalyticsFilters filters={localFilters} onChange={setLocalFilters} facts={catalog?.facts ?? []} seasonMode={seasonMode} onSeasonChange={setSeasonMode} />
        <p className="text-sm text-gray-600">Варианты фильтров взяты из фактов снимка. Общий сезон из текущего учёта может ещё отсутствовать в снимке; тогда выберите «Все сезоны» или обновите хранилище.</p>
        {catalogError && <p role="alert">Не удалось загрузить варианты фильтров: {catalogError}</p>}
        {catalog?.snapshot && cube?.snapshot && catalog.snapshot.id !== cube.snapshot.id && <p role="status">Варианты фильтров относятся к другому снимку. Повторите чтение раздела.</p>}
        <div className="flex flex-wrap gap-3 items-end">
          {(['row','column'] as const).map(axis => <label key={axis}>{axis === 'row' ? 'Строки' : 'Столбцы'}<select className="block border rounded-lg px-3 py-2" aria-label={axis === 'row' ? 'Строки' : 'Столбцы'} value={axis === 'row' ? rowDimension : columnDimension} onChange={event => {const value=event.target.value as Dimension|''; orientation(axis === 'row' ? value : value === rowDimension ? '' : rowDimension,axis === 'column' ? value : value === columnDimension ? '' : columnDimension);}}>
            <option value="">Хозяйство</option>{Object.entries(DIMENSIONS).map(([key,label]) => <option key={key} value={key}>{label}</option>)}
          </select></label>)}
          <button className="border rounded-lg px-3 py-2" onClick={() => orientation(columnDimension,rowDimension)}>Повернуть таблицу</button>
          <button className="border rounded-lg px-3 py-2" onClick={() => orientation('','')}>Сводка по хозяйству</button>
        </div>
        {loading && <p role="status">Загрузка снимка…</p>}
        {error && <p role="alert" className="text-red-700 break-words">{error}</p>}
        {cube && <><p data-testid="analytics-summary">{cube.rows.length ? `Итого в срезе: ${measures(totals(cube.rows))}` : 'В выбранном срезе нет записанных сборов.'}</p><HarvestPivotTable rows={cube.rows} rowDimension={rowDimension} columnDimension={columnDimension} onDrill={slice => void showDrill(slice)} /></>}
      </section>
      {drill?.context === context && <section data-testid="analytics-drilldown" className="bg-white border rounded-xl p-4 min-w-0 space-y-3">
        <h2 className="text-lg font-semibold">Записи сбора урожая</h2>
        {drill.error && <p role="alert">{drill.error}</p>}
        {!drill.data && !drill.error && <p role="status">Загрузка детализации…</p>}
        {drill.data && <>
          <p className="break-words">Снимок детализации: {drill.data.snapshot?.completedAt ?? 'ещё не создан'} · Фактов: {drill.data.snapshot?.factsCount ?? '—'} (всё хранилище)</p>
          {cube?.snapshot?.id !== drill.data.snapshot?.id && <p role="status">Хранилище обновилось между запросами. Детализация показывает свой снимок; повторно откройте раздел для согласования с кубом.</p>}
          {!drill.data.facts.length ? <p>Нет записей в детализации</p> : <div className="overflow-x-auto"><table className="w-full text-sm"><thead><tr>{['Дата','Поле','Культура','Сезон','Масса, т','Площадь, га'].map(name => <th className="p-2 border text-left" key={name}>{name}</th>)}</tr></thead><tbody>{drill.data.facts.map(fact => <tr key={fact.id} data-testid={`analytics-fact-${fact.id}`}><td className="p-2 border">{fact.date}</td><td className="p-2 border">{fact.fieldName}</td><td className="p-2 border">{fact.cropName}</td><td className="p-2 border">{fact.seasonName}</td><td className="p-2 border">{fact.grossHarvest}</td><td className="p-2 border">{fact.harvestedArea}</td></tr>)}</tbody></table></div>}
        </>}
      </section>}
    </>}
  </div>;
}
