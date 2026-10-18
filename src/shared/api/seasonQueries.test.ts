import {ApiError, requestJson, requestBlob} from './client';
import {fetchFields, fetchFieldDetail, updateField} from './fields';
import {fetchOperations, patchOperationStatus} from './operations';
import {fetchDashboard} from './dashboard';
import {fetchRecommendations} from './recommendations';
import {fetchReports} from './reports';
import {deleteSeason} from './seasons';
import {fetchPlantings} from './plantings';
import {fetchHarvests} from './harvests';
import {useSeasonStore} from '../../store/seasonStore';
jest.mock('../config', () => ({API_URL: 'http://api', IS_DEMO_MODE: false}));
const fetchMock = jest.fn();
beforeEach(() => { jest.clearAllMocks(); global.fetch = fetchMock; fetchMock.mockResolvedValue({ok:true, json:async () => []}); useSeasonStore.setState({dataRevision:0, seasons:[],selectedSeasonId:null}); });
it('sends explicit season IDs and does not share a fields promise cache', async () => {
 await fetchFields('A'); await fetchFields('B'); await fetchFields('B'); await fetchFieldDetail('f', 'B'); await fetchOperations('B'); await fetchDashboard('B'); await fetchRecommendations('B'); await fetchReports({scope:'farm',seasonId:'B'}); await fetchPlantings('B'); await fetchHarvests('B');
 expect(fetchMock.mock.calls.map(c => c[0].replace('http://api',''))).toEqual(['/fields?seasonId=A','/fields?seasonId=B','/fields?seasonId=B','/fields/f?seasonId=B','/operations?seasonId=B','/dashboard?seasonId=B','/recommendations?seasonId=B','/reports?scope=farm&seasonId=B','/plantings?seasonId=B','/harvests?seasonId=B']);
});
it('only a successful mutation invalidates data and retains structured errors', async () => {
 fetchMock.mockResolvedValueOnce({ok:false,status:409,json:async () => ({ok:false,error:{code:'CONCURRENT_CHANGE',message:'conflict',details:{field:'name'}}})});
 await expect(updateField('f',{name:'x'})).rejects.toMatchObject({status:409,code:'CONCURRENT_CHANGE',message:'conflict',details:{field:'name'}});
 expect(useSeasonStore.getState().dataRevision).toBe(0);
 await updateField('f',{name:'x'}); expect(useSeasonStore.getState().dataRevision).toBe(1);
});
it('refreshes the season catalog after deletion, removing the selected ID', async () => {
 useSeasonStore.setState({selectedSeasonId:'removed'});
 await deleteSeason('removed'); expect(useSeasonStore.getState().selectedSeasonId).toBeNull();
});
it('preserves JSON success shape, Blob options and structured download errors', async () => {
 fetchMock.mockResolvedValueOnce({ok:true,json:async () => ({ok:true,data:{value:1}})});
 await expect(requestJson('/documents')).resolves.toEqual({ok:true,data:{value:1}});
 const blob = new Blob(['document']); fetchMock.mockResolvedValueOnce({ok:true,blob:async()=>blob});
 await expect(requestBlob('/download',{method:'POST',body:'{}'})).resolves.toBe(blob);
 expect(fetchMock).toHaveBeenLastCalledWith('http://api/download',expect.objectContaining({method:'POST',body:'{}'}));
 fetchMock.mockResolvedValueOnce({ok:false,status:422,json:async()=>({error:{code:'INVALID_INPUT',message:'bad date'}})});
 await expect(requestBlob('/download')).rejects.toBeInstanceOf(ApiError);
});
it('does not invent an actual date for legacy completion', async () => {await patchOperationStatus('op','Выполнено'); expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({calendarStatus:'Выполнено'});});
it('retains HTTP errors even for null JSON error responses', async () => {
 fetchMock.mockResolvedValueOnce({ok:false,status:503,statusText:'Unavailable',json:async()=>null});
 await expect(requestJson('/fields')).rejects.toMatchObject({status:503,code:'HTTP_ERROR',message:'HTTP 503: Unavailable'});
});
