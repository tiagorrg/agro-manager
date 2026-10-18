const repository = require('../../repositories/equipmentRepository');
const {
  equipment: present,
} = require('../../presenters/referenceDataPresenter');
const { createCrudService } = require('./crudService');
const v = require('./validation');
function createEquipmentService({ db }) {
  const service = createCrudService({
    db,
    repository,
    present,
    schema: {
      name: v.text,
      type: v.text,
      model: v.text,
      regNumber: v.nullableText,
    },
    required: ['name', 'type', 'model'],
  });
  return service;
}
module.exports = { createEquipmentService };
