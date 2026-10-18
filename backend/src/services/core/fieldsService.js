const repository = require('../../repositories/fieldsRepository');
const {
  storedField,
  physicalField,
  field,
} = require('../../presenters/fieldsPresenter');
const { operation } = require('../../presenters/operationsPresenter');
const { harvest } = require('../../presenters/harvestsPresenter');
const { createCrudService } = require('./crudService');
const { resolveReadSeason } = require('./seasonResolver');
const v = require('./validation');
function createFieldsService({ db }) {
  const service = createCrudService({
    db,
    repository,
    present: physicalField,
    stored: storedField,
    storedSchema: { area: v.storedArea },
    schema: {
      name: v.text,
      area: v.number,
      cadastralNumber: v.nullableText,
      coordinates: v.polygon,
    },
    required: ['name', 'area'],
    presentWrite: async (client, value) => {
      const season = await resolveReadSeason(client);
      const row = await repository.getForSeason(
        client,
        value.id,
        season?.id ?? null,
      );
      return field(row, season?.id ?? null);
    },
  });
  const snapshot = fn =>
    db.withTransaction(fn, { isolation: 'REPEATABLE READ READ ONLY' });
  service.catalog = async () => (await repository.list(db)).map(physicalField);
  service.list = (filter = {}) =>
    snapshot(async client => {
      const season = await resolveReadSeason(client, filter.seasonId);
      return season
        ? (await repository.listForSeason(client, season.id)).map(row =>
            field(row, season.id),
          )
        : [];
    });
  service.get = (id, filter = {}) =>
    snapshot(async client => {
      v.filterText(id, 'id');
      const season = await resolveReadSeason(client, filter.seasonId);
      const row = await repository.getForSeason(client, id, season?.id ?? null);
      if (!row) throw v.notFound();
      const result = field(row, season?.id ?? null);
      const operations = row.planting_id
        ? await repository.operationsForPlanting(client, row.planting_id)
        : [];
      const harvests = row.planting_id
        ? await repository.harvestsForPlanting(client, row.planting_id)
        : [];
      return {
        ...result,
        operations: operations.map(row => operation(row, result)),
        harvests: harvests.map(row => harvest(row, result)),
      };
    });
  return service;
}
module.exports = { createFieldsService };
