import { test, expect } from "playwright/test";
import { coreFlow, guestCheck, login, nav } from "./coreFlow";
import { readFile } from "node:fs/promises";
test("static demo core forms, map, calendar, historical crops and DOCX without Express", async ({
  page,
}) => {
  const backendRequests: string[] = [];
  page.on("request", (r) => {
    if (/localhost:3310|localhost:3001/.test(r.url()))
      backendRequests.push(r.url());
  });
  const result = await coreFlow(page);
  const field = await page.evaluate(
    (id) =>
      JSON.parse(localStorage.getItem("agro_demo_v2:database")!).fields.find(
        (f: { id: string }) => f.id === id,
      ),
    result.fieldId,
  );
  expect(field.coordinates.type).toBe("Polygon");
  expect(field.coordinates.coordinates[0]).toHaveLength(4);
  expect(field.coordinates.coordinates[0][0]).toEqual(
    field.coordinates.coordinates[0].at(-1),
  );
  await page.reload();
  await nav(page, "Поля");
  await page
    .locator('[data-testid^="field-card-"]')
    .filter({ hasText: "Поле C09" })
    .getByRole("button", { name: "Подробнее →" })
    .click();
  await expect(page.getByTestId(`harvest-${result.harvestId}`)).toContainText(
    "25 ц/га",
  );
  const savedHarvest = await page.evaluate((id) =>
    JSON.parse(localStorage.getItem('agro_demo_v2:database')!).harvests.find(
      (harvest: { id: string }) => harvest.id === id), result.harvestId);
  expect(savedHarvest.grossHarvest).toBe(25);
  expect(savedHarvest.harvestedArea).toBe(10);
  expect(backendRequests).toEqual([]);
});
test("guest has read-only core and reference navigation", async ({ page }) => {
  await guestCheck(page);
});
test("damaged demo storage offers exact backup and retry without resetting data or templates", async ({
  page,
}) => {
  await login(page);
  await page.evaluate(() => {
    localStorage.setItem("agro_demo_v2:database", "broken-original");
    localStorage.setItem("agro_demo_v2:legacy_backup", '{"original":"данные"}');
    localStorage.setItem(
      "agro_demo_v1:document_templates",
      "user-template-original",
    );
  });
  await page.reload();
  await expect(
    page.getByRole("button", { name: "Скачать исходную JSON-копию" }),
  ).toBeVisible();
  const downloaded = page.waitForEvent("download");
  await page
    .getByRole("button", { name: "Скачать исходную JSON-копию" })
    .click();
  expect(await readFile((await (await downloaded).path())!, "utf8")).toBe(
    '{"original":"данные"}',
  );
  await page
    .getByRole("button", { name: "Повторить загрузку", exact: true })
    .click();
  expect(
    await page.evaluate(() => localStorage.getItem("agro_demo_v2:database")),
  ).toBe("broken-original");
  expect(
    await page.evaluate(() =>
      localStorage.getItem("agro_demo_v1:document_templates"),
    ),
  ).toBe("user-template-original");
});
test("first no-season state offers creation and becomes usable", async ({
  page,
}) => {
  await login(page);
  await page.evaluate(() => {
    const snapshot = JSON.parse(localStorage.getItem("agro_demo_v2:database")!);
    snapshot.seasons = [];
    snapshot.fields = [];
    snapshot.plantings = [];
    snapshot.operations = [];
    snapshot.harvests = [];
    localStorage.setItem("agro_demo_v2:database", JSON.stringify(snapshot));
  });
  await page.reload();
  await page
    .getByRole("link", { name: "создайте первый сезон в справочниках" })
    .click();
  await page
    .locator("section")
    .filter({ has: page.getByRole("heading", { name: "Сезоны", exact: true }) })
    .getByRole("button", { name: "Добавить", exact: true })
    .click();
  await page.getByLabel("Название сезона").fill("Первый сезон");
  await page.getByLabel("Начало сезона").fill("2030-09-01");
  await page.getByLabel("Конец сезона").fill("2031-08-31");
  await page.getByRole("button", { name: "Сохранить", exact: true }).click();
  await expect(page.getByTestId("season-select")).toBeEnabled();
  await expect(page.getByTestId("season-select")).toContainText("Первый сезон");
});
test("mobile field form and season selector fit a 375px viewport", async ({
  page,
}) => {
  await login(page);
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("./#/fields");
  await page.getByRole("button", { name: "Создать поле", exact: true }).click();
  await expect(page.getByLabel("Граница поля")).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBeTruthy();
});

test("demo XML explains server requirement without exchange network calls and mobile link works", async ({page}) => {
  await login(page);
  const requests:string[] = [];
  page.on('request',r => {if (/data-exchange|localhost:3310|localhost:3001/.test(r.url())) requests.push(r.url());});
  await nav(page,'XML-обмен');
  await expect(page.getByTestId('xml-server-required')).toContainText('при подключённом сервере PostgreSQL');
  await expect(page.getByRole('button',{name:'Скачать XML',exact:true})).toHaveCount(0);
  await expect(page.getByLabel('Файл XML')).toHaveCount(0);
  await page.setViewportSize({width:375,height:812});
  await page.getByRole('button',{name:'Открыть меню',exact:true}).click();
  await page.getByRole('complementary',{name:'Мобильное меню'}).getByRole('link',{name:'XML-обмен',exact:true}).click();
  await expect(page.getByRole('heading',{name:'Обмен данными XML'})).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
  expect(requests).toEqual([]);
});

test('demo OLAP is explicitly server-only without analytics or XML requests', async ({page}) => {
  await login(page);
  const requests:string[] = [];
  page.on('request',r => {if (/\/analytics\/|\/data-exchange\/|localhost:3310|localhost:3001/.test(r.url())) requests.push(r.url());});
  await nav(page,'Отчёты');
  await page.getByRole('tab',{name:'Анализ урожайности',exact:true}).click();
  await expect(page.getByTestId('analytics-server-required')).toContainText('при подключённом сервере PostgreSQL');
  await expect(page.getByTestId('analytics-server-required')).toContainText('Оперативный отчёт');
  await expect(page.getByRole('button',{name:'Обновить данные',exact:true})).toHaveCount(0);
  for(const width of [375,768,1280]) {
    await page.setViewportSize({width,height:900});
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
  }
  expect(requests).toEqual([]);
});
