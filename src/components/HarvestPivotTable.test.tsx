import { render, screen } from '@testing-library/react';
import HarvestPivotTable, { totals, drillFilters } from './HarvestPivotTable';
const rows = [
  {fieldId:'a',fieldName:'Поле А',cropId:'w',cropName:'Пшеница',grossHarvest:10,harvestedArea:2,yield:50},
  {fieldId:'b',fieldName:'Поле Б',cropId:'w',cropName:'Пшеница',grossHarvest:20,harvestedArea:8,yield:25},
];
test('changing row/column orientation preserves weighted totals', () => {
  const {rerender} = render(<HarvestPivotTable rows={rows} rowDimension="field" columnDimension="crop" onDrill={() => {}} />);
  expect(screen.getByTestId('pivot-total').textContent).toContain('30 т · 10 га · 30 ц/га');
  rerender(<HarvestPivotTable rows={rows} rowDimension="crop" columnDimension="field" onDrill={() => {}} />);
  expect(screen.getByTestId('pivot-total').textContent).toContain('30 т · 10 га · 30 ц/га');
});
test('missing facts differ from recorded zero', () => {
  const {rerender} = render(<HarvestPivotTable rows={[]} rowDimension="field" columnDimension="" onDrill={() => {}} />);
  expect(screen.getByText('Нет данных в выбранном срезе')).toBeTruthy();
  rerender(<HarvestPivotTable rows={[{...rows[0],grossHarvest:0,yield:0}]} rowDimension="field" columnDimension="" onDrill={() => {}} />);
  expect(screen.getByTestId('pivot-total').textContent).toContain('0 т · 2 га · 0 ц/га');
  expect(totals([]).yield).toBeNull();
});
test('pivot holes are not synthetic zero facts and weighted column totals do not average yields', () => {
  render(<HarvestPivotTable rows={[...rows,{fieldId:'a',fieldName:'Поле А',cropId:'r',cropName:'Рожь',grossHarvest:0,harvestedArea:3,yield:0}]} rowDimension="field" columnDimension="crop" onDrill={() => {}} />);
  expect(screen.getAllByText('—')).toHaveLength(1);
  expect(screen.getByTestId('pivot-total').textContent).toContain('30 т · 13 га · 23,0769 ц/га');
});

test('day plus month drilldown stays one day in either axis orientation', () => {
  const dated = [{...rows[0],date:'2024-02-12',month:'2024-02'}];
  expect(drillFilters(dated,['date','month'])).toEqual({dateFrom:'2024-02-12',dateTo:'2024-02-12'});
  expect(drillFilters(dated,['month','date'])).toEqual({dateFrom:'2024-02-12',dateTo:'2024-02-12'});
  expect(drillFilters(dated,['month'])).toEqual({dateFrom:'2024-02-01',dateTo:'2024-02-29'});
});
