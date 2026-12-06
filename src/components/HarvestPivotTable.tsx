import type { AnalyticsFilters, CubeRow, Dimension } from "../shared/api/analytics";

export const DIMENSIONS: Record<Dimension, string> = {
  field: "Поле",
  crop: "Культура",
  season: "Сезон",
  date: "Дата",
  month: "Месяц",
};

const collator = new Intl.Collator("ru", { numeric: true, sensitivity: "base" });

export function totals(rows: Pick<CubeRow, "grossHarvest" | "harvestedArea">[]) {
  const grossHarvest = rows.reduce((sum, row) => sum + row.grossHarvest, 0);
  const harvestedArea = rows.reduce((sum, row) => sum + row.harvestedArea, 0);
  return {
    grossHarvest,
    harvestedArea,
    yield: harvestedArea ? (grossHarvest * 10) / harvestedArea : null,
  };
}

const exactNumber = (value: number) =>
  value.toLocaleString("ru-RU", { maximumFractionDigits: 4 });

const compactNumber = (value: number) =>
  value.toLocaleString("ru-RU", { maximumFractionDigits: 2 });

export function measures(row: ReturnType<typeof totals>) {
  return `${exactNumber(row.grossHarvest)} т · ${exactNumber(row.harvestedArea)} га · ${row.yield === null ? "—" : exactNumber(row.yield)} ц/га`;
}

function dimensionValue(row: CubeRow, dimension: Dimension | "") {
  if (!dimension) return { id: "total", name: "Хозяйство" };
  if (dimension === "date" || dimension === "month") {
    return { id: row[dimension] ?? "", name: row[dimension] ?? "" };
  }
  return { id: row[`${dimension}Id`] ?? "", name: row[`${dimension}Name`] ?? "" };
}

/** Converts one pivot cell back into an exact facts slice (calendar month inclusive). */
export function drillFilters(rows: CubeRow[], dimensions: (Dimension | "")[]): AnalyticsFilters {
  const row = rows[0];
  const filters: AnalyticsFilters = {};
  for (const dimension of dimensions) {
    if (!dimension) continue;
    if (dimension === "date" && row.date) {
      filters.dateFrom = row.date;
      filters.dateTo = row.date;
    } else if (dimension === "month" && row.month) {
      filters.dateFrom = row.month + "-01";
      const [year, month] = row.month.split("-").map(Number);
      const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
      const days = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
      filters.dateTo = `${row.month}-${days[month - 1]}`;
    } else if (dimension === "field" || dimension === "crop" || dimension === "season") {
      filters[`${dimension}Id`] = row[`${dimension}Id`];
    }
  }
  // Day grouping is narrower than month grouping regardless of axis order.
  if (dimensions.includes("date") && row.date) {
    filters.dateFrom = row.date;
    filters.dateTo = row.date;
  }
  return filters;
}

function buildDrillLabel(
  rowDimension: Dimension | "",
  rowName: string,
  columnDimension: Dimension | "",
  columnName: string
): string {
  if (!rowDimension && !columnDimension) return "Всё хозяйство";
  if (!columnDimension) return rowName;
  if (!rowDimension) return columnName;
  return `${rowName} · ${columnName}`;
}

function CellMetrics({ summary, accent = false }: { summary: ReturnType<typeof totals>; accent?: boolean }) {
  return (
    <div className="flex flex-col items-center gap-0.5 leading-tight">
      <span className={`text-sm font-semibold ${accent ? "text-green-700" : "text-gray-800"}`}>
        {summary.yield === null ? "—" : `${compactNumber(summary.yield)} ц/га`}
      </span>
      <span className="text-[11px] text-gray-500 whitespace-nowrap">
        {compactNumber(summary.grossHarvest)} т · {compactNumber(summary.harvestedArea)} га
      </span>
    </div>
  );
}

export default function HarvestPivotTable({
  rows,
  rowDimension,
  columnDimension,
  onDrill,
}: {
  rows: CubeRow[];
  rowDimension: Dimension | "";
  columnDimension: Dimension | "";
  onDrill: (filters: AnalyticsFilters, label?: string) => void;
}) {
  if (!rows.length) {
    return (
      <div className="rounded-xl border border-dashed border-gray-200 py-8 text-center text-sm text-gray-400">
        Нет данных в выбранном срезе
      </div>
    );
  }

  const rowKeys = new Map(
    rows.map((row) => {
      const key = dimensionValue(row, rowDimension);
      return [key.id, key.name];
    })
  );
  const columns = new Map(
    rows.map((row) => {
      const key = dimensionValue(row, columnDimension);
      return [key.id, key.name];
    })
  );

  const sortedRows = Array.from(rowKeys.entries()).sort((a, b) => collator.compare(a[1], b[1]));
  const sortedColumns = Array.from(columns.entries()).sort((a, b) => collator.compare(a[1], b[1]));

  const showRowTotalsColumn = columnDimension !== "";
  const showFooterTotalsRow = rowDimension !== "";
  const grandSummary = totals(rows);

  return (
    <div className="max-w-full overflow-x-auto print:overflow-visible rounded-xl border border-gray-100">
      <table className="w-full min-w-[520px] text-sm border-collapse bg-white" data-testid="harvest-pivot">
        <caption className="text-left px-4 py-2.5 text-xs text-gray-400 bg-gray-50/50 border-b border-gray-100">
          Урожайность, ц/га (ниже: масса, т · убранная площадь, га). Нажмите ячейку для детализации.
        </caption>
        <thead>
          <tr className="bg-gray-50/80 text-xs font-medium text-gray-500">
            <th scope="col" className="px-4 py-3 border-b border-r border-gray-100 text-left">
              {rowDimension ? DIMENSIONS[rowDimension] : "Хозяйство"}
            </th>
            {sortedColumns.map(([id, name]) => (
              <th scope="col" className="px-4 py-3 border-b border-r border-gray-100 text-center last:border-r-0" key={id}>
                {columnDimension ? name : "Показатели"}
              </th>
            ))}
            {showRowTotalsColumn && (
              <th scope="col" className="px-4 py-3 border-b border-gray-100 text-center bg-gray-100/60">Итого</th>
            )}
          </tr>
        </thead>
        <tbody className="divide-y divide-gray-100">
          {sortedRows.map(([id, name]) => {
            const rowSubset = rows.filter((row) => dimensionValue(row, rowDimension).id === id);
            const rowTotal = totals(rowSubset);
            return (
              <tr key={id} className="hover:bg-gray-50/50 transition-colors">
                <th scope="row" className="px-4 py-3 border-r border-gray-100 text-left font-medium text-gray-800 whitespace-nowrap">
                  {name}
                </th>
                {sortedColumns.map(([columnId, columnName]) => {
                  const cell = rowSubset.filter(
                    (row) => dimensionValue(row, columnDimension).id === columnId
                  );
                  const cellSummary = cell.length ? totals(cell) : null;
                  const exact = cellSummary ? measures(cellSummary) : undefined;
                  const isSingleTotalCell = !showFooterTotalsRow && !showRowTotalsColumn;
                  return (
                    <td
                      className="px-3 py-2.5 border-r border-gray-100 text-center last:border-r-0"
                      key={columnId}
                      data-testid={isSingleTotalCell ? "pivot-total" : undefined}
                      title={exact}
                    >
                      {cellSummary ? (
                        <button
                          type="button"
                          className="w-full rounded-lg px-2 py-1 hover:bg-green-50/80 transition-colors cursor-pointer focus:outline-none focus:ring-2 focus:ring-green-500/30"
                          aria-label={`Детализация ${name} / ${columnName}`}
                          title={exact}
                          onClick={() =>
                            onDrill(
                              drillFilters(cell, [rowDimension, columnDimension]),
                              buildDrillLabel(rowDimension, name, columnDimension, columnName)
                            )
                          }
                        >
                          <CellMetrics summary={cellSummary} accent />
                        </button>
                      ) : (
                        <span className="text-gray-300">—</span>
                      )}
                    </td>
                  );
                })}
                {showRowTotalsColumn && (
                  <td
                    className="px-3 py-2.5 text-center bg-gray-50/60"
                    data-testid={!showFooterTotalsRow ? "pivot-total" : undefined}
                    title={measures(rowTotal)}
                  >
                    <CellMetrics summary={rowTotal} />
                  </td>
                )}
              </tr>
            );
          })}
        </tbody>
        {showFooterTotalsRow && (
          <tfoot>
            <tr className="bg-gray-50/90 border-t border-gray-200 font-semibold">
              <th scope="row" className="px-4 py-3 border-r border-gray-100 text-left text-gray-700">Итого</th>
              {sortedColumns.map(([id], index) => {
                const colTotal = totals(rows.filter((row) => dimensionValue(row, columnDimension).id === id));
                const isOnlyTotalCell = !showRowTotalsColumn && index === sortedColumns.length - 1;
                return (
                  <td
                    className="px-3 py-2.5 border-r border-gray-100 text-center last:border-r-0"
                    key={id}
                    data-testid={isOnlyTotalCell ? "pivot-total" : undefined}
                    title={measures(colTotal)}
                  >
                    <CellMetrics summary={colTotal} />
                  </td>
                );
              })}
              {showRowTotalsColumn && (
                <td
                  className="px-3 py-2.5 text-center bg-green-50/50"
                  data-testid="pivot-total"
                  title={measures(grandSummary)}
                >
                  <CellMetrics summary={grandSummary} />
                </td>
              )}
            </tr>
          </tfoot>
        )}
      </table>
    </div>
  );
}
