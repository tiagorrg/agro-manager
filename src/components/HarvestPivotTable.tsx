import type { AnalyticsFilters, CubeRow, Dimension } from '../shared/api/analytics';
export const DIMENSIONS:Record<Dimension,string> = {field:'Поле',crop:'Культура',season:'Сезон',date:'Дата',month:'Месяц'};
export function totals(rows:Pick<CubeRow,'grossHarvest'|'harvestedArea'>[]) {
  const grossHarvest = rows.reduce((sum,row) => sum+row.grossHarvest,0);
  const harvestedArea = rows.reduce((sum,row) => sum+row.harvestedArea,0);
  return {grossHarvest,harvestedArea,yield:harvestedArea ? grossHarvest*10/harvestedArea : null};
}
const number = (value:number) => value.toLocaleString('ru-RU',{maximumFractionDigits:4});
export function measures(row:ReturnType<typeof totals>) {
  return `${number(row.grossHarvest)} т · ${number(row.harvestedArea)} га · ${row.yield === null ? '—' : number(row.yield)} ц/га`;
}
function dimensionValue(row:CubeRow, dimension:Dimension|'') {
  if (!dimension) return {id:'total',name:'Хозяйство'};
  if (dimension === 'date' || dimension === 'month') return {id:row[dimension] ?? '',name:row[dimension] ?? ''};
  return {id:row[`${dimension}Id`] ?? '',name:row[`${dimension}Name`] ?? ''};
}
/** Converts one pivot cell back into an exact facts slice (calendar month inclusive). */
export function drillFilters(rows:CubeRow[], dimensions:(Dimension|'')[]):AnalyticsFilters {
  const row = rows[0]; const filters:AnalyticsFilters = {};
  for (const dimension of dimensions) {
    if (!dimension) continue;
    if (dimension === 'date' && row.date) {filters.dateFrom=row.date; filters.dateTo=row.date;}
    else if (dimension === 'month' && row.month) {
      filters.dateFrom=row.month+'-01';
      const [year,month] = row.month.split('-').map(Number);
      const leap = year%4 === 0 && (year%100 !== 0 || year%400 === 0);
      const days = [31,leap?29:28,31,30,31,30,31,31,30,31,30,31];
      filters.dateTo=`${row.month}-${days[month-1]}`;
    } else if (dimension === 'field' || dimension === 'crop' || dimension === 'season') filters[`${dimension}Id`] = row[`${dimension}Id`];
  }
  // Day grouping is narrower than month grouping regardless of axis order.
  if (dimensions.includes('date') && row.date) {filters.dateFrom=row.date; filters.dateTo=row.date;}
  return filters;
}
export default function HarvestPivotTable({rows,rowDimension,columnDimension,onDrill}:{rows:CubeRow[];rowDimension:Dimension|'';columnDimension:Dimension|'';onDrill:(filters:AnalyticsFilters) => void}) {
  if (!rows.length) return <p>Нет данных в выбранном срезе</p>;
  const rowKeys = new Map(rows.map(row => {const key=dimensionValue(row,rowDimension);return [key.id,key.name];}));
  const columns = new Map(rows.map(row => {const key=dimensionValue(row,columnDimension);return [key.id,key.name];}));
  return <div className="max-w-full overflow-x-auto"><table className="w-full min-w-[640px] text-sm border-collapse" data-testid="harvest-pivot">
    <caption className="text-left py-2">Масса, т · убранная площадь, га · урожайность, ц/га. Нажмите ячейку для детализации.</caption>
    <thead><tr><th className="p-3 border text-left">{rowDimension ? DIMENSIONS[rowDimension] : 'Хозяйство'}</th>{Array.from(columns,([id,name]) => <th className="p-3 border" key={id}>{name}</th>)}<th className="p-3 border">Итого</th></tr></thead>
    <tbody>{Array.from(rowKeys,([id,name]) => <tr key={id}><th className="p-3 border text-left">{name}</th>{Array.from(columns,([columnId,columnName]) => {
      const cell = rows.filter(row => dimensionValue(row,rowDimension).id === id && dimensionValue(row,columnDimension).id === columnId);
      return <td className="p-3 border text-center" key={columnId}>{cell.length ? <button className="text-green-700 underline" aria-label={`Детализация ${name} / ${columnName}`} onClick={() => onDrill(drillFilters(cell,[rowDimension,columnDimension]))}>{measures(totals(cell))}</button> : '—'}</td>;
    })}<td className="p-3 border">{measures(totals(rows.filter(row => dimensionValue(row,rowDimension).id === id)))}</td></tr>)}</tbody>
    <tfoot><tr><th className="p-3 border text-left">Итого</th>{Array.from(columns,([id]) => <td className="p-3 border" key={id}>{measures(totals(rows.filter(row => dimensionValue(row,columnDimension).id === id)))}</td>)}<td className="p-3 border font-semibold" data-testid="pivot-total">{measures(totals(rows))}</td></tr></tfoot>
  </table></div>;
}
