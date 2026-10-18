const { asIsoDate } = require('../../presenters/numericDate');
function invalid(message, details) {
  return Object.assign(new Error(message), {
    status: 400,
    code: 'INVALID_REQUEST',
    ...(details && { details }),
  });
}
function notFound() {
  return Object.assign(new Error('Запись не найдена'), {
    status: 404,
    code: 'NOT_FOUND',
  });
}
function domainError(message) {
  return Object.assign(new Error(message), {
    status: 422,
    code: 'VALIDATION_ERROR',
  });
}
const text = value => typeof value === 'string' && value.trim().length > 0;
const nullableText = value => value === null || text(value);
const number = value =>
  typeof value === 'number' && Number.isFinite(value) && Math.abs(value) < 1e12;
const plan = value =>
  value === null || (number(value) && Math.abs(value) < 1e8);
const integer = value =>
  Number.isInteger(value) && Math.abs(value) <= 2147483647;
const date = value => {
  try {
    asIsoDate(value);
    return true;
  } catch {
    return false;
  }
};
function polygon(value) {
  if (value === null) return true;
  return (
    typeof value === 'object' &&
    !Array.isArray(value) &&
    value.type === 'Polygon' &&
    Array.isArray(value.coordinates) &&
    value.coordinates.length > 0 &&
    value.coordinates.every(
      ring =>
        Array.isArray(ring) &&
        ring.length >= 4 &&
        ring.every(
          point =>
            Array.isArray(point) &&
            point.length === 2 &&
            point.every(n => typeof n === 'number' && Number.isFinite(n)) &&
            Math.abs(point[0]) <= 180 &&
            Math.abs(point[1]) <= 90,
        ) &&
        ring[0][0] === ring.at(-1)[0] &&
        ring[0][1] === ring.at(-1)[1],
    )
  );
}
function decimal(precision) {
  return value => {
    if (typeof value === 'number')
      return precision === 12 ? plan(value) : number(value);
    if (typeof value !== 'string' || !/^-?\d+(?:\.\d{1,4})?$/.test(value))
      return false;
    return (
      value.replace(/^-/, '').split('.')[0].replace(/^0+/, '').length <=
      precision - 4
    );
  };
}
const storedArea = decimal(16);
const storedPlan = value => value === null || decimal(12)(value);
function validate(
  input,
  schema,
  required = [],
  { partial = false, stored = false, storedSchema = {} } = {},
) {
  if (!input || typeof input !== 'object' || Array.isArray(input))
    throw invalid('Ожидается объект данных');
  const rules = stored ? { ...schema, ...storedSchema, id: text } : schema;
  for (const [key, value] of Object.entries(input))
    if (!Object.hasOwn(rules, key) || !rules[key](value))
      throw invalid('Некорректные данные', { field: key });
  if (!partial)
    for (const key of [...required, ...(stored ? ['id'] : [])])
      if (!(key in input))
        throw invalid('Обязательное поле отсутствует', { field: key });
  return { ...input };
}
function filterText(value, field) {
  if (value !== undefined && !text(value))
    throw invalid('Некорректный фильтр', { field });
  return value;
}
module.exports = {
  invalid,
  notFound,
  domainError,
  text,
  nullableText,
  number,
  plan,
  integer,
  date,
  polygon,
  storedArea,
  storedPlan,
  validate,
  filterText,
};
