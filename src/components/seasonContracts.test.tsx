import '@testing-library/jest-dom';
import {render as baseRender, screen, fireEvent, waitFor} from '@testing-library/react';
import {AuthProvider} from '../features/auth';
const render = (node: React.ReactNode) => baseRender(<AuthProvider>{node}</AuthProvider>);
import FieldSeasonSummary from './FieldSeasonSummary';
import FieldSeasonPlan from './FieldSeasonPlan';
import NewTaskModal from './NewTaskModal';
import FieldOperationsTimeline from './FieldOperationsTimeline';
import SeasonSelector, { SeasonStatusBanner } from './SeasonSelector';
import DashboardMetrics from './DashboardMetrics';
import {demoRequest} from '../shared/demo/api';
import {useSeasonStore} from '../store/seasonStore';
import {DemoStorageError} from '../shared/demo/storage';
import {fetchSeasons} from '../shared/api/seasons';
import {fetchFields} from '../shared/api/fields';
import {createOperation} from '../shared/api/operations';
import {getCropColor, DEFAULT_CROP_COLOR} from '../shared/config/crops';
import type {FieldDetail} from '../entities/field/types';
import type {DashboardData} from '../shared/api/dashboard';
jest.mock('react-router-dom', () => ({useInRouterContext:() => false, Link:() => null}), {virtual:true});
jest.mock('../shared/api/equipment', () => ({fetchEquipment:jest.fn().mockResolvedValue([])}));
jest.mock('../shared/api/seasons', () => ({fetchSeasons:jest.fn()}));
jest.mock('../shared/api/fields', () => ({fetchFields:jest.fn()}));
jest.mock('../shared/api/operations', () => ({createOperation:jest.fn()}));
beforeEach(() => {localStorage.clear(); sessionStorage.setItem('agro_user',JSON.stringify({role:'agronomist',name:'Агроном',login:'agronomist'})); jest.clearAllMocks(); useSeasonStore.setState({selectedSeasonId:'demo-season-2026',seasons:[],error:null,loading:false,dataRevision:0});});
async function detail() { return demoRequest<FieldDetail>('/fields/field1?seasonId=demo-season-2026'); }
test('weighted actual yield and completion only calendarStatus', async () => {
 const field = await detail(); const harvest = (await demoRequest<FieldDetail>('/fields/field1?seasonId=demo-season-2025')).harvests[0];
 const operations = field.operations.filter(op => op.type === 'Обработка').slice(0,1).map(op => ({...op,status:'Факт' as const,calendarStatus:'В процессе' as const}));
 const {rerender} = render(<FieldSeasonSummary field={{...field,operations,harvests:[{...harvest,grossHarvest:10,harvestedArea:2,yield:50},{...harvest,id:'second',grossHarvest:10,harvestedArea:8,yield:12.5}]}}/>);
 expect(screen.getByText('20.0 ц/га')).toBeInTheDocument(); expect(screen.getByText('История пока пустая')).toBeInTheDocument();
 rerender(<FieldSeasonSummary field={{...field,harvests:[]}}/>); expect(screen.getAllByText('Нет данных').length).toBeGreaterThan(0);
});
test('unplanted field is neutral and cannot create work', async () => {
 const field: FieldDetail = {...await detail(),planting:null,currentCrop:null,operations:[],harvests:[]};
 expect(getCropColor('Не засеяно')).toBe(DEFAULT_CROP_COLOR);
 (fetchFields as jest.Mock).mockResolvedValue([field]);
 render(<><FieldSeasonSummary field={field}/><FieldSeasonPlan field={field}/><NewTaskModal onCreate={jest.fn()} onClose={jest.fn()}/></>);
 await waitFor(() => expect(screen.getByText(/Нет посевов в выбранном сезоне/)).toBeInTheDocument());
 expect(screen.getByRole('button',{name:'Создать'})).toBeDisabled(); expect(createOperation).not.toHaveBeenCalled();
});
test('selected winter season includes operations from previous calendar year and null actual times never fall back to plan', async () => {
 const field = await detail(); const original = field.operations[0];
 const op = {...original,plannedDate:'2024-09-01',plannedTimeStart:'08:00',plannedTimeEnd:'12:00',actualDate:'2025-07-01',actualTimeStart:null,actualTimeEnd:null,date:'2025-07-01',timeStart:null,timeEnd:null,calendarStatus:'Выполнено' as const};
 render(<><FieldSeasonPlan field={{...field,operations:[op]}}/><FieldOperationsTimeline operations={[op]}/></>);
 expect(screen.getByText(/Выполнено 01 июл/)).toBeInTheDocument(); expect(screen.queryByText(/08:00/)).not.toBeInTheDocument();
});
test('dashboard distinguishes no harvest from registered zero and labels last known collection', async () => {
 const data = await demoRequest<DashboardData>('/dashboard?seasonId=demo-season-2026');
 const {rerender} = render(<DashboardMetrics loading={false} error={null} data={{...data,areaTrend:null,seasonHarvest:0,hasSeasonHarvestData:false}}/>);
 expect(screen.getByText('Нет данных по урожаю')).toBeInTheDocument(); expect(screen.getByText('Последний известный сбор')).toBeInTheDocument();
 rerender(<DashboardMetrics loading={false} error={null} data={{...data,seasonHarvest:0,hasSeasonHarvestData:true}}/>);
 expect(screen.queryByText('Нет данных по урожаю')).not.toBeInTheDocument();
});
test('storage failure offers original backup without resetting damaged storage', async () => {
 localStorage.setItem('agro_demo_v2:database','damaged'); localStorage.setItem('agro_demo_v2:legacy_backup','original');
 (fetchSeasons as jest.Mock).mockRejectedValue(new DemoStorageError('INVALID_STORAGE','Повреждено','original'));
 const create = jest.fn(() => 'blob:backup'), revoke = jest.fn(); Object.defineProperty(URL,'createObjectURL',{value:create,configurable:true}); Object.defineProperty(URL,'revokeObjectURL',{value:revoke,configurable:true});
 const click = jest.spyOn(HTMLAnchorElement.prototype,'click').mockImplementation(() => {});
 render(<><SeasonSelector/><SeasonStatusBanner/></>); fireEvent.click(await screen.findByText('Скачать исходную JSON-копию'));
 expect(create).toHaveBeenCalledWith(expect.any(Blob)); expect(revoke).toHaveBeenCalledWith('blob:backup'); expect(localStorage.getItem('agro_demo_v2:database')).toBe('damaged'); click.mockRestore();
});
test('absent backup is explicit and cannot be downloaded', async () => {
 (fetchSeasons as jest.Mock).mockRejectedValue(new DemoStorageError('INVALID_STORAGE','Повреждено',null));
 render(<><SeasonSelector/><SeasonStatusBanner/></>); expect(await screen.findByText('Исходная копия v1 отсутствует.')).toBeInTheDocument(); expect(screen.queryByText('Скачать исходную JSON-копию')).not.toBeInTheDocument();
});
test('failed creation retains typed plan and readable cause', async () => {
 const field = await detail(); (fetchFields as jest.Mock).mockResolvedValue([field]);
 (createOperation as jest.Mock).mockRejectedValue(new Error('Площадь посева изменилась'));
 const onCreate = jest.fn(); const {container} = render(<NewTaskModal defaultDate="2026-07-01" onCreate={onCreate} onClose={jest.fn()}/>);
 await waitFor(() => expect(screen.getByRole('button',{name:'Создать'})).toBeEnabled());
 fireEvent.change(container.querySelector('input[type=date]')!,{target:{value:'2026-07-02'}});
 fireEvent.submit(container.querySelector('form')!);
 expect(await screen.findByRole('alert')).toHaveTextContent('Площадь посева изменилась');
 expect(container.querySelector('input[type=date]')).toHaveValue('2026-07-02');
 expect(createOperation).toHaveBeenCalledWith({plantingId:field.planting!.id,type:'Посев',plannedDate:'2026-07-02'});
 expect(onCreate).not.toHaveBeenCalled();
});
test('work in progress is not a missing or completed season stage', async () => {
 const field = await detail(); const op = {...field.operations[0],status:'Факт' as const,calendarStatus:'В процессе' as const};
 render(<FieldSeasonPlan field={{...field,operations:[op]}}/>);
 expect(screen.getByText('В процессе')).toBeInTheDocument(); expect(screen.getByText('0%')).toBeInTheDocument();
});
