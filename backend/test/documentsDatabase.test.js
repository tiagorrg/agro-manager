const assert = require('node:assert/strict');
const {
  test,
  beforeEach,
  after
} = require('node:test');
const {
  resetTestDatabase,
  startTestApp,
  closeTestDatabase
} = require('./helpers/testDatabase');
const {
  seedSeasonFixture
} = require('./helpers/seasonFixture');
const {
  resolveDocumentData
} = require('../src/services/documents/documentDataResolver');
let db;
beforeEach(async () => {
  db = await resetTestDatabase();
  await seedSeasonFixture(db);
});
after(closeTestDatabase);
const input = {
  template: {
    name: 'Реестр',
    type: 'registry_document'
  },
  mode: 'by_period',
  dateFrom: '2025-01-01',
  dateTo: '2027-12-31',
  seasonId: 's'
};
test('DOCX registry uses selected season without equipment duplicates', async () => {
  await db.query("UPDATE core.fields SET name='Обновлённое поле' WHERE id='f'");
  const payload = await resolveDocumentData({
    ...input,
    db
  });
  assert.equal(payload.operations_count, '1');
  assert.equal(payload.items.length, 1);
  assert.equal(payload.items[0].item_equipment_name, 'Комбайн; Трактор');
  assert.equal(payload.items[0].item_field_name, 'Обновлённое поле');
  assert.equal(payload.items[0].item_crop_name, 'Пшеница');
  assert.equal(payload.items[0].item_equipment_reg_number, 'A1; A2');
});
test('DOCX single preserves tokens with full sorted equipment and historical crop', async () => {
  const payload = await resolveDocumentData({
    db,
    template: {
      name: 'Акт',
      type: 'single_document'
    },
    mode: 'by_operation',
    operationId: 'done',
    seasonId: 's'
  });
  assert.equal(payload.equipment_name, 'Комбайн; Трактор');
  assert.equal(payload.field_name, 'Поле из БД');
  assert.equal(payload.operation_date, '2026-06-09');
  const old = await resolveDocumentData({
    db,
    template: {
      name: 'Акт',
      type: 'single_document'
    },
    mode: 'by_operation',
    operationId: 'op37'
  });
  assert.equal(old.crop_name, 'Рожь');
  assert.equal(old.equipment_name, '');
  await assert.rejects(() => resolveDocumentData({
    db,
    template: {
      name: 'Акт',
      type: 'single_document'
    },
    mode: 'by_operation',
    operationId: 'op37',
    seasonId: 's'
  }), {
    status: 404
  });
});
test('DOCX registry combines field, date and season filters', async () => {
  await assert.rejects(() => resolveDocumentData({
    ...input,
    db,
    fieldId: 'empty'
  }), {
    status: 404
  });
  await assert.rejects(() => resolveDocumentData({
    ...input,
    db,
    dateFrom: '2026-06-10'
  }), {
    status: 404
  });
  await assert.rejects(() => resolveDocumentData({
    ...input,
    db,
    seasonId: 'missing'
  }), {
    status: 404
  });
});
test('HTTP DOCX generation awaits DB data, preserves headers and leaves template storage usable', async () => {
  const fs = require('node:fs/promises');
  const path = require('node:path');
  const PizZip = require('pizzip');
  const app = await startTestApp({
    db
  });
  const created = [];
  try {
    await db.query("UPDATE core.fields SET name='Новое имя для DOCX' WHERE id='f'");
    for (const [type, file, selection] of [['single_document', 'vnutrenniy-akt-vypolneniya-polevoy-operacii.docx', {
      mode: 'by_operation',
      operationId: 'done'
    }], ['registry_document', 'reestr-vypolnennykh-rabot-za-period.docx', {
      mode: 'by_period',
      dateFrom: '2026-01-01',
      dateTo: '2026-12-31'
    }]]) {
      const buffer = await fs.readFile(path.join(__dirname, '../../docs/document-templates', file));
      const upload = await fetch(app.url + '/documents/templates', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          name: 'DB test',
          type,
          templateFileName: file,
          templateContentBase64: buffer.toString('base64')
        })
      });
      assert.equal(upload.status, 201);
      const uploaded = await upload.json();
      assert.equal(uploaded.ok, true);
      const template = uploaded.data.template;
      created.push(template.id);
      assert.equal(template.isValid, true);
      const result = await fetch(app.url + '/documents/generate', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          templateId: template.id,
          seasonId: 's',
          ...selection
        })
      });
      assert.equal(result.status, 200);
      assert.equal(result.headers.get('X-Document-Template-Id'), template.id);
      assert.equal(result.headers.get('X-Document-Template-Type'), type);
      assert.equal(result.headers.get('X-Document-Mode'), selection.mode);
      assert.match(result.headers.get('content-type'), /application\/vnd.openxmlformats-officedocument.wordprocessingml.document/);
      assert.match(result.headers.get('content-disposition'), /attachment; filename="db-test.docx"/);
      const xml = new PizZip(Buffer.from(await result.arrayBuffer())).file('word/document.xml').asText();
      assert.match(xml, /Новое имя для DOCX/);
      assert.match(xml, /Комбайн; Трактор/);
      assert.match(xml, /Пшеница/);
      assert.ok(!xml.includes('undefined'));
    }
    const catalog = await (await fetch(app.url + '/documents/templates')).json();
    assert.equal(catalog.ok, true);
    assert.ok(created.every(id => catalog.data.templates.some(t => t.id === id)));
  } finally {
    for (const id of created) assert.equal((await fetch(app.url + '/documents/templates/' + id, {
      method: 'DELETE'
    })).status, 200);
    await app.close();
  }
});
test('HTTP DOCX generation uses safe shared database error mapping', async () => {
  const unavailable = async () => {
    throw Object.assign(new Error('private connection details'), {
      code: 'ECONNREFUSED'
    });
  };
  const app = await startTestApp({
    db: {
      withTransaction: unavailable
    }
  });
  try {
    const res = await fetch(app.url + '/documents/generate', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        templateId: 'tpl100',
        mode: 'by_day',
        date: '2026-06-09',
        seasonId: 's'
      })
    });
    assert.equal(res.status, 503);
    const body = await res.json();
    assert.equal(body.ok, false);
    assert.equal(body.error.code, 'DATABASE_UNAVAILABLE');
    assert.ok(!JSON.stringify(body).includes('private'));
  } finally {
    await app.close();
  }
});
