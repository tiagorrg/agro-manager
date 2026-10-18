import '@testing-library/jest-dom';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import XmlImportPanel from './XmlImportPanel';
import { importDataXml, XML_COLLECTIONS } from '../shared/api/dataExchange';
import { ApiError } from '../shared/api/client';
import { useSeasonStore } from '../store/seasonStore';
import { fetchSeasons } from '../shared/api/seasons';
jest.mock('../shared/api/dataExchange', () => ({
  ...jest.requireActual('../shared/api/dataExchange'),
  importDataXml: jest.fn(),
  XML_COLLECTIONS: ['fields', 'crops', 'seasons', 'operationTypes', 'equipment', 'plantings', 'operations', 'harvests', 'operationEquipment'],
}));
jest.mock('../shared/api/seasons', () => ({ fetchSeasons: jest.fn() }));
const file = new File(['<agro-data/>'], 'данные.xml', {type:'application/xml'});
const originalInvalidate = useSeasonStore.getState().invalidateData;
let invalidateData: jest.SpyInstance;
beforeEach(() => {
  jest.clearAllMocks(); localStorage.clear();
  useSeasonStore.setState({seasons:[], selectedSeasonId:'missing', error:null, loading:false, dataRevision:0, invalidateData:originalInvalidate});
  invalidateData = jest.spyOn(useSeasonStore.getState(), 'invalidateData');
});
afterEach(() => {invalidateData.mockRestore(); useSeasonStore.setState({invalidateData:originalInvalidate});});
function submit() {
  render(<XmlImportPanel canImport />);
  const input = screen.getByLabelText('Файл XML') as HTMLInputElement;
  fireEvent.change(input, {target:{files:[file]}});
  fireEvent.click(screen.getByRole('button', {name:'Импортировать XML'}));
  return input;
}
test('import failure keeps selected file and current data', async () => {
  (importDataXml as jest.Mock).mockRejectedValue(new ApiError(422, 'INVALID_DATA', 'Ошибка данных', [{collection:'harvests',index:2,id:'h3',code:'AREA',message:'Площадь превышена'}]));
  const fileInput = submit();
  const errorElement = await screen.findByRole('alert');
  expect(fileInput.files?.[0]).toBe(file);
  expect(invalidateData).not.toHaveBeenCalled();
  expect(errorElement).toHaveTextContent('harvests');
  expect(errorElement).toHaveTextContent('запись 3');
  expect(errorElement).toHaveTextContent('h3');
  expect(errorElement).toHaveTextContent('Площадь превышена');
  expect(fetchSeasons).not.toHaveBeenCalled();
  expect(useSeasonStore.getState().selectedSeasonId).toBe('missing');
});
test('success shows every collection and reloads seasons validating selected ID', async () => {
  const counts = Object.fromEntries(XML_COLLECTIONS.map(key => [key,2]));
  (importDataXml as jest.Mock).mockResolvedValue({added:counts,skipped:counts});
  (fetchSeasons as jest.Mock).mockResolvedValue([{id:'valid', name:'Сезон',dateStart:'2030-01-01',dateEnd:'2030-12-31'}]);
  submit();
  await waitFor(() => expect(useSeasonStore.getState().selectedSeasonId).toBe('valid'));
  expect(screen.getByRole('status')).toHaveTextContent('Импорт завершён');
  for (const key of XML_COLLECTIONS) expect(screen.getByTestId(`xml-count-${key}`)).toHaveTextContent('2');
  expect(importDataXml).toHaveBeenCalledWith(file);
});
test('committed import remains successful when season reload fails, retry does not import again', async () => {
  const counts = Object.fromEntries(XML_COLLECTIONS.map(key => [key,0]));
  (importDataXml as jest.Mock).mockResolvedValue({added:counts,skipped:counts});
  (fetchSeasons as jest.Mock).mockRejectedValueOnce(new Error('Нет соединения')).mockResolvedValueOnce([]);
  submit();
  expect(await screen.findByRole('alert')).toHaveTextContent('Импорт сохранён');
  expect(screen.getByRole('status')).toHaveTextContent('Импорт завершён');
  fireEvent.click(screen.getByRole('button', {name:'Повторить загрузку сезонов'}));
  await waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument());
  expect(importDataXml).toHaveBeenCalledTimes(1);
});
test('guest sees read-only explanation and no upload controls', () => {
  render(<XmlImportPanel canImport={false} />);
  expect(screen.getByText(/Импорт доступен агроному/)).toBeVisible();
  expect(screen.queryByLabelText('Файл XML')).not.toBeInTheDocument();
});
