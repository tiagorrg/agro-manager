import { IS_DEMO_MODE, getRouterBasename } from "../shared/config";
import { useEffect, useState } from "react";
import { useSeasonStore } from "../store/seasonStore";
import { DemoStorageError, exportLegacyBackup } from "../shared/demo/storage";
import { downloadGeneratedDocument } from "../pages/Documents/docx";

export default function SeasonSelector() {
  const { seasons, selectedSeasonId, loading, loadSeasons, selectSeason } = useSeasonStore();

  useEffect(() => {
    void loadSeasons();
  }, [loadSeasons]);

  const selectedSeason = seasons.find((season) => season.id === selectedSeasonId);
  const fullLabel = selectedSeason
    ? `${selectedSeason.name} · ${selectedSeason.dateStart} — ${selectedSeason.dateEnd}`
    : "Выбор производственного сезона";

  return (
    <label
      title={fullLabel}
      className="inline-flex min-w-0 items-center gap-1.5 rounded-lg border border-gray-200 bg-gray-50/80 px-2.5 py-1 text-xs sm:text-sm hover:border-green-300 focus-within:ring-2 focus-within:ring-green-500/25 focus-within:border-green-500 transition-colors"
    >
      <svg
        aria-hidden="true"
        viewBox="0 0 20 20"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
        className="w-3.5 h-3.5 text-gray-400 shrink-0"
      >
        <rect x="3" y="4.5" width="14" height="12.5" rx="2" />
        <path d="M6.5 2.5v3M13.5 2.5v3M3 8.5h14" strokeLinecap="round" />
      </svg>
      <span className="hidden sm:inline text-[11px] font-medium text-gray-400 shrink-0">
        Сезон
      </span>
      <select
        data-testid="season-select"
        aria-label="Сезон"
        value={selectedSeasonId ?? ""}
        disabled={loading || !seasons.length}
        onChange={(event) => selectSeason(event.target.value)}
        className="min-w-0 max-w-[120px] sm:max-w-[165px] bg-transparent font-medium text-gray-700 focus:outline-none cursor-pointer truncate disabled:cursor-not-allowed disabled:text-gray-400"
      >
        {!selectedSeasonId && <option value="">{loading ? "Загрузка…" : "Нет сезонов"}</option>}
        {seasons.map((season) => (
          <option key={season.id} value={season.id}>
            {season.name}
          </option>
        ))}
      </select>
    </label>
  );
}

export function SeasonStatusBanner() {
  const { seasons, loading, error, loadSeasons } = useSeasonStore();
  const [downloadError, setDownloadError] = useState<string | null>(null);
  const storageError = error instanceof DemoStorageError ? error : null;

  if (!error && (loading || seasons.length > 0)) {
    return null;
  }

  const downloadBackup = () => {
    try {
      downloadGeneratedDocument(exportLegacyBackup(), "agro-legacy-backup.json");
      setDownloadError(null);
    } catch (failure) {
      setDownloadError(failure instanceof Error ? failure.message : String(failure));
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 pt-3 text-sm">
      {!loading && !error && !seasons.length && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-amber-900">
          Чтобы начать учёт,{" "}
          <a
            className="font-medium text-green-700 underline"
            href={IS_DEMO_MODE ? "#/reference-data" : `${getRouterBasename() ?? ""}/reference-data`}
          >
            создайте первый сезон в справочниках
          </a>
          .
        </div>
      )}
      {error && (
        <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-red-700 space-y-1">
          <p>{error.message}</p>
          <div className="flex flex-wrap items-center gap-3">
            {storageError &&
              (storageError.legacyBackup !== null ? (
                <button type="button" onClick={downloadBackup} className="underline">
                  Скачать исходную JSON-копию
                </button>
              ) : (
                <span>Исходная копия v1 отсутствует.</span>
              ))}
            <button type="button" onClick={() => void loadSeasons()} className="underline font-medium">
              Повторить загрузку
            </button>
          </div>
          {downloadError && <p role="alert">{downloadError}</p>}
        </div>
      )}
    </div>
  );
}
