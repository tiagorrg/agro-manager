import { test, expect } from "playwright/test";
import { coreFlow, guestCheck, nav, login, documentCheck } from "./coreFlow";
import { readFile } from "node:fs/promises";
import { restartOwnedBackend } from "../scripts/startPostgresqlE2e";
test("PostgreSQL core forms, DOCX, calendar, historical crop and persistence after owned backend restart", async ({
  page,
}) => {
  const result = await coreFlow(page);
  const before = await page.request.get(
    `http://localhost:3310/fields/${result.fieldId}?seasonId=${result.seasonId}`,
  );
  expect(before.ok()).toBeTruthy();
  const dto = await before.json();
  expect(dto.coordinates.type).toBe("Polygon");
  expect(dto.coordinates.coordinates[0]).toHaveLength(4);
  expect(dto.coordinates.coordinates[0][0]).toEqual(
    dto.coordinates.coordinates[0].at(-1),
  );
  expect(dto.harvests[0].grossHarvest).toBe(25);
  expect(dto.operations[0].actualDate).toBe("2032-07-03");
  expect(dto.operations[0].equipmentList).toHaveLength(2);
  await restartOwnedBackend();
  const after = await page.request.get(
    `http://localhost:3310/fields/${result.fieldId}?seasonId=${result.seasonId}`,
  );
  expect(await after.json()).toEqual(dto);
  await page.reload();
  await nav(page, "Поля");
  await page
    .locator('[data-testid^="field-card-"]')
    .filter({ hasText: "Поле C09" })
    .getByRole("button", { name: "Подробнее →" })
    .click();
  await expect(
    page.getByText(/Приёмка Гречиха · 10 га · выбранный сезон/),
  ).toBeVisible();
  await expect(page.getByTestId(`harvest-${result.harvestId}`)).toContainText(
    "25 ц/га",
  );
  await expect(
    page.getByTestId(`operation-${result.operationId}`),
  ).toContainText("Выполнено");
});
test("guest has read-only core and reference navigation", async ({ page }) => {
  await guestCheck(page);
});

test("XML export and import into empty verified test DB, repeat skip, failed file preservation and DOCX regression", async ({page}) => {
  process.loadEnvFile('backend/.env.local');
  const {resetTestDatabase,closeTestDatabase} = require('../backend/test/helpers/testDatabase');
  // Own fixture: this scenario also runs independently with --grep XML.
  try {
    const db = await resetTestDatabase();
    const {seedLegacy} = require('../backend/src/db/legacySeed');
    const manifest = require('../backend/db/seeds/legacy-manifest.json');
    await db.withTransaction((client:unknown) => seedLegacy(client,manifest), {isolation:'SERIALIZABLE'});
  } finally {await closeTestDatabase();}
  await coreFlow(page);
  await nav(page, "XML-обмен");
  const coordinates = { type: 'Polygon', coordinates: [[[39,46],[40,46],[40,47],[39,46]]], bbox: [39,46,40,47], source: { label: 'XML <metadata>', checked: true } };
  const special = await page.request.post('http://localhost:3310/fields', {data:{name:'Кириллица & "кавычки"',area:1,coordinates}});
  expect(special.ok()).toBeTruthy();
  const specialField = await special.json();
  const downloadEvent = page.waitForEvent('download');
  await page.getByRole('button', {name:'Скачать XML',exact:true}).click();
  const download = await downloadEvent;
  expect(download.suggestedFilename()).toBe('agro-manager-v1.xml');
  const buffer = await readFile((await download.path())!);
  const xml = buffer.toString('utf8');
  expect(xml).toContain('&amp;');
  const {parseExchangeXml, serializeExchangeXml} = require('../backend/src/services/xml/xmlFormat');
  const source = parseExchangeXml(xml);
  expect(source.fields.some((f: {name:string}) => f.name === 'Кириллица & "кавычки"')).toBeTruthy();
  expect(source.fields.find((f: {id:string}) => f.id === specialField.id).coordinates).toEqual(coordinates);
  // Test process only: helper validates URL + current_database() before clearing _test schemas.
  try {
    const db = await resetTestDatabase();
    expect((await db.query('SELECT count(*) FROM core.fields')).rows[0].count).toBe('0');
  } finally {await closeTestDatabase();}
  // Keep an invalid persisted selection: successful import must reload and validate it.
  await page.evaluate(() => localStorage.setItem('agro:selectedSeasonId','missing-xml-season'));
  await page.reload();
  await expect(page.getByTestId('season-select')).toBeDisabled();
  const file = {name:'roundtrip.xml',mimeType:'application/xml',buffer};
  await page.getByLabel('Файл XML').setInputFiles(file);
  await page.getByRole('button', {name:'Импортировать XML',exact:true}).click();
  await expect(page.getByRole('status')).toHaveText('Импорт завершён.');
  await expect(page.getByTestId('season-select')).toBeEnabled();
  const selected = await page.getByTestId('season-select').inputValue();
  expect(source.seasons.some((season:{id:string}) => season.id === selected)).toBeTruthy();
  for (const key of Object.keys(source)) {
    const row = page.getByTestId('xml-count-'+key);
    await expect(row.locator('td').nth(0)).toHaveText(String(key === 'operationTypes' ? 0 : source[key].length));
    await expect(row.locator('td').nth(1)).toHaveText(String(key === 'operationTypes' ? 4 : 0));
  }
  await page.setViewportSize({width:375,height:812});
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
  await page.setViewportSize({width:1440,height:1000});
  const after = await page.request.get('http://localhost:3310/data-exchange/export');
  expect(await after.text()).toBe(xml);
  await page.getByLabel('Файл XML').setInputFiles(file);
  await page.getByRole('button', {name:'Импортировать XML',exact:true}).click();
  await expect(page.getByRole('status')).toHaveText('Импорт завершён.');
  for (const key of Object.keys(source)) {
    await expect(page.getByTestId('xml-count-'+key).locator('td').nth(0)).toHaveText('0');
    await expect(page.getByTestId('xml-count-'+key).locator('td').nth(1)).toHaveText(String(source[key].length));
  }
  const invalid = structuredClone(source);
  invalid.harvests[0].plantingId = 'missing-planting';
  await page.getByLabel('Файл XML').setInputFiles({name:'invalid.xml',mimeType:'application/xml',buffer:Buffer.from(serializeExchangeXml(invalid))});
  await page.getByRole('button', {name:'Импортировать XML',exact:true}).click();
  await expect(page.getByRole('alert')).toContainText('harvests');
  expect(await page.getByLabel('Файл XML').evaluate((input:HTMLInputElement) => input.files?.[0].name)).toBe('invalid.xml');
  await expect(page.getByTestId('season-select')).toHaveValue(selected);
  expect(await (await page.request.get('http://localhost:3310/data-exchange/export')).text()).toBe(xml);
  await documentCheck(page);
});
test("guest can export XML and sees no import controls; navigation fits desktop and mobile", async ({page}) => {
  await login(page,'guest');
  await page.setViewportSize({width:1280,height:900});
  await nav(page,'XML-обмен');
  await expect(page.getByText(/Импорт доступен агроному/)).toBeVisible();
  await expect(page.getByLabel('Файл XML')).toHaveCount(0);
  const download = page.waitForEvent('download');
  await page.getByRole('button',{name:'Скачать XML',exact:true}).click();
  expect((await download).suggestedFilename()).toBe('agro-manager-v1.xml');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
  await page.setViewportSize({width:375,height:812});
  await page.getByRole('button',{name:'Открыть меню',exact:true}).click();
  await page.getByRole('complementary',{name:'Мобильное меню'}).getByRole('link',{name:'XML-обмен',exact:true}).click();
  await expect(page.getByRole('heading',{name:'Обмен данными XML'})).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
});

test('OLAP slice pivot consolidate drilldown; correction and deletion stay stale until explicit refresh', async ({page}) => {
  process.loadEnvFile('backend/.env.local');
  const {resetTestDatabase,closeTestDatabase} = require('../backend/test/helpers/testDatabase');
  // Independent fixture, only guarded _test database; no dependence on coreFlow/XML tests.
  try {
    const db = await resetTestDatabase();
    await db.query(`INSERT INTO core.fields(id,name,area) VALUES ('olap-a','Снимок А',100),('olap-b','Снимок Б',100);
      INSERT INTO core.crops(id,name,code,vegetation_period) VALUES ('olap-w','Пшеница OLAP','OW',100),('olap-r','Рожь OLAP','OR',100);
      INSERT INTO core.seasons VALUES ('olap-2026','OLAP 2026','2026-01-01','2026-12-31'),('olap-2025','OLAP 2025','2025-01-01','2025-12-31');
      INSERT INTO core.plantings(id,field_id,season_id,crop_id,area) VALUES ('olap-p1','olap-a','olap-2026','olap-w',100),('olap-p2','olap-b','olap-2026','olap-r',100),('olap-p3','olap-a','olap-2025','olap-w',100);
      INSERT INTO core.harvests(id,planting_id,date,gross_t,harvested_area) VALUES ('olap-h1','olap-p1','2026-07-01',10,2),('olap-h2','olap-p2','2026-07-02',20,8),('olap-h3','olap-p3','2025-07-01',12,4);`);
  } finally {await closeTestDatabase();}
  await login(page);
  const refreshes:string[] = [];
  page.on('request',r => {if(r.method()==='POST' && r.url().endsWith('/analytics/refresh')) refreshes.push(r.url());});
  await nav(page,'Отчёты');
  await page.getByRole('tab',{name:'Анализ урожайности',exact:true}).click();
  await expect(page.getByText(/Витрина урожайности ещё не создана/)).toBeVisible();
  await page.getByRole('button',{name:'Создать снимок',exact:true}).click();
  await expect(page.getByTestId('analytics-summary')).toHaveText('Итого в срезе: 30 т · 10 га · 30 ц/га');
  await expect(page.getByTestId('analytics-snapshot')).toContainText('Фактов: 3');
  const originalSnapshot = await page.getByTestId('analytics-snapshot').textContent();
  await page.getByLabel('Поле аналитики').selectOption('olap-a');
  await expect(page.getByTestId('analytics-summary')).toHaveText('Итого в срезе: 10 т · 2 га · 50 ц/га');
  await page.getByLabel('Поле аналитики').selectOption('');
  await page.getByRole('button',{name:'Повернуть таблицу',exact:true}).click();
  await expect(page.getByTestId('analytics-summary')).toHaveText('Итого в срезе: 30 т · 10 га · 30 ц/га');
  await page.getByRole('button',{name:'Сводка по хозяйству',exact:true}).click();
  await expect(page.getByTestId('analytics-summary')).toHaveText('Итого в срезе: 30 т · 10 га · 30 ц/га');
  await page.getByRole('button',{name:'Детализация Хозяйство / Хозяйство',exact:true}).click();
  await expect(page.getByTestId('analytics-drilldown').locator('tbody tr')).toHaveCount(2);
  await page.getByTestId('season-select').selectOption('olap-2025');
  await expect(page.getByTestId('analytics-drilldown')).toHaveCount(0);
  await expect(page.getByTestId('analytics-summary')).toHaveText('Итого в срезе: 12 т · 4 га · 30 ц/га');
  expect(refreshes).toHaveLength(1);
  await page.getByLabel('Сезоны аналитики').selectOption('all');
  await expect(page.getByTestId('analytics-summary')).toHaveText('Итого в срезе: 42 т · 14 га · 30 ц/га');
  await expect(page.getByTestId('season-select')).toHaveValue('olap-2025');
  await page.getByLabel('Сезоны аналитики').selectOption('snapshot:olap-2026');
  await expect(page.getByTestId('analytics-summary')).toHaveText('Итого в срезе: 30 т · 10 га · 30 ц/га');
  const corrected = await page.request.put('http://localhost:3310/harvests/olap-h1',{data:{date:'2026-07-01',grossHarvest:30,harvestedArea:2}});
  expect(corrected.ok()).toBeTruthy();
  await page.getByRole('button',{name:'Повернуть таблицу',exact:true}).click();
  await expect(page.getByTestId('analytics-summary')).toHaveText('Итого в срезе: 30 т · 10 га · 30 ц/га');
  await expect(page.getByTestId('analytics-snapshot')).toHaveText(originalSnapshot!);
  await page.getByRole('button',{name:'Обновить данные',exact:true}).click();
  await expect(page.getByTestId('analytics-summary')).toHaveText('Итого в срезе: 50 т · 10 га · 50 ц/га');
  await expect(page.getByTestId('analytics-snapshot')).not.toHaveText(originalSnapshot!);
  const deleted = await page.request.delete('http://localhost:3310/harvests/olap-h2'); expect(deleted.ok()).toBeTruthy();
  await page.getByRole('button',{name:'Повернуть таблицу',exact:true}).click();
  await expect(page.getByTestId('analytics-summary')).toHaveText('Итого в срезе: 50 т · 10 га · 50 ц/га');
  await page.getByRole('button',{name:'Обновить данные',exact:true}).click();
  await expect(page.getByTestId('analytics-summary')).toHaveText('Итого в срезе: 30 т · 2 га · 150 ц/га');
  await expect(page.getByTestId('analytics-snapshot')).toContainText('Фактов: 2');
  for(const width of [375,768,1280]) {
    await page.setViewportSize({width,height:900});
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
    if(width<1280) {
      await page.getByRole('button',{name:'Открыть меню',exact:true}).click();
      await page.getByRole('complementary',{name:'Мобильное меню'}).getByRole('link',{name:'Отчёты',exact:true}).click();
    } else await nav(page,'Отчёты');
    await page.getByRole('tab',{name:'Анализ урожайности',exact:true}).click();
  }
  await page.screenshot({path:'.tmp/task15/olap-browser.png',fullPage:true});
});

test('guest OLAP initial state is read-only and never silently refreshes', async ({page}) => {
  process.loadEnvFile('backend/.env.local');
  const {resetTestDatabase,closeTestDatabase} = require('../backend/test/helpers/testDatabase');
  try {await resetTestDatabase();} finally {await closeTestDatabase();}
  await login(page,'guest'); await nav(page,'Отчёты');
  await page.getByRole('tab',{name:'Анализ урожайности',exact:true}).click();
  await expect(page.getByText(/Для создания снимка обратитесь к агроному/)).toBeVisible();
  await expect(page.getByRole('button',{name:'Создать снимок',exact:true})).toHaveCount(0);
  await expect(page.getByRole('button',{name:'Обновить данные',exact:true})).toHaveCount(0);
});

// F02: the named row is edited through the UI, then read through both HTTP and UI.
test('saved harvest survives backend restart', async ({ page }) => {
  process.loadEnvFile('backend/.env.local');
  const { resetTestDatabase, closeTestDatabase } = require('../backend/test/helpers/testDatabase');
  try {
    const db = await resetTestDatabase();
    await db.query(`INSERT INTO core.fields(id,name,area) VALUES ('f02-field','Поле F02',120.5);
      INSERT INTO core.crops(id,name,code,vegetation_period) VALUES ('f02-crop','Пшеница F02','F02',200);
      INSERT INTO core.seasons VALUES ('f02-season','Озимый F02','2033-09-01','2034-08-31');
      INSERT INTO core.plantings(id,field_id,season_id,crop_id,area) VALUES ('f02-planting','f02-field','f02-season','f02-crop',120.5);
      INSERT INTO core.harvests(id,planting_id,date,gross_t,harvested_area) VALUES ('row','f02-planting','2034-07-01',1,120.5);`);
  } finally { await closeTestDatabase(); }
  await login(page);
  await page.goto('./fields/f02-field');
  await page.getByTestId('harvest-row').getByRole('button', { name: 'Изменить сбор' }).click();
  await page.getByLabel('Масса, т').fill('583.2');
  await page.getByRole('button', { name: 'Сохранить', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByTestId('harvest-row')).toContainText('583,2');
  const before = await page.request.get('http://localhost:3310/harvests/row');
  expect(before.ok()).toBeTruthy();
  const saved = await before.json();
  expect(saved.grossHarvest).toBe(583.2);
  expect(saved.harvestedArea).toBe(120.5);
  expect(saved.yield).toBeCloseTo(48.39834024896266);
  await restartOwnedBackend();
  const after = await page.request.get('http://localhost:3310/harvests/row');
  expect(after.ok()).toBeTruthy();
  expect(await after.json()).toEqual(saved);
  await page.reload();
  await expect(page.getByTestId('harvest-row')).toContainText('583,2');
  await expect(page.getByTestId('harvest-row')).toContainText('120,5');
});
