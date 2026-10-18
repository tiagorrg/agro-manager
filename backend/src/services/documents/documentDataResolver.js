const {
  loadSeasonContext
} = require('../../repositories/seasonConsumersRepository');
const operations = require('../../repositories/operationsRepository');
const {
  operation: presentOperation
} = require('../../presenters/operationsPresenter');
const {
  resolveReadSeason
} = require('../core/seasonResolver');
const v = require('../core/validation');
const enterprise = require('../../data/enterprise');
const {
  createHttpError
} = require('../../utils/httpError');
const {
  GENERATION_MODES,
  TEMPLATE_TYPES
} = require('./templateDictionary');
const OPERATION_TYPE_LABELS = {
  Посев: 'Посев',
  Обработка: 'Обработка',
  Уборка: 'Уборка',
  ВнесениеУдобрений: 'Внесение удобрений'
};
function formatDateTime(date) {
  return date.toISOString();
}
function formatDate(date) {
  return date.toISOString().slice(0, 10);
}
function normalizeString(value) {
  return value == null ? '' : String(value);
}
function normalizeNumber(value) {
  return value == null || Number.isNaN(value) ? '' : String(value);
}
function buildFieldHeader(field) {
  if (!field) {
    return {
      field_name: '',
      field_area: '',
      field_cadastral_number: ''
    };
  }
  return {
    field_name: normalizeString(field.name),
    field_area: normalizeNumber(field.area),
    field_cadastral_number: normalizeString(field.cadastralNumber)
  };
}
function buildEnterprisePayload() {
  return {
    enterprise_name: normalizeString(enterprise.name),
    enterprise_short_name: normalizeString(enterprise.shortName),
    enterprise_inn: normalizeString(enterprise.inn),
    enterprise_kpp: normalizeString(enterprise.kpp),
    enterprise_ogrn: normalizeString(enterprise.ogrn),
    enterprise_address: normalizeString(enterprise.address),
    enterprise_phone: normalizeString(enterprise.phone),
    manager_position: normalizeString(enterprise.manager && enterprise.manager.position),
    manager_name: normalizeString(enterprise.manager && enterprise.manager.name),
    agronomist_position: normalizeString(enterprise.agronomist && enterprise.agronomist.position),
    agronomist_name: normalizeString(enterprise.agronomist && enterprise.agronomist.name)
  };
}
function equipmentTokens(operation, prefix = '') {
  const list = operation.equipmentList;
  return Object.fromEntries([['name', 'name'], ['type', 'type'], ['model', 'model'], ['reg_number', 'regNumber']].map(([token, key]) => [`${prefix}equipment_${token}`, list.map(item => normalizeString(item[key])).join('; ')]));
}
function buildSingleDocumentPayload({
  templateName,
  operation
}) {
  const now = new Date();
  const field = operation.field;
  return {
    document_date: formatDate(now),
    generated_at: formatDateTime(now),
    template_name: normalizeString(templateName),
    period_start: normalizeString(operation.date),
    period_end: normalizeString(operation.date),
    operations_count: '1',
    operation_id: normalizeString(operation.id),
    operation_date: normalizeString(operation.date),
    operation_type: normalizeString(OPERATION_TYPE_LABELS[operation.type] || operation.type),
    operation_status: normalizeString(operation.status),
    operation_calendar_status: normalizeString(operation.calendarStatus),
    time_start: normalizeString(operation.timeStart),
    time_end: normalizeString(operation.timeEnd),
    field_id: normalizeString(operation.fieldId),
    crop_name: normalizeString(operation.crop && operation.crop.name),
    crop_code: normalizeString(operation.crop && operation.crop.code),
    ...equipmentTokens(operation),
    ...buildEnterprisePayload(),
    ...buildFieldHeader(field)
  };
}
function buildRegistryDocumentPayload({
  templateName,
  periodStart,
  periodEnd,
  field,
  items
}) {
  const now = new Date();
  const headerField = field ? buildFieldHeader(field) : {
    field_name: 'Все поля',
    field_area: '',
    field_cadastral_number: ''
  };
  return {
    document_date: formatDate(now),
    generated_at: formatDateTime(now),
    template_name: normalizeString(templateName),
    period_start: normalizeString(periodStart),
    period_end: normalizeString(periodEnd),
    operations_count: String(items.length),
    ...buildEnterprisePayload(),
    ...headerField,
    items: items.map((operation, index) => ({
      item_index: String(index + 1),
      item_operation_id: normalizeString(operation.id),
      item_operation_date: normalizeString(operation.date),
      item_operation_type: normalizeString(OPERATION_TYPE_LABELS[operation.type] || operation.type),
      item_operation_status: normalizeString(operation.status),
      item_operation_calendar_status: normalizeString(operation.calendarStatus),
      item_time_start: normalizeString(operation.timeStart),
      item_time_end: normalizeString(operation.timeEnd),
      item_field_id: normalizeString(operation.fieldId),
      item_field_name: normalizeString(operation.field && operation.field.name),
      item_field_area: normalizeNumber(operation.field && operation.field.area),
      item_field_cadastral_number: normalizeString(operation.field && operation.field.cadastralNumber),
      item_crop_name: normalizeString(operation.crop && operation.crop.name),
      item_crop_code: normalizeString(operation.crop && operation.crop.code),
      ...equipmentTokens(operation, 'item_')
    }))
  };
}
function getFieldOrThrow(fields, fieldId) {
  const field = fields.find(entry => entry.id === fieldId);
  if (!field) throw createHttpError(404, 'FIELD_NOT_FOUND', 'Поле для документа не найдено', {
    fieldId
  });
  return field;
}
function registryPeriod({
  mode,
  date,
  dateFrom,
  dateTo
}) {
  if (mode === GENERATION_MODES.BY_DAY) {
    if (!date) throw createHttpError(400, 'DATE_REQUIRED', 'Для режима by_day необходимо передать date');
    if (!v.date(date)) throw v.invalid('Некорректная дата');
    return {
      periodStart: date,
      periodEnd: date
    };
  }
  if (mode === GENERATION_MODES.BY_PERIOD) {
    if (!dateFrom || !dateTo) throw createHttpError(400, 'DATE_RANGE_REQUIRED', 'Для режима by_period необходимо передать dateFrom и dateTo');
    if (!v.date(dateFrom) || !v.date(dateTo)) throw v.invalid('Некорректный период');
    if (dateFrom > dateTo) throw createHttpError(400, 'INVALID_DATE_RANGE', 'Дата начала периода не может быть позже даты окончания');
    return {
      periodStart: dateFrom,
      periodEnd: dateTo
    };
  }
  throw createHttpError(400, 'INVALID_GENERATION_MODE', 'Для registry_document поддерживаются режимы by_day и by_period', {
    mode,
    allowed: [GENERATION_MODES.BY_DAY, GENERATION_MODES.BY_PERIOD]
  });
}
async function resolveDocumentData({
  db,
  template,
  mode,
  operationId,
  date,
  dateFrom,
  dateTo,
  fieldId,
  seasonId
}) {
  for (const [key, value] of Object.entries({
    operationId,
    fieldId,
    seasonId
  })) v.filterText(value, key);
  return db.withTransaction(async client => {
    if (template.type === TEMPLATE_TYPES.SINGLE) {
      if (mode !== GENERATION_MODES.BY_OPERATION) throw createHttpError(400, 'INVALID_GENERATION_MODE', 'Для single_document поддерживается только режим by_operation', {
        mode,
        allowed: [GENERATION_MODES.BY_OPERATION]
      });
      if (!operationId) throw createHttpError(400, 'OPERATION_ID_REQUIRED', 'Для single_document необходимо передать operationId');
      // An explicit operation ID remains addressable in history without a default-season restriction.
      const selected = seasonId === undefined ? null : await resolveReadSeason(client, seasonId);
      const row = await operations.get(client, operationId);
      if (!row || selected && selected.id !== row.season_id) throw createHttpError(404, 'OPERATION_NOT_FOUND', 'Операция для документа не найдена', {
        operationId
      });
      return buildSingleDocumentPayload({
        templateName: template.name,
        operation: presentOperation(row)
      });
    }
    if (template.type === TEMPLATE_TYPES.REGISTRY) {
      const period = registryPeriod({
        mode,
        date,
        dateFrom,
        dateTo
      });
      const context = await loadSeasonContext(client, seasonId);
      const field = fieldId ? getFieldOrThrow(context.fields, fieldId) : null;
      const items = context.operations.filter(operation => operation.calendarStatus === 'Выполнено' && operation.date >= period.periodStart && operation.date <= period.periodEnd && (!fieldId || operation.fieldId === fieldId));
      if (!items.length) throw createHttpError(404, 'DOCUMENT_DATA_NOT_FOUND', 'По выбранным параметрам не найдено выполненных операций', {
        mode,
        date,
        dateFrom,
        dateTo,
        fieldId: fieldId || null
      });
      return buildRegistryDocumentPayload({
        templateName: template.name,
        ...period,
        field,
        items
      });
    }
    throw createHttpError(400, 'INVALID_TEMPLATE_TYPE', 'Неподдерживаемый тип шаблона документа', {
      templateType: template.type
    });
  }, {
    isolation: 'REPEATABLE READ READ ONLY'
  });
}
module.exports = {
  resolveDocumentData
};
