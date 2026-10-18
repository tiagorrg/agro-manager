import {IS_DEMO_MODE, getRouterBasename} from "../shared/config";
import { useEffect, useState } from "react";
import { useSeasonStore } from "../store/seasonStore";
import { DemoStorageError, exportLegacyBackup } from "../shared/demo/storage";
import { downloadGeneratedDocument } from "../pages/Documents/docx";
export default function SeasonSelector() {
  const {seasons, selectedSeasonId, loading, error, loadSeasons, selectSeason} = useSeasonStore();
  const [downloadError, setDownloadError] = useState<string | null>(null);
  useEffect(() => { void loadSeasons(); }, [loadSeasons]);
  const storageError = error instanceof DemoStorageError ? error : null;
  const downloadBackup = () => {
    try { downloadGeneratedDocument(exportLegacyBackup(), "agro-legacy-backup.json"); setDownloadError(null); }
    catch (failure) { setDownloadError(failure instanceof Error ? failure.message : String(failure)); }
  };
  return <div className="px-4 py-2 bg-white border-b border-gray-100 text-sm">
    <label className="flex min-w-0 max-w-xl items-center gap-3">Сезон
      <select data-testid="season-select" aria-label="Сезон" value={selectedSeasonId ?? ""} disabled={loading || !seasons.length}
        onChange={event => selectSeason(event.target.value)} className="min-w-0 max-w-full flex-1 border rounded-lg px-3 py-1.5">
        {!selectedSeasonId && <option value="">{loading ? "Загрузка…" : "Нет сезонов"}</option>}
        {seasons.map(season => <option key={season.id} value={season.id}>{season.name} · {season.dateStart} — {season.dateEnd}</option>)}
      </select>
    </label>
    {!loading && !error && !seasons.length && <p className="mt-2">Чтобы начать учёт, <a className="text-green-700 underline" href={IS_DEMO_MODE ? "#/reference-data" : `${getRouterBasename() ?? ""}/reference-data`}>создайте первый сезон в справочниках</a>.</p>}
    {error && <div role="alert" className="mt-2 text-red-700">
      <p>{error.message}</p>
      {storageError && (storageError.legacyBackup !== null
        ? <button onClick={downloadBackup} className="underline mr-3">Скачать исходную JSON-копию</button>
        : <p>Исходная копия v1 отсутствует.</p>)}
      <button onClick={() => void loadSeasons()} className="underline">Повторить загрузку</button>
    </div>}
    {downloadError && <p role="alert">{downloadError}</p>}
  </div>;
}
