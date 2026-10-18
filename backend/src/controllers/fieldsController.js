const { createFieldsService } = require('../services/core/fieldsService');
const service = req => createFieldsService({ db: req.app.locals.db });
exports.getAll = async (req, res) =>
  res.json(await service(req).list(req.query));
exports.getById = async (req, res) =>
  res.json(await service(req).get(req.params.id, req.query));
exports.create = async (req, res) =>
  res.status(201).json(await service(req).create(req.body));
exports.update = async (req, res) =>
  res.json(await service(req).update(req.params.id, req.body));
exports.remove = async (req, res) =>
  res.json(await service(req).remove(req.params.id));
exports.catalog = async (req, res) => res.json(await service(req).catalog());
