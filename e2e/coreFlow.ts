import { expect, type Page, type Locator } from "playwright/test";
import PizZip from "pizzip";
import { readFile } from "node:fs/promises";

export async function login(page: Page, role = "agronomist") {
  await page.goto("./");
  if (role === "guest")
    await page.getByRole("button", { name: "Войти под гостем" }).click();
  else {
    await page.getByLabel("Логин", { exact: true }).fill(role);
    await page.getByLabel("Пароль", { exact: true }).fill(role);
    await page.getByRole("button", { name: "Войти", exact: true }).click();
  }
  await expect(page.getByTestId("season-select")).toBeVisible();
}
const SUB_NAV_PARENT: Record<string, { parent: string; sub: string }> = {
  Поля: { parent: "Поля", sub: "Список" },
  Список: { parent: "Поля", sub: "Список" },
  Карта: { parent: "Поля", sub: "Карта" },
  Работы: { parent: "Работы", sub: "Календарь" },
  Календарь: { parent: "Работы", sub: "Календарь" },
  Журнал: { parent: "Работы", sub: "Журнал" },
  Отчёты: { parent: "Отчёты", sub: "Оперативный отчёт" },
  "Оперативный отчёт": { parent: "Отчёты", sub: "Оперативный отчёт" },
  "Анализ урожайности": { parent: "Отчёты", sub: "Анализ урожайности" },
  Данные: { parent: "Данные", sub: "Справочники" },
  Справочники: { parent: "Данные", sub: "Справочники" },
  "XML-обмен": { parent: "Данные", sub: "XML-обмен" },
};

export async function nav(page: Page, name: string) {
  const mainNav = page.getByRole("navigation", { name: "Основная навигация" });
  const entry = SUB_NAV_PARENT[name];
  if (entry) {
    await mainNav.getByRole("button", { name: entry.parent, exact: true }).click();
    await mainNav.getByRole("link", { name: new RegExp(entry.sub) }).click();
    return;
  }
  await mainNav.getByRole("link", { name, exact: true }).click();
}
export async function selectSeason(page: Page, name: string) {
  const option = page
    .getByTestId("season-select")
    .locator("option")
    .filter({ hasText: name });
  await expect(option).toHaveCount(1);
  await page
    .getByTestId("season-select")
    .selectOption((await option.getAttribute("value"))!);
}
function section(page: Page, name: string) {
  return page
    .locator("section")
    .filter({ has: page.getByRole("heading", { name, exact: true }) });
}
async function save(page: Page, name = "Сохранить") {
  await page
    .getByRole("dialog")
    .getByRole("button", { name, exact: true })
    .click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
}
async function remove(page: Page, button: Locator) {
  await button.click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Удалить", exact: true })
    .click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
}
async function addSeason(page: Page, name: string, start: string, end: string) {
  await section(page, "Сезоны")
    .getByRole("button", { name: "Добавить", exact: true })
    .click();
  await page.getByLabel("Название сезона").fill(name);
  await page.getByLabel("Начало сезона").fill(start);
  await page.getByLabel("Конец сезона").fill(end);
  await save(page);
}
async function addCrop(page: Page, name: string, code: string) {
  await section(page, "Культуры")
    .getByRole("button", { name: "Добавить", exact: true })
    .click();
  await page.getByLabel("Название культуры").fill(name);
  await page.getByLabel("Код культуры").fill(code);
  await page.getByLabel("Вегетация, дней").fill("100");
  await save(page);
}
async function addEquipment(page: Page, name: string, model: string) {
  await section(page, "Техника")
    .getByRole("button", { name: "Добавить", exact: true })
    .click();
  await page.getByLabel("Название техники").fill(name);
  await page.getByLabel("Тип техники").fill("Трактор");
  await page.getByLabel("Модель", { exact: true }).fill(model);
  await save(page);
}
async function createField(page: Page, name: string) {
  await nav(page, "Поля");
  await page.getByRole("button", { name: "Создать поле", exact: true }).click();
  await page.getByLabel("Название поля").fill(name);
  await page.getByLabel("Площадь, га", { exact: true }).fill("10");
  await page
    .getByLabel("Граница поля")
    .fill("46.26 39.53\n46.26 39.54\n46.27 39.54");
  await save(page);
  const card = page
    .locator('[data-testid^="field-card-"]')
    .filter({ hasText: name });
  await card.getByRole("button", { name: "Подробнее →" }).click();
  await expect(page.getByRole("heading", { name, exact: true })).toBeVisible();
  return decodeURIComponent(page.url().split("/fields/")[1]);
}
async function planting(page: Page, cropName: string, area = "10") {
  await page
    .getByRole("button", { name: "Добавить посев", exact: true })
    .click();
  await page
    .getByLabel("Культура", { exact: true })
    .selectOption({ label: cropName });
  await page.getByLabel("Площадь посева, га").fill(area);
  await save(page);
}
async function customSelect(page: Page, id: string, text: string) {
  await page.locator("#" + id).click();
  await page.getByRole("option").filter({ hasText: text }).click();
}
export async function documentCheck(page: Page) {
  await nav(page, "Документы");
  const file = "reestr-vypolnennykh-rabot-za-period.docx";
  await page.getByLabel("Название шаблона").fill("C09 Реестр за период");
  await customSelect(page, "document-template-type", "Реестр");
  await page
    .locator("#document-template-file")
    .setInputFiles("public/demo-document-templates/" + file);
  await page
    .getByRole("button", { name: "Сохранить шаблон", exact: true })
    .click();
  await expect(page.getByLabel("Название шаблона")).toHaveValue("");
  await customSelect(
    page,
    "document-generate-template",
    "C09 Реестр за период",
  );
  await page.getByLabel("Период с").fill("2032-07-01");
  await page.getByLabel("Период по").fill("2032-07-31");
  const downloaded = page.waitForEvent("download");
  await page.getByRole("button", { name: "Сформировать и скачать" }).click();
  const download = await downloaded;
  const xml = new PizZip(await readFile((await download.path())!))
    .file("word/document.xml")!
    .asText();
  expect(xml).toContain("Приёмка трактор");
  expect(xml).toContain("Приёмка сеялка");
  expect(xml.split("Поле C09").length - 1).toBe(1); // two machines must not duplicate an operation row
  expect(xml).not.toContain("[item_");
  // Single-document generation also uses the explicit selected season and complete equipment list.
  await page.getByLabel("Название шаблона").fill("C09 Акт");
  await customSelect(page, "document-template-type", "Одиночный");
  await page
    .locator("#document-template-file")
    .setInputFiles(
      "public/demo-document-templates/vnutrenniy-akt-vypolneniya-polevoy-operacii.docx",
    );
  await page
    .getByRole("button", { name: "Сохранить шаблон", exact: true })
    .click();
  await expect(page.getByLabel("Название шаблона")).toHaveValue("");
  await customSelect(page, "document-generate-template", "C09 Акт");
  const single = page.waitForEvent("download");
  await page.getByRole("button", { name: "Сформировать и скачать" }).click();
  const singleXml = new PizZip(await readFile((await (await single).path())!))
    .file("word/document.xml")!
    .asText();
  expect(singleXml).toContain("Приёмка трактор");
  expect(singleXml).toContain("Приёмка сеялка");
  expect(singleXml).toContain("Поле C09");
  // Remove only templates uploaded by this owned PostgreSQL fixture before restarting its worker.
  if (process.env.AGRO_E2E_MODE === "postgresql") {
    await page
      .locator('button[aria-controls="document-templates-list"]')
      .click();
    for (const name of ["C09 Акт", "C09 Реестр за период"]) {
      const row = page
        .locator("article")
        .filter({ has: page.getByRole("heading", { name, exact: true }) });
      await row.getByRole("button", { name: "Удалить", exact: true }).click();
      await expect(row).toHaveCount(0);
    }
  }
}
export async function coreFlow(page: Page) {
  await login(page);
  await nav(page, "Справочники");
  await addSeason(page, "Приёмка 2031", "2030-09-01", "2031-08-31");
  await addSeason(page, "Приёмка 2032", "2031-09-01", "2032-08-31");
  await selectSeason(page, "Приёмка 2032");
  const seasonId = await page.getByTestId("season-select").inputValue();
  // Full CRUD of unused reference entries, including clearing the selected deleted season.
  await addSeason(page, "Удаляемый сезон", "2033-01-01", "2033-12-31");
  await selectSeason(page, "Удаляемый сезон");
  const seasonRow = section(page, "Сезоны")
    .locator("li")
    .filter({ hasText: "Удаляемый сезон" });
  await seasonRow
    .getByRole("button", { name: "Изменить", exact: true })
    .click();
  await page.getByLabel("Название сезона").fill("Удаляемый сезон изменён");
  await save(page);
  await remove(
    page,
    section(page, "Сезоны")
      .locator("li")
      .filter({ hasText: "Удаляемый сезон изменён" })
      .getByRole("button", { name: "Удалить", exact: true }),
  );
  await expect(page.getByTestId("season-select")).not.toContainText(
    "Удаляемый сезон",
  );
  await selectSeason(page, "Приёмка 2032");
  await addCrop(page, "Приёмка Гречиха", "C09");
  const cropRow = section(page, "Культуры")
    .locator("li")
    .filter({ hasText: "Приёмка Гречиха" });
  await cropRow.getByRole("button", { name: "Изменить", exact: true }).click();
  await page.getByLabel("Плановая урожайность, ц/га").fill("35");
  await save(page);
  await addCrop(page, "Удаляемая культура", "C09DEL");
  await remove(
    page,
    section(page, "Культуры")
      .locator("li")
      .filter({ hasText: "Удаляемая культура" })
      .getByRole("button", { name: "Удалить", exact: true }),
  );
  await addEquipment(page, "Приёмка трактор", "T-C09");
  await addEquipment(page, "Приёмка сеялка", "S-C09");
  const machine = section(page, "Техника")
    .locator("li")
    .filter({ hasText: "Приёмка трактор" });
  await machine.getByRole("button", { name: "Изменить", exact: true }).click();
  await page.getByLabel("Регистрационный номер").fill("C09-1");
  await save(page);
  await addEquipment(page, "Удаляемая техника", "DEL");
  await remove(
    page,
    section(page, "Техника")
      .locator("li")
      .filter({ hasText: "Удаляемая техника" })
      .getByRole("button", { name: "Удалить", exact: true }),
  );
  const fieldId = await createField(page, "Поле C09");
  await page
    .getByRole("button", { name: "Редактировать", exact: true })
    .click();
  await page.getByLabel("Кадастровый номер").fill("C09:01");
  await save(page);
  await planting(page, "Приёмка Гречиха");
  await page
    .getByRole("button", { name: "Изменить посев", exact: true })
    .click();
  await page.getByLabel("Площадь посева, га").fill("999");
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Сохранить", exact: true })
    .click();
  await expect(page.getByTestId("error-message")).toBeVisible();
  await expect(page.getByLabel("Площадь посева, га")).toHaveValue("999");
  await page.getByLabel("Площадь посева, га").fill("10");
  await save(page);
  // Foreign-key deletion errors are actionable and keep the dialog open.
  await page.getByRole("button", { name: "Удалить поле", exact: true }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Удалить", exact: true })
    .click();
  await expect(page.getByTestId("error-message")).toBeVisible();
  await page.getByRole("button", { name: "Отмена", exact: true }).click();
  await nav(page, "Журнал");
  await page.getByRole("button", { name: "Новая задача", exact: true }).click();
  await page
    .getByLabel("Посев (поле и культура)")
    .selectOption({ label: "Поле C09 · Приёмка Гречиха · 10 га" });
  await page.getByLabel("Плановая дата").fill("2032-07-01");
  await page.getByLabel("Приёмка трактор · T-C09").check();
  await page.getByLabel("Приёмка сеялка · S-C09").check();
  await save(page, "Создать");
  let operation = page
    .locator('[data-testid^="operation-"]')
    .filter({ hasText: "Поле C09" });
  await expect(operation).toContainText("Приёмка трактор");
  await expect(operation).toContainText("Приёмка сеялка");
  const operationId = (await operation.getAttribute("data-testid"))!.slice(
    "operation-".length,
  );
  await operation
    .getByRole("button", { name: "Изменить операцию", exact: true })
    .click();
  await page.getByLabel("Описание", { exact: true }).fill("Проверка C09");
  await save(page);
  await operation
    .getByRole("button", { name: "Перенести", exact: true })
    .click();
  await page.getByLabel("Новая дата").fill("2032-07-02");
  await save(page, "Перенести");
  await expect(operation).toContainText("2032-07-02");
  // Calendar completion entry point must require actual input, not copy the plan date.
  await nav(page, "Календарь");
  await page
    .locator("aside")
    .getByRole("button")
    .filter({ hasText: "Поле C09" })
    .click();
  await page.getByRole("button", { name: "Начать", exact: true }).click();
  await nav(page, "Журнал");
  await operation.getByRole("button", { name: "Изменить операцию", exact: true }).click();
  await page.getByLabel("Плановое начало").fill("09:00");
  await page.getByLabel("Плановый конец").fill("10:00");
  await page.getByLabel("Фактическая дата").fill("2032-07-03");
  await page.getByLabel("Фактическое начало").fill("11:00");
  await page.getByLabel("Фактический конец").fill("12:00");
  await save(page);
  await operation.getByRole("button", { name: "Изменить операцию", exact: true }).click();
  await expect(page.getByLabel("Фактическая дата")).toHaveValue("2032-07-03");
  await expect(page.getByLabel("Фактическое начало")).toHaveValue(/^11:00(?::00)?$/);
  await expect(page.getByLabel("Фактический конец")).toHaveValue(/^12:00(?::00)?$/);
  await save(page); // unchanged in-progress save must retain the entire actual set
  await page.getByRole("button", { name: "Выйти из системы", exact: true }).click();
  await login(page, "guest");
  await selectSeason(page, "Приёмка 2032");
  await nav(page, "Журнал");
  await expect(operation).toContainText(/План: 2032-07-02 · 09:00(?::00)? — 10:00(?::00)?/);
  await expect(operation).toContainText(/Факт: 2032-07-03 · 11:00(?::00)? — 12:00(?::00)?/);
  await expect(operation.getByRole("button")).toHaveCount(0);
  await nav(page, "Календарь");
  await page.locator("aside").getByRole("button").filter({ hasText: "Поле C09" }).click();
  await expect(page.getByText(/^План: 2032-07-02 · 09:00(?::00)? — 10:00(?::00)?$/)).toBeVisible();
  await expect(page.getByText(/^Факт: 2032-07-03 · 11:00(?::00)? — 12:00(?::00)?$/)).toBeVisible();
  await expect(page.getByRole("button", { name: /Изменить операцию|Завершить|Перенести/ })).toHaveCount(0);
  await page.getByRole("button", { name: "Выйти из системы", exact: true }).click();
  await login(page);
  await selectSeason(page, "Приёмка 2032");
  await nav(page, "Журнал");
  await operation.getByRole("button", { name: "Изменить операцию", exact: true }).click();
  await page.getByLabel("Фактическая дата").fill("");
  await page.getByLabel("Фактическое начало").fill("");
  await page.getByLabel("Фактический конец").fill("");
  await save(page);
  await expect(operation).toContainText("Факт: дата не указана · начало не указано — конец не указан");
  await expect(operation).toContainText(/План: 2032-07-02 · 09:00(?::00)? — 10:00(?::00)?/);
  await nav(page, "Календарь");
  await page.locator("aside").getByRole("button").filter({ hasText: "Поле C09" }).click();
  await page.getByRole("button", { name: "Завершить", exact: true }).click();
  await expect(page.getByLabel("Фактическая дата")).toHaveValue("");
  await page.getByLabel("Фактическая дата").fill("2033-01-01");
  await page
    .getByRole("button", { name: "Завершить операцию", exact: true })
    .click();
  await expect(page.getByTestId("error-message")).toBeVisible();
  await expect(page.getByLabel("Фактическая дата")).toHaveValue("2033-01-01");
  await page.getByLabel("Фактическая дата").fill("2032-07-03");
  await save(page, "Завершить операцию");
  await nav(page, "Поля");
  await page
    .locator('[data-testid^="field-card-"]')
    .filter({ hasText: "Поле C09" })
    .getByRole("button", { name: "Подробнее →" })
    .click();
  await page
    .getByRole("button", { name: "Зарегистрировать сбор", exact: true })
    .click();
  await page.getByLabel("Дата сбора").fill("2032-07-04");
  await page.getByLabel("Масса, т").fill("20");
  await page.getByLabel("Убранная площадь, га").fill("10");
  await save(page);
  const harvest = page.locator('[data-testid^="harvest-"]');
  await expect(harvest).toContainText("20 ц/га");
  const harvestId = (await harvest.getAttribute("data-testid"))!.slice(
    "harvest-".length,
  );
  await harvest.getByRole("button", { name: "Изменить сбор" }).click();
  await page.getByLabel("Масса, т").fill("25");
  await save(page);
  await expect(harvest).toContainText("25 ц/га");
  // Historical crop remains distinct from the next season's crop.
  await selectSeason(page, "Приёмка 2031");
  await planting(page, "Пшеница озимая");
  await expect(
    page.getByText(/Пшеница озимая · 10 га · выбранный сезон/),
  ).toBeVisible();
  await selectSeason(page, "Приёмка 2032");
  await expect(
    page.getByText(/Приёмка Гречиха · 10 га · выбранный сезон/),
  ).toBeVisible();
  await expect(page.locator('[data-testid^="harvest-"]')).toContainText(
    "25 ц/га",
  );
  await nav(page, "Карта");
  await expect(page.locator(".leaflet-container")).toBeVisible();
  await expect(
    page.locator(".leaflet-overlay-pane path").first(),
  ).toBeVisible();
  await expect(page.getByText("Поле C09", { exact: true })).toBeVisible();
  await documentCheck(page);
  await nav(page, "Справочники");
  await section(page, "Культуры")
    .locator("li")
    .filter({ hasText: "Приёмка Гречиха" })
    .getByRole("button", { name: "Удалить", exact: true })
    .click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Удалить", exact: true })
    .click();
  await expect(page.getByTestId("error-message")).toBeVisible();
  await page.getByRole("button", { name: "Отмена", exact: true }).click();
  // Deletion roundtrip in dependency order on a second physical field.
  await createField(page, "Удаляемое поле C09");
  await planting(page, "Приёмка Гречиха");
  await page
    .getByRole("button", { name: "Зарегистрировать сбор", exact: true })
    .click();
  await page.getByLabel("Дата сбора").fill("2032-07-04");
  await page.getByLabel("Масса, т").fill("0");
  await page.getByLabel("Убранная площадь, га").fill("1");
  await save(page);
  await remove(
    page,
    page.getByRole("button", { name: "Удалить сбор", exact: true }),
  );
  await remove(
    page,
    page.getByRole("button", { name: "Удалить посев", exact: true }),
  );
  await remove(
    page,
    page.getByRole("button", { name: "Удалить поле", exact: true }),
  );
  // Operation deletion through journal, independent from completed operation retained for persistence.
  await nav(page, "Журнал");
  await page.getByRole("button", { name: "Новая задача", exact: true }).click();
  await page
    .getByLabel("Посев (поле и культура)")
    .selectOption({ label: "Поле C09 · Приёмка Гречиха · 10 га" });
  await page.getByLabel("Плановая дата").fill("2032-07-10");
  await save(page, "Создать");
  await remove(
    page,
    page
      .locator('[data-testid^="operation-"]')
      .filter({ hasText: "2032-07-10" })
      .getByRole("button", { name: "Удалить операцию", exact: true }),
  );
  return { fieldId, seasonId, operationId, harvestId };
}
export async function guestCheck(page: Page) {
  await login(page, "guest");
  await nav(page, "Справочники");
  await expect(
    page.getByRole("button", { name: "Добавить", exact: true }),
  ).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Удалить", exact: true }),
  ).toHaveCount(0);
  await nav(page, "Поля");
  await expect(
    page.getByRole("button", { name: "Создать поле", exact: true }),
  ).toHaveCount(0);
  await page.getByRole("button", { name: "Подробнее →" }).first().click();
  await expect(
    page.getByRole("button", { name: "Редактировать", exact: true }),
  ).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Зарегистрировать сбор", exact: true }),
  ).toHaveCount(0);
  await nav(page, "Журнал");
  await expect(
    page.getByRole("button", { name: "Новая задача", exact: true }),
  ).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Завершить", exact: true }),
  ).toHaveCount(0);
  await nav(page, "Документы");
  await expect(
    page.getByRole("button", { name: "Сохранить шаблон", exact: true }),
  ).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Удалить", exact: true }),
  ).toHaveCount(0);
}
