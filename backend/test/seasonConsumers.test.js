const assert = require('node:assert/strict');
const {
  test,
  beforeEach,
  afterEach,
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
let db, app;
beforeEach(async () => {
  db = await resetTestDatabase();
  await seedSeasonFixture(db);
  app = await startTestApp({
    db
  });
});
afterEach(async () => app.close());
after(closeTestDatabase);
async function get(path) {
  const res = await fetch(app.url + path);
  return {
    status: res.status,
    body: await res.json()
  };
}
test('dashboard uses selected planting, physical area, completed status and bounded history', async () => {
  const {
    status,
    body: d
  } = await get('/dashboard?seasonId=s');
  assert.equal(status, 200);
  assert.equal(d.totalArea, 150);
  assert.equal(d.areaTrend, null);
  assert.equal(d.activeFields, 1);
  assert.equal(d.totalOps, 3);
  assert.equal(d.completedOps, 1);
  assert.equal(d.completedOpsPercent, 33.3);
  assert.equal(d.seasonHarvest, 30);
  assert.equal(d.harvestForecast, 30);
  assert.deepEqual(d.yieldByYear, [{
    year: 2025,
    totalGross: 12
  }, {
    year: 2026,
    totalGross: 30
  }]);
  assert.deepEqual(d.cropsDistribution, [{
    crop: 'Пшеница',
    area: 80,
    percentage: 53.3
  }, {
    crop: 'Не засеяно',
    area: 70,
    percentage: 46.7
  }]);
  assert.equal(d.recentOperations.find(o => o.id === 'done').equipmentList.length, 2);
  const old = (await get('/dashboard?seasonId=old')).body;
  assert.equal(old.cropsDistribution[0].crop, 'Рожь');
  assert.equal(old.seasonHarvest, 12);
  assert.equal(old.totalOps, 1);
  const latest = (await get('/dashboard')).body;
  assert.equal(latest.seasonHarvest, 90);
  assert.equal(latest.totalOps, 1);
});
test('reports use historical crop and weighted yield across partial harvests', async () => {
  const d = (await get('/reports?seasonId=s&scope=field&fieldId=f')).body;
  assert.equal(d.selectedField.crop, 'Пшеница');
  assert.equal(d.totals.operations, 3);
  assert.equal(d.byStatus['Выполнено'], 1);
  assert.ok(d.insights.some(i => i.includes('6.0 ц/га')));
  const old = (await get('/reports?seasonId=old&scope=field&fieldId=f')).body;
  assert.equal(old.selectedField.crop, 'Рожь');
  assert.equal(old.totals.operations, 1);
  const filtered = (await get('/reports?seasonId=s&dateFrom=2026-06-09&dateTo=2026-06-09')).body;
  assert.equal(filtered.totals.operations, 1);
});
test('recommendations only selected season; historical seasons have no upcoming or no-plan nudges', async () => {
  const d = (await get('/recommendations?seasonId=s')).body;
  assert.ok(d.items.some(i => i.operationId === 'plan'));
  assert.ok(d.items.every(i => i.operationId !== 'future-op' && i.operationId !== 'op37'));
  assert.equal(d.items.find(i => i.operationId === 'started').date, '2026-06-08');
  const old = (await get('/recommendations?seasonId=old')).body;
  assert.ok(old.items.every(i => !['upcoming', 'no_plan'].includes(i.kind)));
});
test('missing explicit seasons and malformed filters fail consistently', async () => {
  for (const path of ['/dashboard', '/reports', '/recommendations']) {
    assert.equal((await get(path + '?seasonId=missing')).status, 404);
    assert.equal((await get(path + '?seasonId=s&seasonId=old')).status, 400);
  }
  assert.equal((await get('/reports?seasonId=s&dateFrom=2026-02-30')).status, 400);
  assert.equal((await get('/reports?seasonId=s&dateFrom=2026-06-10&dateTo=2026-06-01')).status, 400);
});
test('empty dataset and recorded zero are distinguished without NaN', async () => {
  await db.query('DELETE FROM core.harvests');
  let d = (await get('/dashboard?seasonId=s')).body;
  assert.equal(d.seasonHarvest, 0);
  assert.equal(d.hasSeasonHarvestData, false);
  await db.query("INSERT INTO core.harvests(id,planting_id,date,gross_t,harvested_area) VALUES ('zero','p','2026-06-09',0,10)");
  d = (await get('/dashboard?seasonId=s')).body;
  assert.equal(d.seasonHarvest, 0);
  assert.equal(d.hasSeasonHarvestData, true);
  await db.query('DELETE FROM core.harvests; DELETE FROM core.operations; DELETE FROM core.plantings; DELETE FROM core.seasons');
  d = (await get('/dashboard')).body;
  assert.equal(d.totalArea, 150);
  assert.equal(d.totalOps, 0);
  assert.equal(d.completedOpsPercent, 0);
  assert.deepEqual(d.yieldByYear, []);
  assert.deepEqual((await get('/recommendations')).body.items, []);
  assert.equal((await get('/reports')).body.byField[0].crop, null);
  await db.query('DELETE FROM core.fields');
  const empty = (await get('/dashboard')).body;
  assert.equal(empty.totalArea, 0);
  assert.deepEqual(empty.cropsDistribution, []);
  assert.equal(empty.hasSeasonHarvestData, false);
});
test('consumer uses one readonly repeatable snapshot even when underlying rows change mid-read', async () => {
  const {
    createDashboardService
  } = require('../src/services/dashboardService');
  let changed = false;
  const wrapped = {
    withTransaction: (callback, options) => {
      assert.equal(options.isolation, 'REPEATABLE READ READ ONLY');
      return db.withTransaction(client => callback({
        query: async (text, values) => {
          const result = await client.query(text, values);
          if (!changed && text.includes('FROM core.fields f')) {
            changed = true;
            await db.query("UPDATE core.fields SET name='Новое имя' WHERE id='f'; UPDATE core.operations SET calendar_status='Выполнено',actual_date='2026-05-02' WHERE id='plan'; UPDATE core.harvests SET gross_t=100 WHERE id='h1'");
          }
          return result;
        }
      }), options);
    }
  };
  const original = await createDashboardService({
    db: wrapped
  }).summary({
    seasonId: 's'
  });
  assert.equal(changed, true);
  assert.equal(original.completedOps, 1);
  assert.equal(original.seasonHarvest, 30);
  assert.equal(original.yieldByYear.at(-1).totalGross, 30);
  assert.ok(original.recentOperations.every(op => op.fieldName === 'Поле из БД'));
  const fresh = (await get('/dashboard?seasonId=s')).body;
  assert.equal(fresh.completedOps, 2);
  assert.equal(fresh.seasonHarvest, 120);
  assert.equal(fresh.yieldByYear.at(-1).totalGross, 120);
  assert.ok(fresh.recentOperations.every(op => op.fieldName === 'Новое имя'));
});
test('cross-year harvest history is grouped by season end, and previous zero gives null trend', async () => {
  await db.query("UPDATE core.harvests SET gross_t=0 WHERE planting_id='po'; INSERT INTO core.harvests(id,planting_id,date,gross_t,harvested_area) VALUES ('winter','p','2025-10-01',1,1)");
  const d = (await get('/dashboard?seasonId=s')).body;
  assert.deepEqual(d.yieldByYear, [{
    year: 2025,
    totalGross: 0
  }, {
    year: 2026,
    totalGross: 31
  }]);
  assert.equal(d.harvestTrend, null);
  assert.deepEqual((await get('/reports?seasonId=s')).body.yieldByYear, {
    '2026': 31
  });
});
test('Moscow calendar day, planned overdue and actual start date determine recommendations', async () => {
  const {
    createRecommendationsService
  } = require('../src/services/recommendationsService');
  const d = await createRecommendationsService({
    db,
    now: () => new Date('2026-06-08T21:30:00Z')
  }).list({
    seasonId: 's'
  });
  assert.equal(d.generatedAt, '2026-06-09');
  assert.ok(d.items.find(i => i.operationId === 'plan').description.includes('39 дн.'));
  assert.ok(d.items.find(i => i.operationId === 'started').description.includes('1 дн.'));
});
test('consumer database outage returns safe 503 without legacy fallback', async () => {
  await app.close();
  const unavailable = async () => {
    throw Object.assign(new Error('private database details'), {
      code: 'ECONNREFUSED'
    });
  };
  app = await startTestApp({
    db: {
      withTransaction: unavailable
    }
  });
  for (const path of ['/dashboard', '/reports', '/recommendations']) {
    const d = await get(path);
    assert.equal(d.status, 503);
    assert.equal(d.body.error.code, 'DATABASE_UNAVAILABLE');
    assert.ok(!JSON.stringify(d.body).includes('private'));
  }
});
