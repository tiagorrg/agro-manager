const {
  loadSeasonContext
} = require('../repositories/seasonConsumersRepository');
const v = require('./core/validation');
const {
  moscowTodayIso
} = require('./recommendationsService');
const TYPE_LABELS = {
  'Посев': 'Посев',
  'Обработка': 'Обработка',
  'Уборка': 'Уборка',
  'ВнесениеУдобрений': 'Внесение удобрений'
};
function isInPeriod(item, dateFrom, dateTo) {
  if (dateFrom && item.date < dateFrom) return false;
  if (dateTo && item.date > dateTo) return false;
  return true;
}
function countBy(items, keyGetter) {
  return items.reduce((acc, item) => {
    const key = keyGetter(item);
    if (!key) return acc;
    acc[key] = (acc[key] || 0) + 1;
    return acc;
  }, {});
}
function sumHarvestByYear(items, season) {
  const result = {};
  for (const harvest of items) {
    const year = season.dateEnd.slice(0, 4);
    result[year] = (result[year] || 0) + harvest.grossHarvest;
  }
  return Object.fromEntries(Object.entries(result).map(([year, gross]) => [year, Number(gross.toFixed(1))]));
}
function buildFieldStats(reportFields, reportOperations) {
  return reportFields.map(field => {
    const fieldOps = reportOperations.filter(operation => operation.fieldId === field.id);
    const completed = fieldOps.filter(operation => operation.calendarStatus === 'Выполнено').length;
    return {
      id: field.id,
      name: field.name,
      area: field.area,
      crop: field.currentCrop?.name ?? null,
      total: fieldOps.length,
      completed
    };
  });
}
function getTopEntry(record) {
  return Object.entries(record).sort(([, a], [, b]) => b - a)[0] || null;
}
function buildInsights({
  scope,
  selectedField,
  reportOperations,
  reportHarvests,
  byType,
  byStatus
}) {
  const insights = [];
  const total = reportOperations.length;
  const completed = byStatus['Выполнено'] || 0;
  const planned = byStatus['Запланировано'] || 0;
  const inProgress = byStatus['В процессе'] || 0;
  const completedPct = total > 0 ? Math.round(completed / total * 100) : 0;
  const today = moscowTodayIso();
  const overdue = reportOperations.filter(operation => operation.calendarStatus === 'Запланировано' && operation.plannedDate < today).length;
  const topType = getTopEntry(byType);
  if (total === 0) {
    insights.push('За выбранный период операции не найдены.');
  } else {
    insights.push(`За выбранный период выполнено ${completedPct}% операций (${completed} из ${total}).`);
  }
  if (topType) {
    insights.push(`Наибольшая нагрузка пришлась на операции типа "${TYPE_LABELS[topType[0]] || topType[0]}" — ${topType[1]} шт.`);
  }
  if (overdue > 0) {
    insights.push(`Есть ${overdue} просроченных плановых операций, их нужно перенести или закрыть.`);
  } else if (planned > 0) {
    insights.push(`Плановых операций без просрочки: ${planned}.`);
  }
  if (inProgress > 0) {
    insights.push(`${inProgress} операций находятся в работе и требуют контроля статуса.`);
  }
  if (scope === 'field' && selectedField) {
    const fieldHarvests = reportHarvests.filter(harvest => harvest.fieldId === selectedField.id);
    if (fieldHarvests.length > 0) {
      const avgYield = fieldHarvests.reduce((sum, harvest) => sum + harvest.grossHarvest, 0) * 10 / fieldHarvests.reduce((sum, harvest) => sum + harvest.harvestedArea, 0);
      insights.push(`Средняя урожайность поля "${selectedField.name}" за период — ${avgYield.toFixed(1)} ц/га.`);
    } else {
      insights.push(`По полю "${selectedField.name}" за выбранный период нет данных по урожайности.`);
    }
  }
  return insights;
}
function createReportsService({
  db
}) {
  return {
    getReports: (filter = {}) => db.withTransaction(async client => {
      const {
        fields,
        operations,
        harvests,
        season
      } = await loadSeasonContext(client, filter.seasonId);
      const scope = filter.scope === 'field' ? 'field' : 'farm';
      for (const key of ['scope', 'fieldId', 'dateFrom', 'dateTo']) v.filterText(filter[key], key);
      const fieldId = filter.fieldId || '';
      const dateFrom = filter.dateFrom || '';
      const dateTo = filter.dateTo || '';
      if (dateFrom && !v.date(dateFrom)) throw v.invalid('Некорректная дата начала');
      if (dateTo && !v.date(dateTo)) throw v.invalid('Некорректная дата окончания');
      if (dateFrom && dateTo && dateFrom > dateTo) throw v.invalid('Дата начала периода позже окончания');
      const selectedField = scope === 'field' ? fields.find(field => field.id === fieldId) : null;
      if (scope === 'field' && !selectedField) {
        throw v.notFound();
      }
      const reportFields = selectedField ? [selectedField] : fields;
      const fieldIds = new Set(reportFields.map(field => field.id));
      const reportOperations = operations.filter(operation => fieldIds.has(operation.fieldId) && isInPeriod(operation, dateFrom, dateTo));
      const reportHarvests = harvests.filter(harvest => fieldIds.has(harvest.fieldId) && isInPeriod(harvest, dateFrom, dateTo));
      const byType = countBy(reportOperations, operation => operation.type);
      const byStatus = countBy(reportOperations, operation => operation.calendarStatus);
      const byMonth = countBy(reportOperations, operation => operation.date.slice(0, 7));
      const yieldByYear = sumHarvestByYear(reportHarvests, season);
      const byField = buildFieldStats(reportFields, reportOperations);
      const insights = buildInsights({
        scope,
        selectedField,
        reportOperations,
        reportHarvests,
        byType,
        byStatus
      });
      return {
        scope,
        filters: {
          fieldId,
          dateFrom,
          dateTo,
          seasonId: season?.id ?? null
        },
        selectedField: selectedField ? {
          id: selectedField.id,
          name: selectedField.name,
          area: selectedField.area,
          crop: selectedField.currentCrop?.name ?? null
        } : null,
        byType,
        byStatus,
        byMonth,
        yieldByYear,
        byField,
        insights,
        totals: {
          operations: reportOperations.length,
          fields: reportFields.length,
          totalArea: +reportFields.reduce((sum, field) => sum + field.area, 0).toFixed(1)
        }
      };
    }, {
      isolation: 'REPEATABLE READ READ ONLY'
    })
  };
}
module.exports = {
  createReportsService
};
