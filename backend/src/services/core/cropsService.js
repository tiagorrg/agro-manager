const repository = require('../../repositories/cropsRepository');
const {
  crop: present,
  storedCrop: stored,
} = require('../../presenters/referenceDataPresenter');
const { createCrudService } = require('./crudService');
const v = require('./validation');
function createCropsService({ db }) {
  const service = createCrudService({
    db,
    repository,
    present,
    stored,
    storedSchema: { plannedYield: v.storedPlan },
    schema: {
      name: v.text,
      code: v.text,
      vegetationPeriod: v.integer,
      plannedYield: v.plan,
    },
    required: ['name', 'code', 'vegetationPeriod'],
  });
  return service;
}
module.exports = { createCropsService };
