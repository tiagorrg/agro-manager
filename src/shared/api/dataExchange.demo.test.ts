import { exportDataXml, importDataXml } from './dataExchange';
jest.mock('../config', () => ({IS_DEMO_MODE:true,API_URL:'http://api'}));
it('blocks server-only XML calls in demo without network', async () => {
  global.fetch = jest.fn();
  await expect(exportDataXml()).rejects.toMatchObject({code:'SERVER_REQUIRED'});
  await expect(importDataXml(new File(['xml'],'data.xml'))).rejects.toMatchObject({code:'SERVER_REQUIRED'});
  expect(fetch).not.toHaveBeenCalled();
});
