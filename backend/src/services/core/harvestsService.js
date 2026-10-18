const repository = require('../../repositories/harvestsRepository');
const {
  harvest,
  storedHarvest,
} = require('../../presenters/harvestsPresenter');
const { createCrudService } = require('./crudService');
const { resolveReadSeason } = require('./seasonResolver');
const v = require('./validation');
function createHarvestsService({ db }) {
  const service = createCrudService({
    db,
    repository,
    present: harvest,
    stored: storedHarvest,
    schema: {
      plantingId: v.text,
      date: v.date,
      grossHarvest: v.number,
      harvestedArea: v.number,
      grainQuality: v.nullableText,
    },
    storedSchema: { grossHarvest: v.storedArea, harvestedArea: v.storedArea },
    required: ['plantingId', 'date', 'grossHarvest', 'harvestedArea'],
    beforeUpdate: (stored, patch) => {
      if ('plantingId' in patch && patch.plantingId !== stored.plantingId)
        throw v.domainError('Посев зарегистрированного урожая неизменяем');
    },
  });
  service.list = (filter = {}) =>
    db.withTransaction(
      async client => {
        for (const key of ['fieldId', 'plantingId'])
          v.filterText(filter[key], key);
        const season = await resolveReadSeason(client, filter.seasonId);
        return season
          ? (
              await repository.list(client, { ...filter, seasonId: season.id })
            ).map(row => harvest(row))
          : [];
      },
      { isolation: 'REPEATABLE READ READ ONLY' },
    );
  return service;
}
module.exports = { createHarvestsService };
