const { SaxesParser } = require('saxes');
const schema = require('./v1.schema.json');
const { validateExchangeDataset, decodeXmlValue, datasetError, issue, MAX_RECORDS } = require('./xmlValidation');

const MAX_BYTES = 15 * 1024 * 1024;
const MAX_DEPTH = 32;
const rootAttributes = { version: '1', areaUnit: 'ha', massUnit: 't', yieldUnit: 'c/ha' };
const entities = {
  fields: 'field', crops: 'crop', seasons: 'season', plantings: 'planting',
  operationTypes: 'operationType', equipment: 'equipmentItem', operations: 'operation',
  operationEquipment: 'assignment', harvests: 'harvest',
};
const properties = collection => Object.keys(schema.properties[collection].items.properties);
const identifiers = collection => properties(collection).filter(key => key === 'id' || key.endsWith('Id') || (collection === 'operationTypes' && key === 'code'));
function formatError(message, code = 'INVALID_XML') {
  return Object.assign(new Error(message), { status: 400, code });
}
function sizeCheck(bytes) {
  if (bytes > MAX_BYTES) throw formatError('Размер XML превышает 15 MiB', 'XML_LIMIT_EXCEEDED');
}

function parseExchangeXml(xml) {
  if (typeof xml !== 'string') throw formatError('Ожидается XML-строка');
  sizeCheck(Buffer.byteLength(xml, 'utf8'));
  const dataset = {};
  const stack = [];
  let records = 0;
  let firstIssue;
  function reject(frame, code, message) {
    firstIssue ??= issue(frame?.collection ?? '$dataset', frame?.index ?? -1, frame?.record, code, message);
  }
  function attributes(tag, allowed, frame) {
    if (Object.keys(tag.attributes).some(key => !allowed.includes(key)))
      reject(frame, 'UNKNOWN_ATTRIBUTE', 'Неизвестный атрибут XML');
  }
  // No URL resolvers, entity definitions, DB or I/O callbacks are installed.
  const parser = new SaxesParser({ xmlns: false, defaultXMLVersion: '1.0', forceXMLVersion: true });
  parser.on('error', () => { throw formatError('XML синтаксически некорректен'); });
  parser.on('doctype', () => { throw formatError('DOCTYPE и внешние сущности запрещены'); });
  parser.on('xmldecl', declaration => {
    if (declaration.version !== '1.0' || (declaration.encoding && !/^utf-8$/i.test(declaration.encoding)))
      throw formatError('Поддерживается XML 1.0 в UTF-8');
  });
  parser.on('opentag', tag => {
    if (stack.length >= MAX_DEPTH) throw formatError('Глубина XML превышает 32', 'XML_LIMIT_EXCEEDED');
    const parent = stack.at(-1);
    let frame = { kind: 'ignored', collection: parent?.collection, index: parent?.index, record: parent?.record };
    if (!parent) {
      frame.kind = 'root';
      if (tag.name !== 'agro-data') reject(frame, 'ROOT', 'Ожидается корень agro-data');
      attributes(tag, Object.keys(rootAttributes), frame);
      for (const [key, value] of Object.entries(rootAttributes))
        if (tag.attributes[key] !== value) reject(frame, 'VERSION_OR_UNITS', 'Неподдерживаемая версия или единицы XML');
    } else if (parent.kind === 'root') {
      attributes(tag, [], frame);
      if (!Object.hasOwn(entities, tag.name)) reject(frame, 'UNKNOWN_COLLECTION', 'Неизвестная коллекция XML');
      else if (Object.hasOwn(dataset, tag.name)) reject(frame, 'DUPLICATE_COLLECTION', 'Коллекция встречается повторно');
      else {
        frame = { kind: 'collection', collection: tag.name };
        dataset[tag.name] = [];
      }
    } else if (parent.kind === 'collection') {
      if (++records > MAX_RECORDS) throw formatError('XML содержит более 100000 записей', 'XML_LIMIT_EXCEEDED');
      const collection = parent.collection;
      frame = { kind: 'record', collection, index: dataset[collection].length, record: {}, seen: new Set() };
      if (tag.name !== entities[collection]) reject(frame, 'UNKNOWN_ENTITY', 'Неизвестный элемент коллекции');
      const ids = identifiers(collection);
      attributes(tag, ids, frame);
      for (const id of ids) if (Object.hasOwn(tag.attributes, id)) frame.record[id] = tag.attributes[id];
    } else if (parent.kind === 'record') {
      const keys = properties(parent.collection).filter(key => !identifiers(parent.collection).includes(key));
      if (!keys.includes(tag.name)) reject(parent, 'UNKNOWN_ELEMENT', 'Неизвестное поле записи');
      else if (parent.seen.has(tag.name)) reject(parent, 'DUPLICATE_ELEMENT', 'Поле записи встречается повторно');
      else {
        parent.seen.add(tag.name);
        frame = { kind: 'value', collection: parent.collection, index: parent.index, record: parent.record, key: tag.name, text: '', isNull: Object.hasOwn(tag.attributes, 'null') };
        attributes(tag, ['null'], frame);
        if (frame.isNull && tag.attributes.null !== 'true') reject(frame, 'NULL_VALUE', 'Nullable значение требует null="true"');
      }
    } else if (parent.kind === 'value') reject(parent, 'NESTED_VALUE', 'Значение поля не может содержать XML-элементы');
    stack.push(frame);
  });
  function text(value) {
    const frame = stack.at(-1);
    if (frame?.kind === 'value') frame.text += value;
    else if (frame && frame.kind !== 'ignored' && value.trim()) reject(frame, 'UNEXPECTED_TEXT', 'Текст допустим только внутри значения поля');
  }
  parser.on('text', text);
  parser.on('cdata', text);
  parser.on('closetag', () => {
    const frame = stack.pop();
    if (frame.kind === 'value') {
      if (frame.isNull && frame.text.length) reject(frame, 'NULL_VALUE', 'Null не может содержать текст');
      frame.record[frame.key] = frame.isNull ? null : decodeXmlValue(frame.key, frame.text);
    } else if (frame.kind === 'record') dataset[frame.collection].push(frame.record);
  });
  // Feed bounded chunks; the byte limit also bounds saxes' internal token buffers.
  for (let offset = 0; offset < xml.length; offset += 16384) parser.write(xml.slice(offset, offset + 16384));
  parser.close();
  if (firstIssue) throw datasetError([firstIssue]);
  const issues = validateExchangeDataset(dataset);
  if (issues.length) throw datasetError(issues);
  return dataset;
}

function escapeXml(value, attribute = false) {
  // Numeric references preserve CR and attribute whitespace across XML normalization.
  return String(value).replace(/[&<>"'\r\n\t]/g, char => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;',
    '\r': '&#13;', '\n': attribute ? '&#10;' : '\n', '\t': attribute ? '&#9;' : '\t',
  })[char]);
}
function serializeExchangeXml(dataset) {
  const issues = validateExchangeDataset(dataset);
  if (issues.length) throw datasetError(issues);
  const chunks = [];
  let bytes = 0;
  function append(value) {
    bytes += Buffer.byteLength(value, 'utf8');
    sizeCheck(bytes);
    chunks.push(value);
  }
  append('<?xml version="1.0" encoding="UTF-8"?>\n<agro-data version="1" areaUnit="ha" massUnit="t" yieldUnit="c/ha">\n');
  for (const [collection, entity] of Object.entries(entities)) {
    append(`  <${collection}>\n`);
    const ids = identifiers(collection);
    const keys = properties(collection).filter(key => !ids.includes(key));
    for (const record of dataset[collection]) {
      append(`    <${entity}${ids.map(key => ` ${key}="${escapeXml(record[key], true)}"`).join('')}>`);
      for (const key of keys) {
        const value = record[key];
        append(value === null ? `<${key} null="true"/>` : `<${key}>${escapeXml(key === 'coordinates' ? JSON.stringify(value) : value)}</${key}>`);
      }
      append(`</${entity}>\n`);
    }
    append(`  </${collection}>\n`);
  }
  append('</agro-data>\n');
  return chunks.join('');
}

module.exports = { parseExchangeXml, serializeExchangeXml };
