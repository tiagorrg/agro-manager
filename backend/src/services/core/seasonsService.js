const repository = require('../../repositories/seasonsRepository');
const { season: present } = require('../../presenters/referenceDataPresenter');
const { createCrudService } = require('./crudService');
const v = require('./validation');
function createSeasonsService({ db }) {
  const service = createCrudService({
    db,
    repository,
    present,
    schema: { name: v.text, dateStart: v.date, dateEnd: v.date },
    required: ['name', 'dateStart', 'dateEnd'],
  });
  return service;
}
module.exports = { createSeasonsService };
