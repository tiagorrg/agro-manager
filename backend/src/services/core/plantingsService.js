const repository = require('../../repositories/plantingsRepository');
const {
  planting: present,
  storedPlanting: stored,
} = require('../../presenters/referenceDataPresenter');
const { createCrudService } = require('./crudService');
const v = require('./validation');
const { resolveReadSeason } = require('./seasonResolver');
function createPlantingsService({ db }) {
  const service = createCrudService({
    db,
    repository,
    present,
    stored,
    storedSchema: { area: v.storedArea, plannedYield: v.storedPlan },
    schema: {
      fieldId: v.text,
      seasonId: v.text,
      cropId: v.text,
      area: v.number,
      plannedYield: v.plan,
    },
    required: ['fieldId', 'seasonId', 'cropId', 'area'],
    beforeUpdate: (stored, patch) => {
      for (const key of ['fieldId', 'seasonId'])
        if (key in patch && patch[key] !== stored[key])
          throw v.domainError('Поле и сезон посева неизменяемы');
    },
  });

  service.list = (filter = {}) =>
    db.withTransaction(
      async client => {
        v.filterText(filter.fieldId, 'fieldId');
        const season = await resolveReadSeason(client, filter.seasonId);
        return season
          ? (
              await repository.list(client, {
                seasonId: season.id,
                fieldId: filter.fieldId,
              })
            ).map(present)
          : [];
      },
      { isolation: 'REPEATABLE READ READ ONLY' },
    );
  return service;
}
module.exports = { createPlantingsService };
