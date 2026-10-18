const Ajv = require('ajv');
const schema = require('./v1.schema.json');
const { asIsoDate } = require('../../presenters/numericDate');

const MAX_RECORDS = 100000;
const ajv = new Ajv({ strict: true, ownProperties: true });
// XML 1.0 characters, including supplementary Unicode but excluding lone surrogates.
ajv.addFormat('xml-text', /^[\u0009\u000a\u000d\u0020-\ud7ff\ue000-\ufffd\u{10000}-\u{10ffff}]*$/u);
ajv.addFormat('iso-date', value => {
  try { asIsoDate(value); return true; } catch { return false; }
});
const checkShape = ajv.compile(schema);

function issue(collection, index, record, code, message) {
  const id = collection === 'operationTypes' ? record?.code : record?.id;
  return { collection, index, ...(typeof id === 'string' && { id }), code, message };
}
function datasetError(issues) {
  return Object.assign(new Error('Некорректный набор XML-данных'), {
    status: 422, code: 'INVALID_XML_DATASET', details: issues,
  });
}
// Parsing conversions live with validation. Never convert NUMERIC to Number.
function decodeXmlValue(key, value) {
  if (key === 'coordinates') {
    try { return JSON.parse(value) ?? undefined; } catch { return undefined; }
  }
  if (key === 'vegetationPeriod')
    return /^(?:0|-?[1-9][0-9]*)$(?![\s\S])/.test(value) ? Number(value) : undefined;
  return value;
}
const units = value => BigInt(value.replace('.', ''));

/** Pure file-local checks. Missing FK targets require file + DB validation in X02. */
function validateExchangeDataset(dataset) {
  if (!checkShape(dataset)) {
    const error = checkShape.errors[0];
    const [, collection, position] = error.instancePath.split('/');
    const index = /^\d+$/.test(position ?? '') ? Number(position) : -1;
    return [issue(collection || '$dataset', index, dataset?.[collection]?.[index],
      'INVALID_SHAPE', `${error.instancePath || '/'}: ${error.message}`)];
  }
  const issues = [];
  const add = (collection, index, code, message) => {
    // Bound diagnostics even for a hostile, otherwise well-shaped large file.
    if (issues.length < 100) issues.push(issue(collection, index, dataset[collection][index], code, message));
  };
  if (Object.values(dataset).reduce((count, rows) => count + rows.length, 0) > MAX_RECORDS)
    return [issue('$dataset', -1, null, 'RECORD_LIMIT', 'Не более 100000 записей')];

  function unique(collection, key, code = 'DUPLICATE_KEY') {
    const seen = new Set();
    dataset[collection].forEach((row, index) => {
      const value = key(row);
      if (value === null) return;
      if (seen.has(value)) add(collection, index, code, 'Повторяющийся ключ записи');
      seen.add(value);
    });
  }
  for (const collection of Object.keys(schema.properties))
    if (collection !== 'operationEquipment')
      unique(collection, row => collection === 'operationTypes' ? row.code : row.id, 'DUPLICATE_ID');
  // Natural-key collisions belong to X02's transactional 409 conflict handling.
  unique('operationEquipment', row => JSON.stringify([row.operationId, row.equipmentId]));

  const byId = collection => new Map(dataset[collection].map(row => [row.id, row]));
  const fields = byId('fields');
  const seasons = byId('seasons');
  const plantings = byId('plantings');
  dataset.fields.forEach((row, index) => {
    if (units(row.area) <= 0n) add('fields', index, 'AREA', 'Площадь должна быть положительной');
    if (row.coordinates?.coordinates.some(ring => ring[0][0] !== ring.at(-1)[0] || ring[0][1] !== ring.at(-1)[1]))
      add('fields', index, 'GEOMETRY', 'Контур Polygon должен быть замкнут');
  });
  dataset.seasons.forEach((row, index) => {
    if (row.dateStart > row.dateEnd) add('seasons', index, 'SEASON_DATES', 'Начало сезона позже окончания');
  });
  dataset.plantings.forEach((row, index) => {
    if (units(row.area) <= 0n || (fields.has(row.fieldId) && units(row.area) > units(fields.get(row.fieldId).area)))
      add('plantings', index, 'PLANTING_AREA', 'Площадь посева должна быть положительной и не больше площади поля');
  });
  function withinSeason(collection, row, index, dates) {
    const planting = plantings.get(row.plantingId);
    const season = planting && seasons.get(planting.seasonId);
    if (season && dates.some(date => date !== null && (date < season.dateStart || date > season.dateEnd)))
      add(collection, index, 'OUTSIDE_SEASON', 'Дата выходит за границы сезона посева');
  }
  dataset.operations.forEach((row, index) => {
    if (row.calendarStatus === 'Выполнено' && row.actualDate === null)
      add('operations', index, 'ACTUAL_DATE_REQUIRED', 'Завершённой работе нужна фактическая дата');
    for (const prefix of ['planned', 'actual']) {
      const start = row[`${prefix}TimeStart`], end = row[`${prefix}TimeEnd`];
      if ((start === null) !== (end === null) || (start !== null && end < start))
        add('operations', index, 'TIME_RANGE', 'Время задаётся парой, окончание не раньше начала');
    }
    withinSeason('operations', row, index, [row.plannedDate, row.actualDate]);
  });
  const harvested = new Map();
  dataset.harvests.forEach((row, index) => {
    const area = units(row.harvestedArea);
    const sum = (harvested.get(row.plantingId) ?? 0n) + area;
    harvested.set(row.plantingId, sum);
    const planting = plantings.get(row.plantingId);
    if (area <= 0n || (planting && sum > units(planting.area)))
      add('harvests', index, 'HARVEST_AREA', 'Площадь сбора должна быть положительной; сумма не больше площади посева');
    withinSeason('harvests', row, index, [row.date]);
  });
  return issues;
}

module.exports = { validateExchangeDataset, decodeXmlValue, datasetError, issue, MAX_RECORDS };
