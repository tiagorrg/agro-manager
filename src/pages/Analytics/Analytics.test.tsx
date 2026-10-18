import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import Analytics from './index';
import AnalyticsFilters from '../../components/AnalyticsFilters';
import { useSeasonStore } from '../../store/seasonStore';
import { fetchCube, fetchAnalyticsFacts, refreshAnalytics } from '../../shared/api/analytics';
jest.mock('../../shared/api/analytics');
let mockRole = 'agronomist';
jest.mock('../../features/auth', () => ({useAuth: () => ({user:{role:mockRole}})}));
const cube = fetchCube as jest.Mock;
const facts = fetchAnalyticsFacts as jest.Mock;
const refresh = refreshAnalytics as jest.Mock;
const snapshot = {id:'s1',completedAt:'2026-10-18T10:00:00.000Z',factsCount:1,grossHarvest:10};
const row = {fieldId:'a',fieldName:'Снимок поля',cropId:'w',cropName:'Снимок культуры',grossHarvest:10,harvestedArea:2,yield:50};
beforeEach(() => {
  jest.resetAllMocks(); mockRole='agronomist';
  useSeasonStore.setState({selectedSeasonId:'season2026'});
  cube.mockResolvedValue({snapshot,rows:[row]});
  facts.mockResolvedValue({snapshot,facts:[{...row,id:'h1',plantingId:'p',date:'2026-07-01',seasonId:'season2026',seasonName:'Снимок сезона'}]});
});
test('changing season does not silently refresh warehouse', async () => {
  render(<Analytics />);
  await screen.findByTestId('pivot-total');
  act(() => useSeasonStore.setState({selectedSeasonId:'season2025'}));
  await waitFor(() => expect(fetchCube).toHaveBeenLastCalledWith(expect.objectContaining({filters:expect.objectContaining({seasonId:'season2025'})})));
  expect(refreshAnalytics).not.toHaveBeenCalled();
  fireEvent.change(screen.getByLabelText('Сезоны аналитики'),{target:{value:'all'}});
  await waitFor(() => expect(fetchCube).toHaveBeenLastCalledWith(expect.objectContaining({filters:{}})));
  expect(useSeasonStore.getState().selectedSeasonId).toBe('season2025');
});
test('refresh disables duplicate click; failure preserves old snapshot and rows', async () => {
  let reject!: (e:Error) => void;
  refresh.mockImplementation(() => new Promise((_,r) => {reject=r;}));
  render(<Analytics />); await screen.findByTestId('pivot-total');
  const button = screen.getByRole('button',{name:'Обновить хранилище'});
  fireEvent.click(button);
  expect((screen.getByRole('button',{name:'Обновляется…'}) as HTMLButtonElement).disabled).toBe(true);
  await act(async () => reject(new Error('Ошибка обновления')));
  expect(screen.getByRole('alert').textContent).toContain('Ошибка обновления');
  expect(screen.getByTestId('pivot-total').textContent).toContain('10 т');
  expect(screen.getByTestId('analytics-snapshot').textContent).toContain(snapshot.completedAt);
  expect(refresh).toHaveBeenCalledTimes(1);
});
test('filters clear drilldown and late results cannot restore it', async () => {
  render(<Analytics />); await screen.findByTestId('pivot-total');
  let resolve!: (v:unknown) => void;
  facts.mockImplementationOnce(() => new Promise(r => {resolve=r;}));
  fireEvent.click(screen.getByRole('button',{name:/Детализация Снимок поля/}));
  fireEvent.change(screen.getByLabelText('Дата с'),{target:{value:'2027-01-01'}});
  await act(async () => resolve({snapshot,facts:[{...row,id:'late',date:'2026-07-01'}]}));
  expect(screen.queryByTestId('analytics-drilldown')).toBeNull();
});
test('late cube response cannot relabel current view and snapshot comes from data', async () => {
  let resolve!: (v:unknown) => void;
  cube.mockImplementationOnce(() => new Promise(r => {resolve=r;}));
  render(<Analytics />);
  fireEvent.change(screen.getByLabelText('Сезоны аналитики'),{target:{value:'all'}});
  await screen.findByTestId('pivot-total');
  await act(async () => resolve({snapshot:{...snapshot,id:'late',completedAt:'OLD'},rows:[{...row,grossHarvest:999}]}));
  expect(screen.getByTestId('analytics-snapshot').textContent).toContain(snapshot.completedAt);
  expect(screen.getByTestId('pivot-total').textContent).not.toContain('999');
});
test('no snapshot offers explicit initialization; completed empty snapshot retains metadata', async () => {
  cube.mockResolvedValueOnce({snapshot:null,rows:[]});
  const {unmount} = render(<Analytics />);
  await screen.findByText(/Хранилище ещё не создано/);
  expect(screen.getByRole('button',{name:'Создать снимок'})).toBeTruthy();
  unmount(); cube.mockResolvedValue({snapshot:{...snapshot,factsCount:0,grossHarvest:0},rows:[]});
  render(<Analytics />);
  await screen.findByTestId('analytics-snapshot');
  expect(screen.getByTestId('analytics-snapshot').textContent).toContain('Фактов: 0');
  expect(screen.getByText('Нет данных в выбранном срезе')).toBeTruthy();
});

test('guest initial state has no initialization action', async () => {
  mockRole='guest'; cube.mockResolvedValue({snapshot:null,rows:[]});
  render(<Analytics />); await screen.findByText(/Для создания снимка обратитесь к агроному/);
  expect(screen.queryByRole('button',{name:'Создать снимок'})).toBeNull();
  expect(refresh).not.toHaveBeenCalled();
});
test('drilldown owns its snapshot metadata when another refresh commits between requests', async () => {
  render(<Analytics />); await screen.findByTestId('pivot-total');
  facts.mockResolvedValueOnce({snapshot:{...snapshot,id:'s2',completedAt:'2026-10-18T11:00:00.000Z',factsCount:2},facts:[]});
  fireEvent.click(screen.getByRole('button',{name:/Детализация Снимок поля/}));
  await screen.findByText(/Хранилище обновилось между запросами/);
  expect(screen.getByTestId('analytics-snapshot').textContent).toContain(snapshot.completedAt);
  expect(screen.getByTestId('analytics-drilldown').textContent).toContain('2026-10-18T11:00:00.000Z');
});

test('a selected ID missing from refreshed snapshot options remains visibly selected', () => {
  render(<AnalyticsFilters filters={{fieldId:'removed-field'}} facts={[]} seasonMode="snapshot:old-season" onChange={() => {}} onSeasonChange={() => {}} />);
  const field = screen.getByLabelText('Поле аналитики') as HTMLSelectElement;
  expect(field.value).toBe('removed-field');
  expect(field.selectedOptions[0].textContent).toContain('ID removed-field');
  const season = screen.getByLabelText('Сезоны аналитики') as HTMLSelectElement;
  expect(season.value).toBe('snapshot:old-season');
  expect(season.selectedOptions[0].textContent).toContain('ID old-season');
});
