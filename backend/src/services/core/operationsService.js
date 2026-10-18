const { randomUUID } = require('node:crypto');
const repository = require('../../repositories/operationsRepository');
const {
  operation,
  storedOperation,
} = require('../../presenters/operationsPresenter');
const { resolveReadSeason } = require('./seasonResolver');
const v = require('./validation');
const types = ['Посев', 'Обработка', 'Уборка', 'ВнесениеУдобрений'];
const statuses = ['Запланировано', 'В процессе', 'Выполнено'];
const time = value =>
  value === null ||
  (typeof value === 'string' &&
    /^(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/.test(value));
const schema = {
  plantingId: v.text,
  type: value => types.includes(value),
  plannedDate: v.date,
  plannedTimeStart: time,
  plannedTimeEnd: time,
  calendarStatus: value => statuses.includes(value),
  actualDate: value => value === null || v.date(value),
  actualTimeStart: time,
  actualTimeEnd: time,
  description: v.nullableText,
  equipmentIds: value =>
    Array.isArray(value) &&
    value.every(v.text) &&
    new Set(value).size === value.length,
};
const required = ['plantingId', 'type', 'plannedDate'];
const legacySchema = {
  fieldId: v.text,
  cropId: v.text,
  type: schema.type,
  date: v.date,
  timeStart: time,
  timeEnd: time,
};
function createOperationsService({ db }) {
  const write = fn =>
    db.withTransaction(fn, { isolation: 'SERIALIZABLE', retries: 2 });
  const snapshot = fn =>
    db.withTransaction(fn, { isolation: 'REPEATABLE READ READ ONLY' });
  async function getRow(client, id) {
    v.filterText(id, 'id');
    const row = await repository.get(client, id);
    if (!row) throw v.notFound();
    return row;
  }
  async function createRow(client, input) {
    const valid = v.validate(input, schema, required, { stored: true });
    return repository.create(client, valid);
  }
  async function legacy(client, valid) {
    const season = await resolveReadSeason(client);
    const rows = season
      ? await repository.findDefaultPlanting(client, valid.fieldId, season.id)
      : [];
    if (
      rows.length !== 1 ||
      (valid.cropId !== undefined && rows[0].crop_id !== valid.cropId)
    )
      throw v.domainError(
        'Поле и культура должны соответствовать посеву сезона по умолчанию',
      );
    return {
      plantingId: rows[0].id,
      type: valid.type,
      plannedDate: valid.date,
      ...(Object.hasOwn(valid, 'timeStart') && {
        plannedTimeStart: valid.timeStart,
      }),
      ...(Object.hasOwn(valid, 'timeEnd') && { plannedTimeEnd: valid.timeEnd }),
    };
  }
  async function update(id, patch) {
    v.filterText(id, 'id');
    const valid = v.validate(patch, schema, required, { partial: true });
    return write(async client => {
      await getRow(client, id);
      return operation(await repository.update(client, id, valid));
    });
  }
  return {
    list: (filter = {}) =>
      snapshot(async client => {
        for (const key of [
          'fieldId',
          'plantingId',
          'type',
          'calendarStatus',
          'status',
        ])
          v.filterText(filter[key], key);
        const season = await resolveReadSeason(client, filter.seasonId);
        return season
          ? (
              await repository.list(client, { ...filter, seasonId: season.id })
            ).map(row => operation(row))
          : [];
      }),
    get: id => snapshot(async client => operation(await getRow(client, id))),
    create: input => {
      // Validate the entire shape before deciding which POST contract is used.
      const isLegacy =
        input &&
        typeof input === 'object' &&
        !Array.isArray(input) &&
        Object.hasOwn(input, 'fieldId');
      const valid = isLegacy
        ? v.validate(input, legacySchema, ['fieldId', 'type', 'date'])
        : v.validate(input, schema, required);
      const id = randomUUID();
      return write(async client =>
        operation(
          await createRow(client, {
            ...(isLegacy ? await legacy(client, valid) : valid),
            id,
          }),
        ),
      );
    },
    update,
    reschedule: (id, input) => {
      const valid = v.validate(
        input,
        { date: v.date, timeStart: time, timeEnd: time },
        ['date'],
      );
      return update(id, {
        plannedDate: valid.date,
        ...(Object.hasOwn(valid, 'timeStart') && {
          plannedTimeStart: valid.timeStart,
        }),
        ...(Object.hasOwn(valid, 'timeEnd') && {
          plannedTimeEnd: valid.timeEnd,
        }),
      });
    },
    patchStatus: (id, input) =>
      update(
        id,
        v.validate(
          input,
          {
            calendarStatus: schema.calendarStatus,
            actualDate: schema.actualDate,
            actualTimeStart: time,
            actualTimeEnd: time,
          },
          ['calendarStatus'],
        ),
      ),
    remove: id => {
      v.filterText(id, 'id');
      return write(async client => {
        if (!(await repository.remove(client, id))) throw v.notFound();
        return { deleted: true };
      });
    },
    createInTransaction: async (client, input) =>
      storedOperation(await createRow(client, input)),
    getStoredInTransaction: async (client, id) =>
      storedOperation(await getRow(client, id)),
    // Caller owns the transaction. Pair insertion never replaces existing pairs.
    createAssignmentInTransaction: (client, input) =>
      repository.createAssignment(client, v.validate(input, {
        operationId: v.text, equipmentId: v.text,
      }, ['operationId', 'equipmentId'])),
    getAssignmentStoredInTransaction: (client, input) =>
      repository.getAssignment(client, v.validate(input, {
        operationId: v.text, equipmentId: v.text,
      }, ['operationId', 'equipmentId'])),
    createTypeInTransaction: (client, input) =>
      repository.createType(client, v.validate(input, {
        code: value => types.includes(value), name: v.text,
      }, ['code', 'name'])),
    getTypeStoredInTransaction: (client, code) => {
      if (!types.includes(code)) throw v.invalid('Неизвестный код типа работы');
      return repository.getType(client, code);
    },
  };
}
module.exports = { createOperationsService };
