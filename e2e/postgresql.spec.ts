import { test, expect } from "playwright/test";
import { coreFlow, guestCheck, nav } from "./coreFlow";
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
