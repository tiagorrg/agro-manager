const {
  loadSeasonContext
} = require('../repositories/seasonConsumersRepository');
const TYPE_LABELS = {
  'Посев': 'посев',
  'Обработка': 'обработка',
  'Уборка': 'уборка',
  'ВнесениеУдобрений': 'внесение удобрений'
};
function moscowTodayIso(now = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Moscow',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).formatToParts(now);
  const values = Object.fromEntries(parts.map(part => [part.type, part.value]));
  return `${values.year}-${values.month}-${values.day}`;
}
function day(iso) {
  return new Date(`${iso}T00:00:00Z`);
}
function daysBetween(from, to) {
  const msInDay = 24 * 60 * 60 * 1000;
  return Math.round((to.getTime() - from.getTime()) / msInDay);
}
function byDateAsc(a, b) {
  return new Date(a.date) - new Date(b.date);
}
function operationRecommendation(op, kind, severity, description) {
  return {
    id: `${kind}-${op.id}`,
    kind,
    severity,
    title: `${TYPE_LABELS[op.type] || op.type} — ${op.field.name}`,
    description,
    fieldId: op.fieldId,
    fieldName: op.field.name,
    operationId: op.id,
    date: op.date,
    actionLabel: kind === 'upcoming' ? 'К календарю' : 'Открыть поле',
    actionHref: kind === 'upcoming' ? '/calendar' : `/fields/${op.fieldId}`
  };
}
function createRecommendationsService({
  db,
  now = () => new Date()
}) {
  return {
    list: (filter = {}) => db.withTransaction(async client => {
      const {
        season,
        fields: allFields,
        operations
      } = await loadSeasonContext(client, filter.seasonId);
      const fields = allFields.filter(field => field.planting);
      const generatedAt = moscowTodayIso(now());
      const today = day(generatedAt);
      const historical = !season || season.dateEnd < generatedAt;
      const recommendations = [];
      const planned = operations.filter(op => op.calendarStatus === 'Запланировано');
      const overdue = planned.filter(op => day(op.date) < today).sort(byDateAsc);
      const inProgress = operations.filter(op => op.calendarStatus === 'В процессе').sort(byDateAsc);
      const upcoming = planned.filter(op => day(op.date) >= today).sort(byDateAsc);
      overdue.slice(0, 4).forEach(op => {
        const opDate = day(op.date);
        const lateBy = Math.abs(daysBetween(today, opDate));
        recommendations.push(operationRecommendation(op, 'overdue', lateBy > 30 ? 'high' : 'medium', `Плановая операция просрочена на ${lateBy} дн. Перенесите дату или закройте задачу фактом.`));
      });
      inProgress.slice(0, 3).forEach(op => {
        const opDate = day(op.date);
        const age = Math.max(0, daysBetween(today, opDate) * -1);
        recommendations.push(operationRecommendation(op, 'stale', age > 7 ? 'high' : 'medium', `Операция находится в работе ${age} дн. Проверьте фактическое выполнение и обновите статус.`));
      });
      if (!historical) fields.forEach(field => {
        const hasFuturePlan = planned.some(op => op.fieldId === field.id && day(op.date) >= today);
        const hasOpenPlan = planned.some(op => op.fieldId === field.id);
        if (!hasFuturePlan) {
          recommendations.push({
            id: `no-plan-${field.id}`,
            severity: hasOpenPlan ? 'medium' : 'low',
            kind: 'no_plan',
            title: `${field.name}: нет ближайшего плана`,
            description: hasOpenPlan ? 'У поля есть только просроченные плановые работы. Нужен перенос сезона.' : 'Для поля не запланированы ближайшие операции. Добавьте следующую задачу в календарь.',
            fieldId: field.id,
            fieldName: field.name,
            operationId: null,
            date: null,
            actionLabel: 'Открыть поле',
            actionHref: `/fields/${field.id}`
          });
        }
      });
      if (!historical) upcoming.slice(0, 3).forEach(op => {
        recommendations.push(operationRecommendation(op, 'upcoming', 'info', `Ближайшая плановая работа назначена на ${op.date}.`));
      });
      const severityRank = {
        high: 0,
        medium: 1,
        low: 2,
        info: 3
      };
      recommendations.sort((a, b) => severityRank[a.severity] - severityRank[b.severity]);
      return {
        generatedAt,
        summary: {
          high: recommendations.filter(item => item.severity === 'high').length,
          medium: recommendations.filter(item => item.severity === 'medium').length,
          low: recommendations.filter(item => item.severity === 'low').length,
          info: recommendations.filter(item => item.severity === 'info').length,
          total: recommendations.length
        },
        items: recommendations.slice(0, 8)
      };
    }, {
      isolation: 'REPEATABLE READ READ ONLY'
    })
  };
}
module.exports = {
  createRecommendationsService,
  moscowTodayIso
};
