const { isDeepStrictEqual } = require('node:util');
const { readDataset } = require('../../repositories/exchangeRepository');
const { validateExchangeDataset, datasetError, issue } = require('./xmlValidation');
const { createFieldsService } = require('../core/fieldsService');
const { createCropsService } = require('../core/cropsService');
const { createSeasonsService } = require('../core/seasonsService');
const { createEquipmentService } = require('../core/equipmentService');
const { createPlantingsService } = require('../core/plantingsService');
const { createOperationsService } = require('../core/operationsService');
const { createHarvestsService } = require('../core/harvestsService');

const order = ['fields', 'crops', 'seasons', 'operationTypes', 'equipment', 'plantings', 'operations', 'harvests', 'operationEquipment'];
const naturalKeys = {
  fields: [['cadastralNumber']], crops: [['name'], ['code']], seasons: [['name']],
  operationTypes: [['name']], equipment: [['regNumber']], plantings: [['fieldId', 'seasonId']],
};
const references = {
  plantings: { fieldId: 'fields', cropId: 'crops', seasonId: 'seasons' },
  operations: { plantingId: 'plantings', type: 'operationTypes' },
  harvests: { plantingId: 'plantings' },
  operationEquipment: { operationId: 'operations', equipmentId: 'equipment' },
};
const identity = (collection, row) => collection === 'operationTypes' ? row.code :
  collection === 'operationEquipment' ? JSON.stringify([row.operationId, row.equipmentId]) : row.id;
const units = value => BigInt(value.replace('.', ''));
function fail(status, collection, index, row, code, message) {
  throw Object.assign(new Error(message), {
    status, code: status === 409 ? 'CONFLICT' : 'INVALID_XML_DATASET',
    details: [issue(collection, index, row, code, message)],
  });
}
const toHarvest = ({ massTonnes, ...row }) => ({ ...row, grossHarvest: massTonnes });
const fromHarvest = ({ grossHarvest, ...row }) => ({ ...row, massTonnes: grossHarvest });
const physicalOperation = ({ equipmentIds, ...row }) => row;

function writers(db) {
  const operations = createOperationsService({ db });
  const harvests = createHarvestsService({ db });
  return {
    fields: createFieldsService({ db }), crops: createCropsService({ db }),
    seasons: createSeasonsService({ db }), equipment: createEquipmentService({ db }),
    plantings: createPlantingsService({ db }),
    operations: {
      createInTransaction: (client, row) => operations.createInTransaction(client, { ...row, equipmentIds: [] }),
      getStoredInTransaction: async (client, id) => physicalOperation(await operations.getStoredInTransaction(client, id)),
    },
    harvests: {
      createInTransaction: (client, row) => harvests.createInTransaction(client, toHarvest(row)),
      getStoredInTransaction: async (client, id) => fromHarvest(await harvests.getStoredInTransaction(client, id)),
    },
    operationTypes: {
      createInTransaction: operations.createTypeInTransaction,
      getStoredInTransaction: operations.getTypeStoredInTransaction,
    },
    operationEquipment: {
      createInTransaction: operations.createAssignmentInTransaction,
      getStoredInTransaction: operations.getAssignmentStoredInTransaction,
    },
  };
}

function checkNaturalKeys(dataset, stored) {
  for (const [collection, keys] of Object.entries(naturalKeys)) {
    for (const columns of keys) {
      const key = row => columns.some(column => row[column] === null) ? null : JSON.stringify(columns.map(column => row[column]));
      const seen = new Map(stored[collection].map(row => [key(row), identity(collection, row)]));
      dataset[collection].forEach((row, index) => {
        const value = key(row);
        if (value === null) return;
        if (seen.has(value) && seen.get(value) !== identity(collection, row))
          fail(409, collection, index, row, 'BUSINESS_KEY_CONFLICT', `Повторяющийся ключ: ${columns.join(', ')}`);
        seen.set(value, identity(collection, row));
      });
    }
  }
}

function checkCombined(dataset, stored, combined) {
  for (const [collection, keys] of Object.entries(references))
    dataset[collection].forEach((row, index) => {
      for (const [key, target] of Object.entries(keys))
        if (!combined[target].has(row[key]))
          fail(422, collection, index, row, 'MISSING_REFERENCE', `Не найдена связанная запись: ${key}`);
    });
  dataset.plantings.forEach((row, index) => {
    if (units(row.area) > units(combined.fields.get(row.fieldId).area))
      fail(422, 'plantings', index, row, 'PLANTING_AREA', 'Площадь посева превышает площадь поля');
  });
  for (const collection of ['operations', 'harvests'])
    dataset[collection].forEach((row, index) => {
      const planting = combined.plantings.get(row.plantingId);
      const season = combined.seasons.get(planting.seasonId);
      const dates = collection === 'operations' ? [row.plannedDate, row.actualDate] : [row.date];
      if (dates.some(date => date !== null && (date < season.dateStart || date > season.dateEnd)))
        fail(422, collection, index, row, 'OUTSIDE_SEASON', 'Дата выходит за границы сезона посева');
    });
  const harvested = new Map();
  const existingIds = new Set(stored.harvests.map(row => row.id));
  for (const row of stored.harvests)
    harvested.set(row.plantingId, (harvested.get(row.plantingId) ?? 0n) + units(row.harvestedArea));
  dataset.harvests.forEach((row, index) => {
    if (existingIds.has(row.id)) return;
    const area = (harvested.get(row.plantingId) ?? 0n) + units(row.harvestedArea);
    if (area > units(combined.plantings.get(row.plantingId).area))
      fail(422, 'harvests', index, row, 'HARVEST_AREA', 'Суммарная площадь сбора превышает площадь посева');
    harvested.set(row.plantingId, area);
  });
}

function importDataset(db, dataset) {
  const services = writers(db);
  // Revalidate, reread dependencies, and recount on EVERY serialization retry.
  return db.withTransaction(async client => {
    const issues = validateExchangeDataset(dataset);
    if (issues.length) throw datasetError(issues);
    const stored = await readDataset(client);
    const combined = Object.fromEntries(order.map(collection => [collection,
      new Map(stored[collection].map(row => [identity(collection, row), row])),
    ]));
    const pending = [];
    const counts = { added: {}, skipped: {} };
    for (const collection of order) {
      counts.added[collection] = 0; counts.skipped[collection] = 0;
      for (const [index, row] of dataset[collection].entries()) {
        const key = identity(collection, row);
        if (combined[collection].has(key)) {
          const existing = await services[collection].getStoredInTransaction(client,
            collection === 'operationEquipment' ? row : key);
          // pg has already canonicalized decimals, DATE/TIME/null. Deep equality
          // ignores JSON object key order while preserving strings and array order.
          if (!isDeepStrictEqual(existing, row))
            fail(409, collection, index, row, 'ID_CONFLICT', 'Идентификатор уже существует с другими значениями');
          counts.skipped[collection]++;
        } else {
          combined[collection].set(key, row);
          pending.push({ collection, index, row });
        }
      }
    }
    checkNaturalKeys(dataset, stored);
    checkCombined(dataset, stored, combined);
    for (const { collection, index, row } of pending) {
      try {
        await services[collection].createInTransaction(client, row);
        counts.added[collection]++;
      } catch (error) {
        // Leave retryable SQLSTATE intact so C01 repeats the entire callback.
        if (['40001', '40P01'].includes(error.code)) throw error;
        if (error.code === '23505') fail(409, collection, index, row, 'BUSINESS_KEY_CONFLICT', 'Запись с таким ключом уже существует');
        if (error.code === '23503') fail(422, collection, index, row, 'MISSING_REFERENCE', 'Связанная запись отсутствует');
        if (error.code === '23514') fail(422, collection, index, row, 'CONSTRAINT', 'Нарушено ограничение данных');
        if (error.status >= 400 && error.status < 500)
          error.details = [issue(collection, index, row, error.code, error.message)];
        throw error;
      }
    }
    return counts;
  }, { isolation: 'SERIALIZABLE', retries: 2 });
}
module.exports = { importDataset };
