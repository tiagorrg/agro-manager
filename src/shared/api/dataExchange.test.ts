import { ApiError } from './client';
import { exportDataXml, importDataXml } from './dataExchange';
import { useSeasonStore } from '../../store/seasonStore';
jest.mock('../config', () => ({IS_DEMO_MODE:false,API_URL:'http://api'}));
const file = new File([new Uint8Array([0xff,0xfe])], 'raw.xml');
beforeEach(() => { global.fetch = jest.fn(); useSeasonStore.setState({dataRevision:0}); });
it('sends original File bytes as XML and invalidates exactly once on success', async () => {
  (fetch as jest.Mock).mockResolvedValue({ok:true,json:async () => ({added:{},skipped:{}})});
  await importDataXml(file);
  expect(fetch).toHaveBeenCalledWith('http://api/data-exchange/import', expect.objectContaining({method:'POST',body:file}));
  expect((fetch as jest.Mock).mock.calls[0][1].headers.get('Content-Type')).toBe('application/xml');
  expect(useSeasonStore.getState().dataRevision).toBe(1);
});
it('preserves structured error and revision on import rejection', async () => {
  const details = [{collection:'harvests',index:0,code:'AREA',message:'Too much'}];
  (fetch as jest.Mock).mockResolvedValue({ok:false,status:422,json:async () => ({ok:false,error:{code:'INVALID_DATA',message:'Failed',details}})});
  await expect(importDataXml(file)).rejects.toEqual(new ApiError(422,'INVALID_DATA','Failed',details));
  expect(useSeasonStore.getState().dataRevision).toBe(0);
});
it('exports the exact downloaded Blob without invalidation', async () => {
  const blob = new Blob(['<agro-data/>'], {type:'application/xml'});
  (fetch as jest.Mock).mockResolvedValue({ok:true,blob:async () => blob});
  expect(await exportDataXml()).toBe(blob);
  expect(useSeasonStore.getState().dataRevision).toBe(0);
});
