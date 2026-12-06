import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useInRouterContext } from "react-router-dom";
import { useAuth } from "../../features/auth";
import { IS_DEMO_MODE } from "../../shared/config";
import { useSeasonStore } from "../../store/seasonStore";
import {
  fetchCube,
  fetchAnalyticsFacts,
  refreshAnalytics,
  type AnalyticsFilters as Filters,
  type CubeResult,
  type Dimension,
  type FactsResult,
} from "../../shared/api/analytics";
import AnalyticsFilters from "../../components/AnalyticsFilters";
import HarvestPivotTable, { DIMENSIONS, measures, totals } from "../../components/HarvestPivotTable";

const message = (failure: unknown) => (failure instanceof Error ? failure.message : String(failure));

const PRESETS: { id: string; label: string; row: Dimension | ""; column: Dimension | "" }[] = [
  { id: "field-crop", label: "Поля × Культуры", row: "field", column: "crop" },
  { id: "field-season", label: "Поля × Сезоны", row: "field", column: "season" },
  { id: "crop-season", label: "Культуры × Сезоны", row: "crop", column: "season" },
  { id: "farm", label: "Сводка по хозяйству", row: "", column: "" },
];

function formatSnapshotDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString("ru-RU", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function formatYield(grossHarvest: number, harvestedArea: number): string {
  if (!harvestedArea) return "—";
  return ((grossHarvest * 10) / harvestedArea).toLocaleString("ru-RU", {
    maximumFractionDigits: 2,
  });
}

export function YieldAnalyticsPanel() {
  const { user } = useAuth();
  const inRouter = useInRouterContext();
  const selectedSeasonId = useSeasonStore((state) => state.selectedSeasonId);
  const seasonLoading = useSeasonStore((state) => state.loading);
  const [seasonMode, setSeasonMode] = useState("selected");
  const [localFilters, setLocalFilters] = useState<Filters>({});
  const [rowDimension, setRowDimension] = useState<Dimension | "">("field");
  const [columnDimension, setColumnDimension] = useState<Dimension | "">("crop");
  const [version, setVersion] = useState(0);
  const [cubeState, setCubeState] = useState<{
    context: string;
    data: CubeResult | null;
    error: string | null;
    loading: boolean;
  } | null>(null);
  const [catalog, setCatalog] = useState<FactsResult | null>(null);
  const [catalogError, setCatalogError] = useState<string | null>(null);
  const [refreshError, setRefreshError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const refreshPending = useRef(false);
  const [drill, setDrill] = useState<{
    context: string;
    label?: string;
    data: FactsResult | null;
    error: string | null;
  } | null>(null);
  const drillRequest = useRef(0);

  const invalidDateRange = Boolean(
    localFilters.dateFrom && localFilters.dateTo && localFilters.dateFrom > localFilters.dateTo
  );
  const waitingForSeason = seasonMode === "selected" && seasonLoading && !selectedSeasonId;

  const filters = useMemo(
    () => ({
      ...localFilters,
      ...(seasonMode === "all"
        ? {}
        : {
            seasonId: seasonMode === "selected" ? selectedSeasonId ?? undefined : seasonMode.slice(9),
          }),
    }),
    [localFilters, seasonMode, selectedSeasonId]
  );

  const groupBy = useMemo(
    () =>
      Array.from(
        new Set([rowDimension, columnDimension].filter((value): value is Dimension => !!value))
      ),
    [rowDimension, columnDimension]
  );

  const context = JSON.stringify({ filters, groupBy, version });
  const currentContext = useRef(context);
  currentContext.current = context;

  const cube = cubeState?.context === context ? cubeState.data : null;
  const error = cubeState?.context === context ? cubeState.error : null;
  const loading =
    !invalidDateRange && (waitingForSeason || cubeState?.context !== context || cubeState.loading);

  useEffect(() => {
    if (IS_DEMO_MODE) return;
    let active = true;
    setCatalogError(null);
    fetchAnalyticsFacts()
      .then((result) => {
        if (active) setCatalog(result);
      })
      .catch((failure) => {
        if (active) setCatalogError(message(failure));
      });
    return () => {
      active = false;
    };
  }, [version]);

  useEffect(() => {
    if (IS_DEMO_MODE || invalidDateRange || waitingForSeason) return;
    let active = true;
    setCubeState({ context, data: null, error: null, loading: true });
    setDrill(null);
    drillRequest.current++;
    fetchCube({ groupBy, filters })
      .then((data) => {
        if (active) setCubeState({ context, data, error: null, loading: false });
      })
      .catch((failure) => {
        if (active) setCubeState({ context, data: null, error: message(failure), loading: false });
      });
    return () => {
      active = false;
    };
  }, [context, filters, groupBy, invalidDateRange, waitingForSeason]);

  async function refresh() {
    if (refreshPending.current) return;
    refreshPending.current = true;
    setRefreshing(true);
    setRefreshError(null);
    try {
      await refreshAnalytics();
      setVersion((value) => value + 1);
    } catch (failure) {
      setRefreshError(message(failure));
    } finally {
      refreshPending.current = false;
      setRefreshing(false);
    }
  }

  async function showDrill(cell: Filters, label?: string) {
    const request = ++drillRequest.current;
    const requestedContext = context;
    // A month cell must retain a narrower date slice chosen by the user.
    const slice = { ...filters, ...cell };
    if (filters.dateFrom && slice.dateFrom && filters.dateFrom > slice.dateFrom) {
      slice.dateFrom = filters.dateFrom;
    }
    if (filters.dateTo && slice.dateTo && filters.dateTo < slice.dateTo) {
      slice.dateTo = filters.dateTo;
    }
    setDrill({ context, label, data: null, error: null });
    try {
      const data = await fetchAnalyticsFacts(slice);
      if (request === drillRequest.current && requestedContext === currentContext.current) {
        setDrill({ context: requestedContext, label, data, error: null });
      }
    } catch (failure) {
      if (request === drillRequest.current && requestedContext === currentContext.current) {
        setDrill({ context: requestedContext, label, data: null, error: message(failure) });
      }
    }
  }

  function orientation(row: Dimension | "", column: Dimension | "") {
    setRowDimension(row);
    setColumnDimension(column);
  }

  const hasLocalSlice = Boolean(
    localFilters.fieldId || localFilters.cropId || localFilters.dateFrom || localFilters.dateTo
  );
  const showAllSeasonsHint =
    !loading &&
    seasonMode === "selected" &&
    ((cube?.snapshot && cube.snapshot.factsCount > 0 && cube.rows.length === 0 && !hasLocalSlice) ||
      (Boolean(error) && (catalog?.snapshot?.factsCount ?? 0) > 0));

  if (IS_DEMO_MODE) {
    return (
      <section
        data-testid="analytics-server-required"
        className="bg-white rounded-2xl border border-gray-100 shadow-sm p-6 space-y-2 text-sm text-gray-600"
      >
        <h2 className="text-base font-semibold text-gray-800">Серверная аналитика урожайности</h2>
        <p>
          Анализ урожайности по хранилищу данных доступен при подключённом сервере PostgreSQL.
          Автономная демо-версия не создаёт и не читает аналитическую витрину.
        </p>
        <p className="text-gray-500">
          Оперативные показатели и диаграммы по хозяйству доступны на вкладке «Оперативный отчёт».
        </p>
      </section>
    );
  }

  return (
    <div className="space-y-5 min-w-0">
      {/* Полоса статуса витрины */}
      <section className="bg-white rounded-2xl border border-gray-100 shadow-sm p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="space-y-1 min-w-0">
          {cube ? (
            cube.snapshot ? (
              <p data-testid="analytics-snapshot" className="text-sm font-medium text-gray-800 break-words">
                Данные на{" "}
                <time dateTime={cube.snapshot.completedAt} title={cube.snapshot.completedAt}>
                  {formatSnapshotDate(cube.snapshot.completedAt)}
                </time>{" "}
                · Фактов: {cube.snapshot.factsCount}
              </p>
            ) : (
              <p className="text-sm font-medium text-gray-800">
                Витрина урожайности ещё не создана.
                {user?.role !== "agronomist" && " Для создания снимка обратитесь к агроному."}
              </p>
            )
          ) : (
            <p className="text-sm text-gray-400">Проверка актуальности данных…</p>
          )}
          <p className="text-xs text-gray-400 print:hidden">
            Правки и новые сборы из журнала попадают в анализ после явного обновления данных.
          </p>
          {refreshError && (
            <p role="alert" className="text-xs text-red-600 pt-1">
              {refreshError} Прежний снимок сохранён.
            </p>
          )}
        </div>

        {user?.role === "agronomist" && (
          <button
            type="button"
            className="print:hidden shrink-0 px-4 py-2 text-sm font-medium text-white bg-green-primary rounded-lg hover:bg-green-700 transition-colors disabled:opacity-50"
            disabled={refreshing || loading}
            onClick={() => void refresh()}
          >
            {refreshing ? "Обновляется…" : cube && !cube.snapshot ? "Создать снимок" : "Обновить данные"}
          </button>
        )}
      </section>

      {/* Панель фильтров, пресетов и сводной таблицы */}
      <section className="bg-white rounded-2xl border border-gray-100 shadow-sm p-4 sm:p-6 space-y-4 min-w-0 print:shadow-none print:border-0 print:p-0">
        <div className="hidden print:block pb-2 border-b border-gray-200">
          <h2 className="text-xl font-bold text-gray-800">Анализ урожайности</h2>
        </div>

        <div className="print:hidden space-y-4">
          <AnalyticsFilters
            filters={localFilters}
            onChange={setLocalFilters}
            facts={catalog?.facts ?? []}
            seasonMode={seasonMode}
            onSeasonChange={setSeasonMode}
          />

          {invalidDateRange && (
            <p role="alert" className="text-sm text-red-600 bg-red-50 border border-red-100 rounded-xl px-3 py-2">
              Дата начала периода не может быть позже даты окончания.
            </p>
          )}

          {catalogError && (
            <p role="alert" className="text-sm text-amber-700 bg-amber-50 border border-amber-100 rounded-xl px-3 py-2">
              Не удалось загрузить варианты фильтров: {catalogError}
            </p>
          )}

          {catalog?.snapshot && cube?.snapshot && catalog.snapshot.id !== cube.snapshot.id && (
            <p role="status" className="text-sm text-amber-700 bg-amber-50 border border-amber-100 rounded-xl px-3 py-2">
              Варианты фильтров относятся к другому снимку. Обновите страницу для синхронизации.
            </p>
          )}

          {/* Быстрые пресеты и настройка осей */}
          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-3 pt-1 border-t border-gray-100">
            <div className="flex flex-wrap gap-1.5">
              {PRESETS.map((preset) => {
                const active = rowDimension === preset.row && columnDimension === preset.column;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => orientation(preset.row, preset.column)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                      active
                        ? "bg-green-50 text-green-700 border-green-200"
                        : "bg-white text-gray-600 border-gray-200 hover:bg-gray-50"
                    }`}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>

            <div className="flex flex-wrap gap-2 items-end">
              {(["row", "column"] as const).map((axis) => (
                <label key={axis} className="flex flex-col gap-1">
                  <span className="text-[10px] font-medium text-gray-400 uppercase tracking-wide">
                    {axis === "row" ? "Строки" : "Столбцы"}
                  </span>
                  <select
                    className="border border-gray-200 rounded-lg px-3 py-1.5 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-green-500/30 focus:border-green-500"
                    aria-label={axis === "row" ? "Строки" : "Столбцы"}
                    value={axis === "row" ? rowDimension : columnDimension}
                    onChange={(event) => {
                      const value = event.target.value as Dimension | "";
                      orientation(
                        axis === "row" ? value : value === rowDimension ? "" : rowDimension,
                        axis === "column" ? value : value === columnDimension ? "" : columnDimension
                      );
                    }}
                  >
                    <option value="">Хозяйство</option>
                    {Object.entries(DIMENSIONS).map(([key, label]) => (
                      <option key={key} value={key}>
                        {label}
                      </option>
                    ))}
                  </select>
                </label>
              ))}
              <button
                type="button"
                className="px-3 py-1.5 text-sm font-medium text-gray-600 border border-gray-200 rounded-lg hover:bg-gray-50 transition-colors"
                onClick={() => orientation(columnDimension, rowDimension)}
              >
                Повернуть таблицу
              </button>
            </div>
          </div>
        </div>

        {loading && (
          <div role="status" className="py-8 text-center text-sm text-gray-400">
            Загрузка данных…
          </div>
        )}

        {error && !invalidDateRange && (
          <p role="alert" className="text-sm text-red-600 break-words">
            {error}
          </p>
        )}

        {showAllSeasonsHint && (
          <div className="print:hidden flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-amber-100 bg-amber-50/70 px-4 py-3 text-sm text-amber-900">
            <span>В выбранном сезоне нет зафиксированных сборов урожая в снимке.</span>
            <button
              type="button"
              onClick={() => setSeasonMode("all")}
              className="shrink-0 px-3 py-1.5 text-xs font-medium text-amber-900 bg-white border border-amber-200 rounded-lg hover:bg-amber-100/60 transition-colors"
            >
              Показать все сезоны
            </button>
          </div>
        )}

        {!loading && cube && (
          <div className="space-y-3">
            <p data-testid="analytics-summary" className="text-sm text-gray-600">
              {cube.rows.length
                ? `Итого в срезе: ${measures(totals(cube.rows))}`
                : "В выбранном срезе нет записанных сборов."}
            </p>
            <HarvestPivotTable
              rows={cube.rows}
              rowDimension={rowDimension}
              columnDimension={columnDimension}
              onDrill={(slice, label) => void showDrill(slice, label)}
            />
          </div>
        )}
      </section>

      {/* Детализация выбранной ячейки */}
      {drill?.context === context && (
        <section
          data-testid="analytics-drilldown"
          className="bg-white rounded-2xl border border-gray-100 shadow-sm p-4 sm:p-6 min-w-0 space-y-3 print:shadow-none print:border-gray-200"
        >
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-gray-800">
                Записи сбора урожая{drill.label ? ` · ${drill.label}` : ""}
              </h2>
              {drill.data && (
                <p className="text-xs text-gray-400 mt-0.5 break-words">
                  Снимок детализации:{" "}
                  {drill.data.snapshot ? (
                    <time dateTime={drill.data.snapshot.completedAt} title={drill.data.snapshot.completedAt}>
                      {formatSnapshotDate(drill.data.snapshot.completedAt)}
                    </time>
                  ) : (
                    "ещё не создан"
                  )}{" "}
                  · Фактов: {drill.data.snapshot?.factsCount ?? "—"}
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={() => setDrill(null)}
              className="print:hidden text-xs font-medium text-gray-500 hover:text-gray-800 px-2.5 py-1 rounded-lg border border-gray-200 hover:bg-gray-50"
            >
              Закрыть
            </button>
          </div>

          {drill.error && (
            <p role="alert" className="text-sm text-red-600">
              {drill.error}
            </p>
          )}
          {!drill.data && !drill.error && (
            <p role="status" className="text-sm text-gray-400">
              Загрузка детализации…
            </p>
          )}
          {drill.data && (
            <>
              {cube?.snapshot?.id !== drill.data.snapshot?.id && (
                <p role="status" className="text-sm text-amber-700 bg-amber-50 border border-amber-100 rounded-xl px-3 py-2">
                  Хранилище обновилось между запросами. Детализация показывает свой снимок; повторно откройте раздел для согласования с кубом.
                </p>
              )}
              {!drill.data.facts.length ? (
                <p className="text-sm text-gray-400">Нет записей в детализации</p>
              ) : (
                <div className="overflow-x-auto print:overflow-visible rounded-xl border border-gray-100">
                  <table className="w-full text-sm border-collapse">
                    <thead>
                      <tr className="bg-gray-50/80 text-xs font-medium text-gray-500">
                        {["Дата", "Поле", "Культура", "Сезон", "Масса, т", "Площадь, га", "Урожайность, ц/га"].map(
                          (name) => (
                            <th className="px-3 py-2.5 border-b border-gray-100 text-left" key={name}>
                              {name}
                            </th>
                          )
                        )}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100">
                      {drill.data.facts.map((fact) => (
                        <tr key={fact.id} data-testid={`analytics-fact-${fact.id}`} className="hover:bg-gray-50/50">
                          <td className="px-3 py-2 text-gray-700 whitespace-nowrap">{fact.date}</td>
                          <td className="px-3 py-2">
                            {inRouter ? (
                              <Link
                                to={`/fields/${fact.fieldId}`}
                                className="text-green-700 hover:underline font-medium"
                              >
                                {fact.fieldName}
                              </Link>
                            ) : (
                              <span className="font-medium text-gray-800">{fact.fieldName}</span>
                            )}
                          </td>
                          <td className="px-3 py-2 text-gray-700">{fact.cropName}</td>
                          <td className="px-3 py-2 text-gray-500">{fact.seasonName}</td>
                          <td className="px-3 py-2 text-gray-800 tabular-nums">
                            {fact.grossHarvest.toLocaleString("ru-RU", { maximumFractionDigits: 4 })}
                          </td>
                          <td className="px-3 py-2 text-gray-800 tabular-nums">
                            {fact.harvestedArea.toLocaleString("ru-RU", { maximumFractionDigits: 4 })}
                          </td>
                          <td className="px-3 py-2 font-medium text-gray-800 tabular-nums">
                            {formatYield(fact.grossHarvest, fact.harvestedArea)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </>
          )}
        </section>
      )}
    </div>
  );
}

export default function AnalyticsPage() {
  return (
    <div className="max-w-5xl mx-auto py-8 px-4 space-y-5 min-w-0">
      <h1 className="text-xl font-bold text-gray-800">Анализ урожайности</h1>
      <YieldAnalyticsPanel />
    </div>
  );
}
