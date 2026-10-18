import { useState } from 'react';
import { useAuth } from '../../features/auth';
import { IS_DEMO_MODE } from '../../shared/config';
import { exportDataXml } from '../../shared/api/dataExchange';
import XmlImportPanel from '../../components/XmlImportPanel';

export default function DataExchangePage() {
  const {user} = useAuth();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function download() {
    setBusy(true); setError(null);
    try {
      const blob = await exportDataXml();
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url; link.download = 'agro-manager-v1.xml';
      document.body.appendChild(link); link.click(); link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (failure) {setError(failure instanceof Error ? failure.message : String(failure));}
    finally {setBusy(false);}
  }
  return <div className="space-y-5">
    <h1 className="text-2xl font-bold">Обмен данными XML</h1>
    {IS_DEMO_MODE ? <section className="bg-white rounded-xl border border-gray-200 p-4 sm:p-6 space-y-3" data-testid="xml-server-required">
      <p>XML-обмен доступен при подключённом сервере PostgreSQL. В автономной демо-версии импорт и экспорт XML недоступны.</p>
      <p className="text-sm text-gray-600">Локальная JSON-копия демо-данных — отдельный механизм восстановления; она не является XML-обменом.</p>
    </section> : <>
      <section className="bg-white rounded-xl border border-gray-200 p-4 sm:p-6 space-y-3">
        <h2 className="text-lg font-semibold">Экспорт XML</h2>
        <p className="text-sm text-gray-600">Все предметные данные всех сезонов в формате v1. Аудит и аналитика в файл не входят. Шаблоны DOCX управляются в разделе «Документы».</p>
        <button type="button" onClick={download} disabled={busy} className="bg-green-primary text-white rounded-lg px-4 py-2 disabled:opacity-50">{busy ? 'Экспортируется…' : 'Скачать XML'}</button>
        {error && <p role="alert" className="text-red-700 break-words">{error}</p>}
      </section>
      <XmlImportPanel canImport={user?.role === 'agronomist'} />
    </>}
  </div>;
}
