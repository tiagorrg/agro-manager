import { useRef, useState, type FormEvent } from 'react';
import { ApiError } from '../shared/api/client';
import { importDataXml, isImportIssue, XML_COLLECTIONS, type ImportCounts } from '../shared/api/dataExchange';
import { useSeasonStore } from '../store/seasonStore';

const LABELS = ['Поля', 'Культуры', 'Сезоны', 'Типы работ', 'Техника', 'Посевы', 'Операции', 'Сборы', 'Техника операций'];
export default function XmlImportPanel({canImport}: {canImport: boolean}) {
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<Error | null>(null);
  const [result, setResult] = useState<ImportCounts | null>(null);
  const [reloadError, setReloadError] = useState<string | null>(null);
  async function reloadSeasons() {
    try {
      await useSeasonStore.getState().loadSeasons();
      const failure = useSeasonStore.getState().error;
      setReloadError(failure?.message ?? null);
    } catch (failure) {
      setReloadError(failure instanceof Error ? failure.message : String(failure));
    }
  }
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!canImport || !file || busy) return;
    setBusy(true); setError(null); setResult(null); setReloadError(null);
    try {
      const counts = await importDataXml(file); // shared requestJson invalidates data once, on success only
      setResult(counts);
      setFile(null);
      if (input.current) input.current.value = '';
      await reloadSeasons();
    } catch (failure) {
      setError(failure instanceof Error ? failure : new Error(String(failure)));
    } finally { setBusy(false); }
  }
  const issues = error instanceof ApiError && Array.isArray(error.details) ? error.details.filter(isImportIssue) : [];
  return <section className="bg-white rounded-xl border border-gray-200 p-4 sm:p-6 space-y-4">
    <h2 className="text-lg font-semibold">Импорт XML</h2>
    <p className="text-sm text-gray-600">Добавляются новые записи всех сезонов. Идентичные записи пропускаются; конфликт или ошибка отменяют весь импорт файла. Лимит — 15 МиБ.</p>
    {canImport ? <form onSubmit={submit} className="space-y-3">
      <label className="block text-sm font-medium">Файл XML
        <input ref={input} type="file" accept=".xml,application/xml,text/xml" disabled={busy} className="block w-full min-w-0 mt-2 text-sm" onChange={event => {setFile(event.target.files?.[0] ?? null); setError(null); setResult(null); setReloadError(null);}} />
      </label>
      <button type="submit" disabled={!file || busy} className="bg-green-primary text-white rounded-lg px-4 py-2 disabled:opacity-50">{busy ? 'Импортируется…' : 'Импортировать XML'}</button>
    </form> : <p className="text-sm text-gray-600">Импорт доступен агроному. Для вашей роли доступен экспорт.</p>}
    {error && <div role="alert" className="text-red-700 break-words"><p>{error.message}</p>
      {issues.length > 0 && <ul className="list-disc pl-5">{issues.map((issue, index) => <li key={index}>{issue.collection} · {issue.index < 0 ? 'весь набор' : `запись ${issue.index + 1}`}{issue.id ? ` · ${issue.id}` : ''}: {issue.message} ({issue.code})</li>)}</ul>}
      <p>Файл сохранён в форме. Проверьте причину ошибки перед повтором.</p>
    </div>}
    {result && <div><p role="status" className="text-green-800">Импорт завершён.</p>
      <table className="w-full text-sm mt-3"><caption className="sr-only">Результат по коллекциям</caption><thead><tr className="text-left"><th>Коллекция</th><th>Добавлено</th><th>Пропущено</th></tr></thead><tbody>
        {XML_COLLECTIONS.map((key,index) => <tr key={key} data-testid={`xml-count-${key}`} className="border-t"><th className="text-left font-normal py-2">{LABELS[index]}</th><td>{result.added[key]}</td><td>{result.skipped[key]}</td></tr>)}
      </tbody></table>
    </div>}
    {reloadError && <div role="alert" className="text-amber-800 break-words"><p>Импорт сохранён, но загрузить сезоны не удалось: {reloadError}. Повторный импорт не требуется.</p>
      <button type="button" disabled={busy} onClick={async () => {setBusy(true); await reloadSeasons(); setBusy(false);}} className="underline mt-2">Повторить загрузку сезонов</button>
    </div>}
  </section>;
}
