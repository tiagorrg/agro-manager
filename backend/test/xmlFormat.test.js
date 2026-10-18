const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const http = require('node:http');
const { spawnSync } = require('node:child_process');
const path = require('node:path');
const { parseExchangeXml, serializeExchangeXml } = require('../src/services/xml/xmlFormat');
const { validateExchangeDataset } = require('../src/services/xml/xmlValidation');
const xml = readFileSync(path.join(__dirname, 'fixtures/xml/valid-v1.xml'), 'utf8');
const dataset = {
  fields: [{ id: 'f&"1', name: 'Поле <Север>', area: '100.0000', cadastralNumber: null, coordinates: { type: 'Polygon', coordinates: [[[30, 50], [31, 50], [31, 51], [30, 50]]] } }],
  crops: [{ id: 'c1', name: 'Пшеница & "озимая"', code: 'WHEAT', vegetationPeriod: 300, plannedYield: '45.0000' }],
  seasons: [{ id: 's1', name: 'Озимый 2025/2026', dateStart: '2025-09-01', dateEnd: '2026-08-31' }],
  plantings: [{ id: 'p1', fieldId: 'f&"1', seasonId: 's1', cropId: 'c1', area: '90.0000', plannedYield: null }],
  operationTypes: [{ code: 'Посев', name: 'Посев' }, { code: 'Обработка', name: 'Обработка' }, { code: 'Уборка', name: 'Уборка' }, { code: 'ВнесениеУдобрений', name: 'Внесение удобрений' }],
  equipment: [{ id: 'e1', name: 'Трактор', type: 'Трактор', model: 'МТЗ', regNumber: null }, { id: 'e2', name: 'Сеялка', type: 'Прицеп', model: 'СЗ', regNumber: 'А123' }],
  operations: [{ id: 'o1', plantingId: 'p1', type: 'Посев', plannedDate: '2025-09-20', plannedTimeStart: '09:00:00', plannedTimeEnd: '17:00:00', calendarStatus: 'Выполнено', actualDate: '2025-09-21', actualTimeStart: null, actualTimeEnd: null, description: 'План & факт <100%>' }],
  operationEquipment: [{ operationId: 'o1', equipmentId: 'e1' }, { operationId: 'o1', equipmentId: 'e2' }],
  harvests: [{ id: 'h1', plantingId: 'p1', date: '2026-08-15', massTonnes: '400.0000', harvestedArea: '90.0000', grainQuality: null }],
};
const empty = () => Object.fromEntries(Object.keys(dataset).map(key => [key, []]));
function rejects(source, status, code) {
  assert.throws(() => parseExchangeXml(source), error => {
    assert.equal(error.status, status);
    assert.equal(error.code, code);
    return true;
  });
}
test('XML roundtrip preserves Cyrillic and reserved characters', () => {
  assert.deepEqual(parseExchangeXml(xml), dataset);
  assert.deepEqual(parseExchangeXml(serializeExchangeXml(dataset)), dataset);
  assert.deepEqual(validateExchangeDataset(dataset), []);
  const encoded = serializeExchangeXml(dataset);
  assert.match(encoded, /<operationType code="Посев">/);
  assert.match(encoded, /<assignment operationId="o1" equipmentId="e1"/);
  assert.doesNotMatch(encoded, /equipmentIds|grossHarvest|<status>/);
});
test('empty collections and partial datasets may reference existing DB rows', () => {
  assert.deepEqual(parseExchangeXml(serializeExchangeXml(empty())), empty());
  const partial = empty();
  partial.harvests = dataset.harvests;
  partial.operationEquipment = dataset.operationEquipment;
  assert.deepEqual(validateExchangeDataset(partial), []);
  assert.deepEqual(parseExchangeXml(serializeExchangeXml(partial)), partial);
});
test('exact maximum decimal values and nullable values are preserved', () => {
  const value = empty();
  value.fields = [{ ...dataset.fields[0], area: '999999999999.9999', coordinates: null }];
  value.crops = [{ ...dataset.crops[0], plannedYield: '99999999.9999' }];
  assert.deepEqual(parseExchangeXml(serializeExchangeXml(value)), value);
});
test('text and identifier whitespace roundtrip survives XML line normalization', () => {
  const value = structuredClone(dataset);
  value.equipment[0].id = 'id\t\n\r"<&';
  value.operationEquipment[0].equipmentId = value.equipment[0].id;
  value.equipment[0].name = 'Название\r\n\t𝒳';
  assert.deepEqual(parseExchangeXml(serializeExchangeXml(value)), value);
});
test('malformed XML, entities, and unsupported declarations are format errors', () => {
  for (const source of [xml.replace('</crops>', '</cropz>'), xml + '<second/>', xml.replace('Поле', '&unknown;'), xml.replace('Поле', '\u0000'), xml.replace('1.0', '1.1'), xml.replace('UTF-8', 'windows-1251'), '<!DOCTYPE x><x/>']) {
    rejects(source, 400, 'INVALID_XML');
  }
});
test('DTD and external entities never fetch their system URL', async () => {
  let requests = 0;
  const server = http.createServer((_request, response) => { requests++; response.end('external'); });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  try {
    const url = `http://127.0.0.1:${server.address().port}/external.dtd`;
    for (const dtd of [`<!DOCTYPE agro-data SYSTEM "${url}">`, `<!DOCTYPE agro-data [<!ENTITY xxe SYSTEM "${url}">]>`, '<!DOCTYPE agro-data [<!ENTITY a "large"><!ENTITY b "&a;&a;">]>']) {
      rejects(xml.replace('<agro-data ', `${dtd}<agro-data `), 400, 'INVALID_XML');
    }
    await new Promise(resolve => setTimeout(resolve, 30));
    assert.equal(requests, 0);
  } finally { await new Promise(resolve => server.close(resolve)); }
});
test('pure parser/validator loads no database or network clients', () => {
  const entry = path.resolve(__dirname, '../src/services/xml/xmlFormat.js');
  const result = spawnSync(process.execPath, ['-e', `
    const Module = require('node:module'); const load = Module._load;
    Module._load = function(id, ...args) {
      if (/^(?:node:)?(?:https?|net|tls)$/.test(id) || id === 'pg' || /(?:repositories|db)[/\\\\]/.test(id)) throw new Error('Forbidden dependency: ' + id);
      return load.call(this, id, ...args);
    };
    const api = require(${JSON.stringify(entry)});
    const xml = require('node:fs').readFileSync(0, 'utf8');
    api.parseExchangeXml(api.serializeExchangeXml(api.parseExchangeXml(xml)));
  `], { input: xml, encoding: 'utf8', env: { ...process.env, DATABASE_URL: '', TEST_DATABASE_URL: '' } });
  assert.equal(result.status, 0, result.stderr);
});
test('unknown structure, attributes, missing or repeated collections are semantic errors', () => {
  for (const source of [
    xml.replace('version="1"', 'version="2"'), xml.replace('areaUnit="ha"', 'areaUnit="m2"'), xml.replace('massUnit="t"', 'massUnit="kg"'), xml.replace('yieldUnit="c/ha"', 'yieldUnit="t/ha"'),
    xml.replace('<fields>', '<fields extra="x">'), xml.replace('<fields>', '<fields><unknown/>'), xml.replace('<name>Трактор', '<name extra="x">Трактор'),
    xml.replace('id="e1"', 'id="e1" foo="bar"'), xml.replace('<equipment>', '<equipment/><equipment>'), xml.replace(/<equipment>[\s\S]*?<\/equipment>/, ''),
    xml.replace('</agro-data>', '<audit/></agro-data>'), xml.replace('<name>Трактор</name>', '<name>Трактор</name><name>Другой</name>'),
    xml.replace('<fields>', '<fields>bad'), xml.replace('<name>Трактор</name>', '<name><nested/></name>'), xml.replace('<grainQuality null="true"/>', '<grainQuality null="false"/>'),
    xml.replace('<grainQuality null="true"/>', '<grainQuality null="true">text</grainQuality>'), xml.replace('code="Посев"', 'id="Посев"'),
  ]) rejects(source, 422, 'INVALID_XML_DATASET');
});
test('invalid lexical numbers, dates, TIME and GeoJSON are dataset errors', () => {
  for (const source of [
    xml.replace('100.0000', '100'), xml.replace('100.0000', '100.0000\n'), xml.replace('09:00:00', '09:00:00\n'), xml.replace('300</vegetationPeriod>', '300\n</vegetationPeriod>'), xml.replace('100.0000', '1e2'), xml.replace('100.0000', '0100.0000'), xml.replace('100.0000', '1000000000000.0000'),
    xml.replace('45.0000', '100000000.0000'), xml.replace('300</vegetationPeriod>', '3e2</vegetationPeriod>'), xml.replace('300</vegetationPeriod>', '2147483648</vegetationPeriod>'),
    xml.replace('2026-08-15', '2026-02-30'), xml.replace('2025-09-20', '0000-09-20'), xml.replace('09:00:00', '09:00'), xml.replace('09:00:00', '25:00:00'),
    xml.replace('[[[30,50],[31,50],[31,51],[30,50]]]', '[[[30,50],[31,50],[31,51],[30,51]]]'), xml.replace('[[[30,50],[31,50],[31,51],[30,50]]]', '[[[190,50],[31,50],[31,51],[190,50]]]'),
    xml.replace('{"type":"Polygon",', '{bad:'), xml.replace(/<coordinates>.*?<\/coordinates>/, '<coordinates>null</coordinates>'),
  ]) rejects(source, 422, 'INVALID_XML_DATASET');
});
test('validator produces located issues for duplicate IDs and assignment identities', () => {
  const value = structuredClone(dataset);
  value.crops.push({ ...value.crops[0] });
  value.operationEquipment.push({ ...value.operationEquipment[0] });
  const issues = validateExchangeDataset(value);
  assert.ok(issues.some(issue => issue.collection === 'crops' && issue.index === 1 && issue.id === 'c1' && issue.code === 'DUPLICATE_ID'));
  assert.ok(issues.some(issue => issue.collection === 'operationEquipment' && issue.index === 2 && issue.code === 'DUPLICATE_KEY'));
  assert.throws(() => serializeExchangeXml(value), { status: 422, code: 'INVALID_XML_DATASET' });
  rejects(xml.replace('</crops>', xml.match(/<crop id=[\s\S]*?<\/crop>/)[0] + '</crops>'), 422, 'INVALID_XML_DATASET');
});
test('validator rejects derived/API fields and noncanonical operation types', () => {
  const changes = [value => value.operations[0].equipmentIds = ['e1'], value => value.harvests[0].grossHarvest = 400, value => value.fields[0].area = 100,
    value => value.operationTypes[0].code = 'NewType', value => value.operations[0].type = 'NewType',
    value => value.crops[0].id = '  ', value => value.extra = []];
  for (const change of changes) { const value = structuredClone(dataset); change(value); assert.ok(validateExchangeDataset(value).length); }
  for (const value of [null, [], {}, { ...dataset, crops: null }]) assert.ok(validateExchangeDataset(value).length);
});
test('local area/date/status invariants use exact arithmetic', () => {
  const changes = [value => value.fields[0].area = '0.0000', value => value.crops[0].vegetationPeriod = 0,
    value => value.seasons[0].dateEnd = '2025-08-01', value => value.plantings[0].area = '100.0001',
    value => value.operations[0].actualDate = null, value => value.operations[0].plannedTimeEnd = null,
    value => value.operations[0].plannedTimeEnd = '08:00:00', value => value.operations[0].actualTimeStart = '12:00:00',
    value => value.operations[0].plannedDate = '2026-09-01', value => value.harvests[0].date = '2025-08-30',
    value => value.harvests.push({ ...value.harvests[0], id: 'h2', harvestedArea: '0.0001' }),
];
  for (const change of changes) { const value = structuredClone(dataset); change(value); assert.ok(validateExchangeDataset(value).length); }
  const large = structuredClone(dataset);
  large.fields[0].area = large.plantings[0].area = '999999999999.9998';
  large.harvests[0].harvestedArea = '999999999999.9999';
  assert.ok(validateExchangeDataset(large).some(issue => issue.code === 'HARVEST_AREA'));
});
test('size, depth and total record limits reject before retaining unbounded data', () => {
  rejects(' '.repeat(15 * 1024 * 1024 + 1), 400, 'XML_LIMIT_EXCEEDED');
  rejects('я'.repeat(Math.floor(15 * 1024 * 1024 / 2) + 1), 400, 'XML_LIMIT_EXCEEDED');
  rejects('<a>'.repeat(33) + '</a>'.repeat(33), 400, 'XML_LIMIT_EXCEEDED');
  const large = '<agro-data version="1" areaUnit="ha" massUnit="t" yieldUnit="c/ha"><fields>' + '<field/>'.repeat(100001) + '</fields></agro-data>';
  rejects(large, 400, 'XML_LIMIT_EXCEEDED');
});

test('stored catalog names pass through for X02 conflict comparison', () => {
  const value = empty();
  value.operationTypes = [{ code: 'Посев', name: 'Новое хранимое имя' }];
  assert.deepEqual(parseExchangeXml(serializeExchangeXml(value)), value);
});
test('limits allow the boundary and count records across collections', () => {
  const valid = serializeExchangeXml(empty());
  const maxBytes = 15 * 1024 * 1024;
  assert.deepEqual(parseExchangeXml(valid + ' '.repeat(maxBytes - Buffer.byteLength(valid))), empty());
  rejects('<a>'.repeat(32) + '</a>'.repeat(32), 422, 'INVALID_XML_DATASET');
  const start = '<agro-data version="1" areaUnit="ha" massUnit="t" yieldUnit="c/ha">';
  rejects(start + '<fields>' + '<field/>'.repeat(100000) + '</fields></agro-data>', 422, 'INVALID_XML_DATASET');
  rejects(start + '<fields>' + '<field/>'.repeat(50000) + '</fields><crops>' + '<crop/>'.repeat(50001) + '</crops></agro-data>', 400, 'XML_LIMIT_EXCEEDED');
  const value = empty();
  value.equipment = [{ ...dataset.equipment[0], name: 'я'.repeat(maxBytes / 2) }];
  assert.throws(() => serializeExchangeXml(value), { status: 400, code: 'XML_LIMIT_EXCEEDED' });
});
test('XML character validation prevents emitting invalid XML from dataset strings', () => {
  for (const name of ['text\u0000', 'text\ud800', 'text\uffff']) {
    const value = structuredClone(dataset);
    value.crops[0].name = name;
    assert.throws(() => serializeExchangeXml(value), { status: 422, code: 'INVALID_XML_DATASET' });
  }
  assert.throws(() => parseExchangeXml(Buffer.from(xml)), { status: 400, code: 'INVALID_XML' });
  rejects(xml.replace('id="e1"', 'id="e1" id="duplicate"'), 400, 'INVALID_XML');
});

test('business key collisions are deferred to X02 transaction conflict handling', () => {
  const value = structuredClone(dataset);
  value.fields[0].cadastralNumber = '77:01:1';
  value.fields.push({ ...value.fields[0], id: 'f2' });
  value.crops.push({ ...value.crops[0], id: 'c2' });
  value.seasons.push({ ...value.seasons[0], id: 's2' });
  value.plantings.push({ ...value.plantings[0], id: 'p2' });
  value.equipment[0].regNumber = value.equipment[1].regNumber;
  assert.deepEqual(validateExchangeDataset(value), []);
  assert.deepEqual(parseExchangeXml(serializeExchangeXml(value)), value);
});

test('Polygon foreign JSON members are preserved without prototype mutation', () => {
  const value = structuredClone(dataset);
  const extra = JSON.parse('{"__proto__":{"polluted":true},"constructor":{"prototype":{"polluted":true}},"bbox":[30,50,31,51],"extra":{"nested":[null,false,"<>&"]}}');
  value.fields[0].coordinates = { ...value.fields[0].coordinates, ...extra };
  const result = parseExchangeXml(serializeExchangeXml(value));
  assert.deepEqual(result.fields[0].coordinates, value.fields[0].coordinates);
  assert.equal({}.polluted, undefined);
});
