const express = require('express');
const { TextDecoder } = require('node:util');
const { parseExchangeXml } = require('../services/xml/xmlFormat');
const { issue } = require('../services/xml/xmlValidation');
const { importDataset } = require('../services/xml/xmlImportService');
const { exportDataset } = require('../services/xml/xmlExportService');

const rawXml = express.raw({ type: () => true, limit: 15 * 1024 * 1024, inflate: false });
function transportError(status, code, message) {
  return Object.assign(new Error(message), { status, code, details: [issue('$dataset', -1, null, code, message)] });
}
exports.readXmlBody = (req, res, next) => {
  // Mounted before global express.json: even malformed JSON gets media-type 415.
  const contentType = req.headers['content-type'];
  if (!contentType || !/^application\/xml(?:\s*;|\s*$)/i.test(contentType))
    return next(transportError(415, 'UNSUPPORTED_MEDIA_TYPE', 'Ожидается Content-Type application/xml'));
  rawXml(req, res, error => {
    if (!error) return next();
    if (error.status === 413) return next(transportError(413, 'XML_LIMIT_EXCEEDED', 'Размер XML превышает 15 MiB'));
    return next(transportError(error.status || 400, 'INVALID_XML', 'Не удалось прочитать XML'));
  });
};
exports.importXml = async (req, res) => {
  let xml;
  try { xml = new TextDecoder('utf-8', { fatal: true }).decode(req.body || Buffer.alloc(0)); }
  catch { throw transportError(400, 'INVALID_XML', 'XML должен быть в корректном UTF-8'); }
  try {
    const dataset = parseExchangeXml(xml);
    const result = await importDataset(req.app.locals.db, dataset);
    return res.json(result);
  } catch (error) {
    // Parser syntax errors and exhausted retries also use ImportIssue[].
    error.details ??= [issue('$dataset', -1, null, error.code || 'INVALID_XML',
      ['40001', '40P01'].includes(error.code) ? 'Данные изменились одновременно. Повторите импорт' :
        error.status < 500 ? error.message : 'Не удалось выполнить импорт')];
    throw error;
  }
};
exports.exportXml = async (req, res) => {
  const xml = await exportDataset(req.app.locals.db);
  res.set('Content-Type', 'application/xml; charset=utf-8');
  res.set('Content-Disposition', 'attachment; filename="agro-manager-v1.xml"');
  return res.send(xml);
};
