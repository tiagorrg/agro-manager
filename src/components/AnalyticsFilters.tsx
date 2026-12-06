import type { AnalyticsFilters as Filters, HarvestFactDto } from "../shared/api/analytics";

const collator = new Intl.Collator("ru", { numeric: true, sensitivity: "base" });

export default function AnalyticsFilters({
  filters,
  onChange,
  facts,
  seasonMode,
  onSeasonChange,
}: {
  filters: Filters;
  onChange: (filters: Filters) => void;
  facts: HarvestFactDto[];
  seasonMode: string;
  onSeasonChange: (mode: string) => void;
}) {
  const options = (dimension: "field" | "crop" | "season") =>
    Array.from(new Map(facts.map((fact) => [fact[`${dimension}Id`], fact[`${dimension}Name`]]))).sort((a, b) =>
      collator.compare(a[1], b[1])
    );

  const labelClass = "text-[10px] font-medium text-gray-400 uppercase tracking-wide";
  const controlClass =
    "w-full min-w-0 border border-gray-200 rounded-lg px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-green-500/30 focus:border-green-500";

  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
      <label className="min-w-0 flex flex-col gap-1">
        <span className={labelClass}>Сезон</span>
        <select
          aria-label="Сезоны аналитики"
          className={controlClass}
          value={seasonMode}
          onChange={(event) => onSeasonChange(event.target.value)}
        >
          <option value="selected">Общий выбранный сезон</option>
          <option value="all">Все сезоны</option>
          {seasonMode.startsWith("snapshot:") &&
            !options("season").some(([id]) => "snapshot:" + id === seasonMode) && (
              <option value={seasonMode}>ID {seasonMode.slice(9)} — отсутствует среди фактов снимка</option>
            )}
          {options("season").map(([id, name]) => (
            <option key={id} value={"snapshot:" + id}>
              {name}
            </option>
          ))}
        </select>
      </label>

      {(["field", "crop"] as const).map((dimension) => (
        <label className="min-w-0 flex flex-col gap-1" key={dimension}>
          <span className={labelClass}>{dimension === "field" ? "Поле" : "Культура"}</span>
          <select
            aria-label={dimension === "field" ? "Поле аналитики" : "Культура аналитики"}
            className={controlClass}
            value={filters[`${dimension}Id`] ?? ""}
            onChange={(event) => onChange({ ...filters, [`${dimension}Id`]: event.target.value || undefined })}
          >
            <option value="">Все</option>
            {filters[`${dimension}Id`] &&
              !options(dimension).some(([id]) => id === filters[`${dimension}Id`]) && (
                <option value={filters[`${dimension}Id`]}>
                  ID {filters[`${dimension}Id`]} — отсутствует среди фактов снимка
                </option>
              )}
            {options(dimension).map(([id, name]) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </select>
        </label>
      ))}

      <label className="min-w-0 flex flex-col gap-1">
        <span className={labelClass}>Дата с</span>
        <input
          className={controlClass}
          type="date"
          aria-label="Дата с"
          value={filters.dateFrom ?? ""}
          max={filters.dateTo || undefined}
          onChange={(event) => onChange({ ...filters, dateFrom: event.target.value || undefined })}
        />
      </label>

      <label className="min-w-0 flex flex-col gap-1">
        <span className={labelClass}>Дата по</span>
        <input
          className={controlClass}
          type="date"
          aria-label="Дата по"
          value={filters.dateTo ?? ""}
          min={filters.dateFrom || undefined}
          onChange={(event) => onChange({ ...filters, dateTo: event.target.value || undefined })}
        />
      </label>
    </div>
  );
}
