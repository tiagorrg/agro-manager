const {
  createOperationsService,
} = require('../services/core/operationsService');
const service = req => createOperationsService({ db: req.app.locals.db });
exports.getAll = async (req, res) =>
  res.json(await service(req).list(req.query));
exports.getById = async (req, res) =>
  res.json(await service(req).get(req.params.id));
exports.create = async (req, res) =>
  res.status(201).json(await service(req).create(req.body));
exports.update = async (req, res) =>
  res.json(await service(req).update(req.params.id, req.body));
exports.remove = async (req, res) =>
  res.json(await service(req).remove(req.params.id));
exports.reschedule = async (req, res) =>
  res.json(await service(req).reschedule(req.params.id, req.body));
exports.patchStatus = async (req, res) =>
  res.json(await service(req).patchStatus(req.params.id, req.body));
