import type { FieldDetail } from "../../entities/field/types";
import type { Operation } from "../../entities/operation/types";
import type { DashboardData } from "../api/dashboard";
import type { ReportFilters, ReportsData, ReportScope } from "../api/reports";
import type {
  RecommendationItem,
  RecommendationSeverity,
  RecommendationsData,
} from "../api/recommendations";
import { requireDemoSnapshot, mutateDemoSnapshot } from "./storage";
import {
  seasonContext,
  resolveSeason,
  findById,
  projectOperation,
  projectHarvest,
  mutateEntity,
  operationTypes,
  date,
  domainError,
} from "./seasonalData";
import type { DemoSnapshot, Entity } from "./seasonalData";
const TYPE_LABELS: Record<string, string> = {
  Посев: "Посев",
  Обработка: "Обработка",
  Уборка: "Уборка",
  ВнесениеУдобрений: "Внесение удобрений",
};
const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value));
const round = (value: number) => Number(value.toFixed(1));
function getFields(seasonId?: string) {
  return seasonContext(requireDemoSnapshot(), seasonId).fields;
}
function getOperations(seasonId?: string) {
  return seasonContext(requireDemoSnapshot(), seasonId).operations;
}
function getFieldDetail(id: string, seasonId?: string): FieldDetail {
  const c = seasonContext(requireDemoSnapshot(), seasonId);
  return {
    ...findById(c.fields, id),
    operations: c.operations.filter((o) => o.fieldId === id),
    harvests: c.harvests.filter((h) => h.fieldId === id),
  };
}
function getDashboard(d: DemoSnapshot, seasonId?: string): DashboardData {
  const { season, fields, plantings, operations, harvests } = seasonContext(
    d,
    seasonId,
  );
  const totalArea = fields.reduce((sum, f) => sum + f.area, 0);
  const cropArea: Record<string, number> = {};
  for (const p of plantings) {
    const name = findById(d.crops, p.cropId).name;
    cropArea[name] = (cropArea[name] ?? 0) + p.area;
  }
  const unplanted = Math.max(
    0,
    totalArea - plantings.reduce((sum, p) => sum + p.area, 0),
  );
  if (unplanted > 0) cropArea["Не засеяно"] = unplanted;
  const history: Record<string, number> = {};
  for (const h of d.harvests) {
    const p = findById(d.plantings, h.plantingId),
      s = findById(d.seasons, p.seasonId);
    if (!season || s.dateEnd > season.dateEnd) continue;
    const year = s.dateEnd.slice(0, 4);
    history[year] = (history[year] ?? 0) + h.grossHarvest;
  }
  const yieldByYear = Object.entries(history)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([year, totalGross]) => ({
      year: Number(year),
      totalGross: round(totalGross),
    }));
  const last = yieldByYear.at(-1),
    previous = yieldByYear.at(-2);
  const completedOps = operations.filter(
    (o) => o.calendarStatus === "Выполнено",
  ).length;
  return {
    totalArea: round(totalArea),
    areaTrend: null,
    activeFields: new Set(plantings.map((p) => p.fieldId)).size,
    seasonHarvest: round(harvests.reduce((sum, h) => sum + h.grossHarvest, 0)),
    hasSeasonHarvestData: harvests.length > 0,
    harvestForecast: last?.totalGross ?? 0,
    harvestTrend:
      previous?.totalGross && last
        ? round(
            ((last.totalGross - previous.totalGross) / previous.totalGross) *
              100,
          )
        : null,
    completedOps,
    totalOps: operations.length,
    completedOpsPercent: operations.length
      ? round((completedOps / operations.length) * 100)
      : 0,
    cropsDistribution: Object.entries(cropArea).map(([crop, area]) => ({
      crop,
      area: round(area),
      percentage: totalArea ? round((area / totalArea) * 100) : 0,
    })),
    recentOperations: [...operations]
      .sort((a, b) => b.date.localeCompare(a.date) || a.id.localeCompare(b.id))
      .slice(0, 5)
      .map((o) => ({ ...o, fieldName: o.field.name })),
    yieldByYear,
  };
}
function isInPeriod(
  item: { date: string },
  dateFrom?: string,
  dateTo?: string,
) {
  if (dateFrom && item.date < dateFrom) return false;
  if (dateTo && item.date > dateTo) return false;
  return true;
}

function countBy<T>(items: T[], keyGetter: (item: T) => string | undefined) {
  return items.reduce<Record<string, number>>((acc, item) => {
    const key = keyGetter(item);
    if (key) acc[key] = (acc[key] || 0) + 1;
    return acc;
  }, {});
}

function getReports(
  d: DemoSnapshot,
  filters: ReportFilters = { scope: "farm" },
): ReportsData {
  const context = seasonContext(d, filters.seasonId);
  for (const v of [filters.dateFrom, filters.dateTo])
    if (v !== undefined && !date(v))
      domainError("Некорректная дата", 400, "INVALID_REQUEST");
  if (filters.dateFrom && filters.dateTo && filters.dateFrom > filters.dateTo)
    domainError("Начало периода позже окончания", 400, "INVALID_REQUEST");
  const scope: ReportScope = filters.scope === "field" ? "field" : "farm";
  const fields = context.fields;
  const selectedField =
    scope === "field"
      ? fields.find((field) => field.id === filters.fieldId) || null
      : null;

  if (scope === "field" && !selectedField) {
    domainError("Поле для отчета не найдено", 404, "NOT_FOUND");
  }

  const reportFields = selectedField ? [selectedField] : fields;
  const fieldIds = new Set(reportFields.map((field) => field.id));
  const reportOperations = context.operations.filter(
    (operation) =>
      fieldIds.has(operation.fieldId) &&
      isInPeriod(operation, filters.dateFrom, filters.dateTo),
  );
  const reportHarvests = context.harvests.filter(
    (harvest) =>
      fieldIds.has(harvest.fieldId) &&
      isInPeriod(harvest, filters.dateFrom, filters.dateTo),
  );
  const byType = countBy(reportOperations, (operation) => operation.type);
  const byStatus = countBy(
    reportOperations,
    (operation) => operation.calendarStatus,
  );
  const byMonth = countBy(reportOperations, (operation) =>
    operation.date.slice(0, 7),
  );
  const yieldByYear = reportHarvests.reduce<Record<string, number>>(
    (acc, harvest) => {
      const year = context.season!.dateEnd.slice(0, 4);
      acc[year] = (acc[year] || 0) + harvest.grossHarvest;
      return acc;
    },
    {},
  );
  const total = reportOperations.length;
  const completed = byStatus["Выполнено"] || 0;
  const topType = Object.entries(byType).sort(([, a], [, b]) => b - a)[0];
  const insights =
    total === 0
      ? ["За выбранный период операции не найдены."]
      : [
          `За выбранный период выполнено ${Math.round((completed / total) * 100)}% операций (${completed} из ${total}).`,
        ];

  if (topType) {
    insights.push(
      `Наибольшая нагрузка пришлась на операции типа "${TYPE_LABELS[topType[0]] || topType[0]}" — ${topType[1]} шт.`,
    );
  }

  if (selectedField) {
    const mass = reportHarvests.reduce((sum, h) => sum + h.grossHarvest, 0);
    const area = reportHarvests.reduce((sum, h) => sum + h.harvestedArea, 0);
    insights.push(
      area > 0
        ? `Средняя урожайность поля "${selectedField.name}" за период — ${((mass * 10) / area).toFixed(1)} ц/га.`
        : `По полю "${selectedField.name}" за выбранный период нет данных по урожайности.`,
    );
  }
  return {
    scope,
    filters: {
      seasonId: context.season?.id ?? null,
      fieldId: filters.fieldId || "",
      dateFrom: filters.dateFrom || "",
      dateTo: filters.dateTo || "",
    },
    selectedField: selectedField
      ? {
          id: selectedField.id,
          name: selectedField.name,
          area: selectedField.area,
          crop: selectedField.currentCrop?.name ?? null,
        }
      : null,
    byType,
    byStatus,
    byMonth,
    yieldByYear: Object.fromEntries(
      Object.entries(yieldByYear).map(([year, mass]) => [year, round(mass)]),
    ),
    byField: reportFields.map((field) => {
      const fieldOps = reportOperations.filter(
        (operation) => operation.fieldId === field.id,
      );
      return {
        id: field.id,
        name: field.name,
        area: field.area,
        crop: field.currentCrop?.name ?? null,
        total: fieldOps.length,
        completed: fieldOps.filter(
          (operation) => operation.calendarStatus === "Выполнено",
        ).length,
      };
    }),
    insights,
    totals: {
      operations: reportOperations.length,
      fields: reportFields.length,
      totalArea: +reportFields
        .reduce((sum, field) => sum + field.area, 0)
        .toFixed(1),
    },
  };
}

function moscowTodayIso() {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Moscow",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const values = Object.fromEntries(
    parts.map((part) => [part.type, part.value]),
  );
  return `${values.year}-${values.month}-${values.day}`;
}

function daysBetween(from: Date, to: Date) {
  return Math.round((to.getTime() - from.getTime()) / (24 * 60 * 60 * 1000));
}

function getRecommendations(
  d: DemoSnapshot,
  seasonId?: string,
): RecommendationsData {
  const context = seasonContext(d, seasonId);
  const todayIso = moscowTodayIso();
  const today = new Date(`${todayIso}T00:00:00Z`);
  const operations = [...context.operations].sort(
    (a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id),
  );
  const fields = context.fields;
  const planned = operations.filter(
    (operation) =>
      operation.status === "План" ||
      operation.calendarStatus === "Запланировано",
  );
  const recommendations: RecommendationItem[] = [];

  planned
    .filter((operation) => new Date(`${operation.date}T00:00:00Z`) < today)
    .slice(0, 4)
    .forEach((operation) => {
      const lateBy = Math.abs(
        daysBetween(today, new Date(`${operation.date}T00:00:00Z`)),
      );
      const field = fields.find((item) => item.id === operation.fieldId);
      recommendations.push({
        id: `overdue-${operation.id}`,
        severity: lateBy > 30 ? "high" : "medium",
        kind: "overdue",
        title: `${TYPE_LABELS[operation.type] || operation.type} — ${field?.name || operation.fieldId}`,
        description: `Плановая операция просрочена на ${lateBy} дн. Перенесите дату или закройте задачу фактом.`,
        fieldId: operation.fieldId,
        fieldName: field?.name || operation.fieldId,
        operationId: operation.id,
        date: operation.date,
        actionLabel: "Открыть поле",
        actionHref: `/fields/${operation.fieldId}`,
      });
    });

  operations
    .filter((operation) => operation.calendarStatus === "В процессе")
    .slice(0, 3)
    .forEach((operation) => {
      const age = Math.max(
        0,
        daysBetween(today, new Date(`${operation.date}T00:00:00Z`)) * -1,
      );
      const field = fields.find((item) => item.id === operation.fieldId);
      recommendations.push({
        id: `stale-${operation.id}`,
        severity: age > 7 ? "high" : "medium",
        kind: "stale",
        title: `${TYPE_LABELS[operation.type] || operation.type} — ${field?.name || operation.fieldId}`,
        description: `Операция находится в работе ${age} дн. Проверьте фактическое выполнение и обновите статус.`,
        fieldId: operation.fieldId,
        fieldName: field?.name || operation.fieldId,
        operationId: operation.id,
        date: operation.date,
        actionLabel: "Открыть поле",
        actionHref: `/fields/${operation.fieldId}`,
      });
    });

  const historical = !context.season || context.season.dateEnd < todayIso;
  if (!historical)
    planned
      .filter((operation) => new Date(`${operation.date}T00:00:00Z`) >= today)
      .slice(0, 3)
      .forEach((operation) => {
        const field = fields.find((item) => item.id === operation.fieldId);
        recommendations.push({
          id: `upcoming-${operation.id}`,
          severity: "info",
          kind: "upcoming",
          title: `${TYPE_LABELS[operation.type] || operation.type} — ${field?.name || operation.fieldId}`,
          description: `Ближайшая плановая работа назначена на ${operation.date}.`,
          fieldId: operation.fieldId,
          fieldName: field?.name || operation.fieldId,
          operationId: operation.id,
          date: operation.date,
          actionLabel: "К календарю",
          actionHref: "/calendar",
        });
      });

  if (!historical)
    fields
      .filter((field) => field.planting)
      .forEach((field) => {
        const hasFuturePlan = planned.some(
          (o) => o.fieldId === field.id && o.date >= todayIso,
        );
        const hasOpenPlan = planned.some((o) => o.fieldId === field.id);
        if (!hasFuturePlan)
          recommendations.push({
            id: `no-plan-${field.id}`,
            severity: hasOpenPlan ? "medium" : "low",
            kind: "no_plan",
            title: `${field.name}: нет ближайшего плана`,
            description: hasOpenPlan
              ? "У поля есть только просроченные плановые работы. Нужен перенос сезона."
              : "Для поля не запланированы ближайшие операции. Добавьте следующую задачу в календарь.",
            fieldId: field.id,
            fieldName: field.name,
            operationId: null,
            date: null,
            actionLabel: "Открыть поле",
            actionHref: `/fields/${field.id}`,
          });
      });
  const severityRank: Record<RecommendationSeverity, number> = {
    high: 0,
    medium: 1,
    low: 2,
    info: 3,
  };
  recommendations.sort(
    (a, b) => severityRank[a.severity] - severityRank[b.severity],
  );

  return {
    generatedAt: todayIso,
    summary: {
      high: recommendations.filter((item) => item.severity === "high").length,
      medium: recommendations.filter((item) => item.severity === "medium")
        .length,
      low: recommendations.filter((item) => item.severity === "low").length,
      info: recommendations.filter((item) => item.severity === "info").length,
      total: recommendations.length,
    },
    items: recommendations.slice(0, 8),
  };
}

const entities: Entity[] = [
  "fields",
  "seasons",
  "crops",
  "plantings",
  "equipment",
  "operations",
  "harvests",
];
export async function demoRequest<T>(
  path: string,
  options?: RequestInit,
): Promise<T> {
  const method = (options?.method ?? "GET").toUpperCase();
  const url = new URL(path, "https://demo.agroscope.local");
  const [resource, id, action, ...extra] = url.pathname
    .split("/")
    .filter(Boolean);
  const seasonId = url.searchParams.get("seasonId") ?? undefined;
  const d = requireDemoSnapshot();
  if (method === "GET" && !id) {
    if (resource === "dashboard") return clone(getDashboard(d, seasonId)) as T;
    if (resource === "reports")
      return clone(
        getReports(d, {
          scope: (url.searchParams.get("scope") ?? "farm") as ReportScope,
          seasonId,
          fieldId: url.searchParams.get("fieldId") ?? undefined,
          dateFrom: url.searchParams.get("dateFrom") ?? undefined,
          dateTo: url.searchParams.get("dateTo") ?? undefined,
        }),
      ) as T;
    if (resource === "recommendations")
      return clone(getRecommendations(d, seasonId)) as T;
    if (resource === "operation-types")
      return operationTypes.map((code) => ({
        code,
        name: TYPE_LABELS[code],
      })) as T;
  }
  const entity = entities.find((e) => e === resource);
  if (
    !entity ||
    extra.length ||
    (action && !(entity === "operations" && method === "PATCH"))
  )
    domainError("Маршрут demo API не найден", 404, "NOT_FOUND");
  const e = entity!;
  if (method === "GET") {
    if (e === "fields" && id === "catalog") return clone(d.fields) as T;
    if (e === "fields" && id) {
      const c = seasonContext(d, seasonId);
      return clone({
        ...findById(c.fields, id),
        operations: c.operations.filter((o) => o.fieldId === id),
        harvests: c.harvests.filter((h) => h.fieldId === id),
      }) as T;
    }
    if (id) {
      if (e === "operations")
        return clone(projectOperation(d, findById(d.operations, id))) as T;
      if (e === "harvests")
        return clone(projectHarvest(d, findById(d.harvests, id))) as T;
      return clone(findById<{ id: string }>(d[e], id)) as T;
    }
    if (
      e === "fields" ||
      e === "plantings" ||
      e === "operations" ||
      e === "harvests"
    ) {
      const c = seasonContext(d, seasonId);
      const rows = e === "fields" && !c.season ? [] : c[e];
      const filterKeys =
        e === "operations"
          ? ["fieldId", "plantingId", "type", "status", "calendarStatus"]
          : e === "harvests"
            ? ["fieldId", "plantingId"]
            : e === "plantings"
              ? ["fieldId"]
              : [];
      const filters = filterKeys.flatMap((key) => {
        const value = url.searchParams.get(key);
        if (value === null) return [];
        if (!value.trim())
          domainError("Некорректный фильтр", 400, "INVALID_REQUEST");
        return [[key, value]];
      });
      const filtered = rows.filter((row) =>
        filters.every(
          ([key, value]) =>
            key in row &&
            (row as unknown as Record<string, unknown>)[key] === value,
        ),
      );
      return clone(filtered) as T;
    }
    return clone(d[e]) as T;
  }
  if (
    (method === "POST" && id) ||
    (method !== "POST" && !id) ||
    !["POST", "PUT", "DELETE", "PATCH"].includes(method) ||
    (method === "PATCH" && e !== "operations")
  )
    domainError("Маршрут demo API не найден", 404, "NOT_FOUND");
  let body: unknown = {};
  if (options?.body) {
    try {
      body = JSON.parse(String(options.body));
    } catch {
      domainError("Некорректный JSON", 400, "INVALID_REQUEST");
    }
  }
  return mutateDemoSnapshot((data) =>
    mutateEntity(data, e, method, id, body, action),
  ) as T;
}

// Seasonal selections are shared by DOCX. A single document by ID intentionally
// has an independent lookup, so an older operation remains available without a season filter.
export const demoData = {
  getFields,
  getOperations,
  getFieldDetail,
  getSeasonData: (seasonId?: string) =>
    seasonContext(requireDemoSnapshot(), seasonId),
  getOperation: (id: string, seasonId?: string): Operation => {
    const d = requireDemoSnapshot(),
      op = projectOperation(d, findById(d.operations, id));
    if (
      seasonId !== undefined &&
      op.seasonId !== resolveSeason(d, seasonId)?.id
    )
      domainError("Операция не найдена в выбранном сезоне", 404, "NOT_FOUND");
    return op;
  },
  getSeasons: () => requireDemoSnapshot().seasons,
  getCrops: () => requireDemoSnapshot().crops,
  getEquipment: () => requireDemoSnapshot().equipment,
  getHarvests: (seasonId?: string) =>
    seasonContext(requireDemoSnapshot(), seasonId).harvests,
  enrichOperation: (operation: Operation) => operation,
};
