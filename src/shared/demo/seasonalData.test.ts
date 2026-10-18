import { webcrypto } from "crypto";
import { demoRequest } from "./api";
import { readDemoSnapshot } from "./storage";
import type { Field } from "../../entities/field/types";
import type { Operation } from "../../entities/operation/types";
import type { Harvest } from "../../entities/harvest/types";
import type { Season } from "../../entities/season/types";
import type { Planting } from "../../entities/planting/types";
import type { DashboardData } from "../api/dashboard";
import type { ReportsData } from "../api/reports";
const write = <T>(path: string, data: unknown, method = "POST") =>
  demoRequest<T>(path, { method, body: JSON.stringify(data) });
// CRA's Jest environment omits Web Crypto; use Node's real implementation.
const originalCrypto = Object.getOwnPropertyDescriptor(globalThis, "crypto");
beforeAll(() =>
  Object.defineProperty(globalThis, "crypto", {
    value: webcrypto,
    configurable: true,
  }),
);
afterAll(() => {
  if (originalCrypto)
    Object.defineProperty(globalThis, "crypto", originalCrypto);
  else Reflect.deleteProperty(globalThis, "crypto");
});
beforeEach(() => localStorage.clear());
async function setup() {
  const field = await write<Field>("/fields", { name: "Новое поле", area: 10 });
  const season = await write<Season>("/seasons", {
    name: "Озимый сезон",
    dateStart: "2027-09-01",
    dateEnd: "2028-08-31",
  });
  const planting = await write<Planting>("/plantings", {
    fieldId: field.id,
    seasonId: season.id,
    cropId: "crp1",
    area: 10,
  });
  return { field, season, planting };
}
test("core CRUD persists and missing seasonal planting projects null crop", async () => {
  const { field, season, planting } = await setup();
  const empty = await demoRequest<Field>(
    `/fields/field1?seasonId=${season.id}`,
  );
  expect(empty.currentCrop).toBeNull();
  expect(empty.planting).toBeNull();
  const h = await write<Harvest>("/harvests", {
    plantingId: planting.id,
    date: "2028-07-01",
    grossHarvest: 2,
    harvestedArea: 1,
  });
  expect(h.yield).toBe(20);
  expect(h.seasonId).toBe(season.id);
  await write(`/fields/${field.id}`, { name: "Переименовано" }, "PUT");
  expect(
    readDemoSnapshot().data?.fields.find((f) => f.id === field.id)?.name,
  ).toBe("Переименовано");
  await expect(
    demoRequest(`/seasons/${season.id}`, { method: "DELETE" }),
  ).rejects.toMatchObject({ status: 409 });
  await demoRequest(`/harvests/${h.id}`, { method: "DELETE" });
  await demoRequest(`/plantings/${planting.id}`, { method: "DELETE" });
  await demoRequest(`/seasons/${season.id}`, { method: "DELETE" });
  await demoRequest(`/fields/${field.id}`, { method: "DELETE" });
  expect(readDemoSnapshot().data?.fields.some((f) => f.id === field.id)).toBe(
    false,
  );
});
test("weighted yield, absent vs zero, seasonal history and completion metrics", async () => {
  const { field, season, planting } = await setup();
  let dash = await demoRequest<DashboardData>(
    `/dashboard?seasonId=${season.id}`,
  );
  expect(dash.hasSeasonHarvestData).toBe(false);
  expect(dash.seasonHarvest).toBe(0);
  expect(dash.harvestForecast).toBeGreaterThan(0);
  expect(dash.areaTrend).toBeNull();
  await write("/harvests", {
    plantingId: planting.id,
    date: "2028-07-01",
    grossHarvest: 0,
    harvestedArea: 1,
  });
  dash = await demoRequest(`/dashboard?seasonId=${season.id}`);
  expect(dash.hasSeasonHarvestData).toBe(true);
  expect(dash.seasonHarvest).toBe(0);
  await write("/harvests", {
    plantingId: planting.id,
    date: "2028-07-02",
    grossHarvest: 9,
    harvestedArea: 3,
  });
  const report = await demoRequest<ReportsData>(
    `/reports?scope=field&fieldId=${field.id}&seasonId=${season.id}`,
  );
  expect(report.insights.join(" ")).toContain("22.5 ц/га");
  expect(report.yieldByYear).toEqual({ "2028": 9 });
  await write("/operations", {
    plantingId: planting.id,
    type: "Посев",
    plannedDate: "2027-09-02",
    calendarStatus: "В процессе",
  });
  dash = await demoRequest(`/dashboard?seasonId=${season.id}`);
  expect(dash.completedOps).toBe(0);
});
test("SQL domain rules reject dates, areas, immutable history, bad DTOs and referenced deletion atomically", async () => {
  const { field, season, planting } = await setup();
  const h = await write<Harvest>("/harvests", {
    plantingId: planting.id,
    date: "2028-07-01",
    grossHarvest: 0,
    harvestedArea: 6,
  });
  for (const [path, data] of [
    [`/fields/${field.id}`, { area: 9 }],
    [`/plantings/${planting.id}`, { area: 5 }],
    [`/plantings/${planting.id}`, { cropId: "crp2" }],
    [`/plantings/${planting.id}`, { seasonId: "demo-season-2026" }],
    [`/harvests/${h.id}`, { plantingId: "other" }],
    [`/seasons/${season.id}`, { dateEnd: "2028-06-01" }],
  ] as const)
    await expect(write(path, data, "PUT")).rejects.toMatchObject({
      status: 422,
    });
  await expect(
    write("/harvests", {
      plantingId: planting.id,
      date: "2028-07-02",
      grossHarvest: 1,
      harvestedArea: 5,
    }),
  ).rejects.toMatchObject({ status: 422 });
  await expect(
    write("/operations", {
      plantingId: planting.id,
      type: "Посев",
      plannedDate: "2026-01-01",
    }),
  ).rejects.toMatchObject({ status: 422 });
  await expect(
    write("/fields", { name: "Bad", area: "10" }),
  ).rejects.toMatchObject({ status: 400 });
  await expect(
    write("/fields", { name: "Bad", area: 10, unknown: true }),
  ).rejects.toMatchObject({ status: 400 });
});
test("operation DTO uses whole actual or planned time set and sorted equipment, preserving legacy create", async () => {
  const { planting } = await setup();
  const op = await write<Operation>("/operations", {
    plantingId: planting.id,
    type: "Посев",
    plannedDate: "2027-09-02",
    plannedTimeStart: "08:00",
    plannedTimeEnd: "09:00",
    actualDate: "2027-09-03",
    calendarStatus: "В процессе",
    equipmentIds: ["eq7", "eq3"],
  });
  expect(op.date).toBe("2027-09-03");
  expect(op.timeStart).toBeNull();
  expect(op.timeEnd).toBeNull();
  expect(op.equipmentIds).toEqual(["eq3", "eq7"]);
  expect(op.equipmentId).toBeNull();
  expect(op.equipment).toBeNull();
  expect(op.status).toBe("Факт");
  const changed = await write<Operation>(
    `/operations/${op.id}/reschedule`,
    { date: "2027-09-04" },
    "PATCH",
  );
  expect(changed.plannedTimeStart).toBe("08:00");
  expect(changed.date).toBe("2027-09-03");
  await expect(
    write("/operations", {
      plantingId: planting.id,
      type: "Посев",
      plannedDate: "2027-09-02",
      calendarStatus: "Выполнено",
    }),
  ).rejects.toMatchObject({ status: 422 });
  await expect(
    write("/operations", {
      fieldId: "field1",
      type: "Посев",
      date: "2027-09-02",
    }),
  ).rejects.toMatchObject({ status: 422 });
});

test("invalid DTO scalars, real ISO dates and duplicated equipment are rejected as 400", async () => {
  const { planting } = await setup();
  for (const patch of [
    { plannedDate: "2028-99-99" },
    { plannedDate: "2028-02-30" },
    { calendarStatus: ["Выполнено"], actualDate: "2028-01-01" },
    { equipmentIds: ["eq3", "eq3"] },
  ]) {
    await expect(
      write("/operations", {
        plantingId: planting.id,
        type: "Посев",
        plannedDate: "2028-01-01",
        ...patch,
      }),
    ).rejects.toMatchObject({ status: 400 });
  }
});

test("reports sum mass before rounding and require a valid explicit season", async () => {
  const { planting, season } = await setup();
  for (const day of ["01", "02"])
    await write("/harvests", {
      plantingId: planting.id,
      date: `2028-07-${day}`,
      grossHarvest: 0.04,
      harvestedArea: 1,
    });
  const report = await demoRequest<ReportsData>(
    `/reports?seasonId=${season.id}`,
  );
  expect(report.yieldByYear).toEqual({ "2028": 0.1 });
  await expect(demoRequest("/reports?seasonId=missing")).rejects.toMatchObject({
    status: 404,
  });
});

test("crops and equipment CRUD, unique constraints, immutable history and FK deletion", async () => {
  const crop = await write<{ id: string }>("/crops", {
    name: "Ячмень",
    code: "BARLEY",
    vegetationPeriod: 100,
    plannedYield: 0,
  });
  await expect(
    write("/crops", { name: "Ячмень", code: "OTHER", vegetationPeriod: 100 }),
  ).rejects.toMatchObject({ status: 409 });
  await write(`/crops/${crop.id}`, { plannedYield: 12.12345 }, "PUT");
  expect(await demoRequest(`/crops/${crop.id}`)).toMatchObject({
    plannedYield: 12.1235,
  });
  const eq = await write<{ id: string }>("/equipment", {
    name: "Трактор",
    type: "Трактор",
    model: "Т1",
    regNumber: "A1",
  });
  expect(typeof eq.id).toBe("string");
  await expect(
    write("/equipment", {
      name: "Другой",
      type: "Трактор",
      model: "Т2",
      regNumber: "A1",
    }),
  ).rejects.toMatchObject({ status: 409 });
  await write(`/equipment/${eq.id}`, { model: "Т3" }, "PUT");
  await demoRequest(`/equipment/${eq.id}`, { method: "DELETE" });
  await demoRequest(`/crops/${crop.id}`, { method: "DELETE" });
  for (const path of [
    "/equipment/eq3",
    "/crops/crp1",
    "/fields/field1",
    "/seasons/demo-season-2025",
  ])
    await expect(demoRequest(path, { method: "DELETE" })).rejects.toMatchObject(
      { status: 409 },
    );
});

test("default season tie uses id ASC, legacy create remains supported, historical reads keep crop", async () => {
  const legacy = await write<Operation>("/operations", {
    fieldId: "field1",
    type: "Посев",
    date: "2026-01-01",
  });
  expect(legacy.plantingId).toBe("demo-planting-2026-field1");
  expect(legacy.equipmentId).toBeNull();
  const first = await write<Season>("/seasons", {
    name: "A",
    dateStart: "2029-01-01",
    dateEnd: "2029-12-31",
  });
  const second = await write<Season>("/seasons", {
    name: "B",
    dateStart: "2029-01-01",
    dateEnd: "2029-12-31",
  });
  const fields = await demoRequest<Field[]>("/fields");
  expect(fields[0].seasonId).toBe([first.id, second.id].sort()[0]);
  expect(fields[0].currentCrop).toBeNull();
  expect(await demoRequest(`/operations/${legacy.id}`)).toMatchObject({
    cropId: "crp1",
    seasonId: "demo-season-2026",
  });
  expect(await demoRequest("/operations")).toEqual([]);
});

test("operation delete releases references, plan/actual time rules apply atomically", async () => {
  const { planting } = await setup();
  for (const patch of [
    { plannedTimeStart: "08:00" },
    { plannedTimeStart: "09:00", plannedTimeEnd: "08:00" },
    { actualTimeEnd: "09:00" },
  ])
    await expect(
      write("/operations", {
        plantingId: planting.id,
        type: "Посев",
        plannedDate: "2028-01-01",
        ...patch,
      }),
    ).rejects.toMatchObject({ status: 422 });
  const op = await write<Operation>("/operations", {
    plantingId: planting.id,
    type: "Посев",
    plannedDate: "2028-01-01",
    equipmentIds: ["eq3"],
  });
  expect(op.equipmentId).toBe("eq3");
  expect(op.equipment?.id).toBe("eq3");
  await expect(
    demoRequest(`/plantings/${planting.id}`, { method: "DELETE" }),
  ).rejects.toMatchObject({ status: 409 });
  await demoRequest(`/operations/${op.id}`, { method: "DELETE" });
  await write(`/plantings/${planting.id}`, { cropId: "crp2" }, "PUT");
  expect(await demoRequest(`/plantings/${planting.id}`)).toMatchObject({
    cropId: "crp2",
  });
});

test("DOCX async resolver uses seasonal historical crops, full sorted technique and one row per operation", async () => {
  const { resolveDemoDocumentData } = await import("./documents");
  const { planting, season } = await setup();
  const op = await write<Operation>("/operations", {
    plantingId: planting.id,
    type: "Посев",
    plannedDate: "2027-09-02",
    calendarStatus: "Выполнено",
    actualDate: "2027-09-03",
    equipmentIds: ["eq7", "eq3"],
  });
  const result = await resolveDemoDocumentData(
    { name: "Реестр", type: "registry_document" },
    {
      templateId: "t",
      mode: "by_period",
      dateFrom: "2027-09-01",
      dateTo: "2028-08-31",
      seasonId: season.id,
    },
  );
  expect(result.operations_count).toBe("1");
  expect("items" in result && result.items).toEqual([
    expect.objectContaining({
      item_operation_id: op.id,
      item_crop_name: "Пшеница озимая",
      item_equipment_name: "Amazone UX; Amazone ZA-TS",
    }),
  ]);
  await write("/seasons", {
    name: "Будущий",
    dateStart: "2030-01-01",
    dateEnd: "2030-12-31",
  });
  const single = await resolveDemoDocumentData(
    { name: "Акт", type: "single_document" },
    { templateId: "t", mode: "by_operation", operationId: op.id },
  );
  expect(single).toMatchObject({
    operation_id: op.id,
    crop_name: "Пшеница озимая",
    equipment_name: "Amazone UX; Amazone ZA-TS",
  });
  await expect(
    resolveDemoDocumentData(
      { name: "Акт", type: "single_document" },
      {
        templateId: "t",
        mode: "by_operation",
        operationId: op.id,
        seasonId: "demo-season-2026",
      },
    ),
  ).rejects.toMatchObject({ status: 404 });
});

test("seed is not replaced by backend h3 and absent seasonal crop is present as null in reports", async () => {
  expect(await demoRequest("/harvests/h3")).toMatchObject({
    fieldId: "field2",
    cropId: "crp2",
    grossHarvest: 261.8,
    harvestedArea: 85,
    yield: 30.8,
  });
  const { season } = await setup();
  const report = await demoRequest<ReportsData>(
    `/reports?seasonId=${season.id}`,
  );
  expect(report.byField.find((f) => f.id === "field1")?.crop).toBeNull();
  expect(report.totals.fields).toBe(11);
  expect(report.filters.seasonId).toBe(season.id);
});

test("real browser DOCX generation renders two equipment names once and preserves uploaded templates", async () => {
  const { readFileSync } = await import("fs");
  const PizZip = (await import("pizzip")).default;
  const docs = await import("./documents");
  const { planting, season } = await setup();
  const op = await write<Operation>("/operations", {
    plantingId: planting.id,
    type: "Посев",
    plannedDate: "2027-09-02",
    calendarStatus: "Выполнено",
    actualDate: "2027-09-03",
    equipmentIds: ["eq7", "eq3"],
  });
  const fileName = "reestr-vypolnennykh-rabot-za-period.docx";
  const bytes = readFileSync(`public/demo-document-templates/${fileName}`);
  const template = await docs.createDemoDocumentTemplate({
    name: "Пользовательский реестр",
    type: "registry_document",
    templateFileName: fileName,
    templateContentBase64: bytes.toString("base64"),
  });
  const oldFetch = global.fetch;
  global.fetch = jest.fn(async (url) => ({
    ok: true,
    blob: async () => new Blob([readFileSync(`public${String(url)}`)]),
  })) as unknown as typeof fetch;
  try {
    const output = await docs.generateDemoDocument({
      templateId: template.id,
      mode: "by_period",
      dateFrom: "2027-09-01",
      dateTo: "2028-08-31",
      seasonId: season.id,
    });
    const buffer = await new Promise<ArrayBuffer>((resolve) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result as ArrayBuffer);
      reader.readAsArrayBuffer(output);
    });
    const xml = new PizZip(buffer).file("word/document.xml")!.asText();
    expect(xml).toContain("Amazone UX; Amazone ZA-TS");
    expect(xml.split("Amazone UX; Amazone ZA-TS")).toHaveLength(2);
    expect(xml).toContain("Пшеница озимая");
    expect(xml).not.toContain("[item_");
    expect(localStorage.getItem("agro_demo_v1:document_templates")).toContain(
      template.id,
    );
    expect(op.equipmentList).toHaveLength(2);
  } finally {
    global.fetch = oldFetch;
  }
});

test("harvest and season updates persist and yield keeps calculated precision", async () => {
  const { planting, season } = await setup();
  const h = await write<Harvest>("/harvests", {
    plantingId: planting.id,
    date: "2028-07-01",
    grossHarvest: 1,
    harvestedArea: 3,
  });
  expect(h.yield).toBe(10 / 3);
  await write(
    `/harvests/${h.id}`,
    { grossHarvest: 2, grainQuality: "2 класс" },
    "PUT",
  );
  expect(await demoRequest(`/harvests/${h.id}`)).toMatchObject({
    grossHarvest: 2,
    yield: 20 / 3,
    grainQuality: "2 класс",
  });
  await write(
    `/seasons/${season.id}`,
    { name: "Переименованный сезон" },
    "PUT",
  );
  expect(await demoRequest(`/seasons/${season.id}`)).toMatchObject({
    name: "Переименованный сезон",
  });
});

test("no seasons means empty seasonal lists but physical catalogue and report totals remain", async () => {
  const { mutateDemoSnapshot } = await import("./storage");
  mutateDemoSnapshot((d) => {
    d.operations = [];
    d.harvests = [];
    d.plantings = [];
    d.seasons = [];
  });
  for (const path of ["/fields", "/plantings", "/operations", "/harvests"])
    expect(await demoRequest(path)).toEqual([]);
  expect(await demoRequest("/fields/catalog")).toHaveLength(10);
  const dash = await demoRequest<DashboardData>("/dashboard");
  expect(dash.activeFields).toBe(0);
  expect(dash.hasSeasonHarvestData).toBe(false);
  const report = await demoRequest<ReportsData>("/reports");
  expect(report.totals.fields).toBe(10);
  expect(report.filters.seasonId).toBeNull();
});

test("new entity IDs are UUIDs and deleted entity URLs never address replacements", async () => {
  const first = await write<Field>("/fields", { name: "Первое", area: 1 });
  await demoRequest(`/fields/${first.id}`, { method: "DELETE" });
  const replacement = await write<Field>("/fields", {
    name: "Другое",
    area: 1,
  });
  expect(replacement.id).not.toBe(first.id);
  const uuidV4 =
    /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
  expect(first.id).toMatch(uuidV4);
  expect(replacement.id).toMatch(uuidV4);
  await expect(demoRequest(`/fields/${first.id}`)).rejects.toMatchObject({
    status: 404,
  });
  expect(await demoRequest(`/fields/${replacement.id}`)).toMatchObject({
    name: "Другое",
  });
  // Migration and reads preserve legacy identities independently of new UUIDs.
  expect(await demoRequest("/fields/field1")).toMatchObject({ id: "field1" });
  expect(await demoRequest("/operations/op1")).toMatchObject({ id: "op1" });
});

test("UUID generation also works with secure random bytes when randomUUID is unavailable", async () => {
  Object.defineProperty(globalThis, "crypto", {
    value: { getRandomValues: webcrypto.getRandomValues.bind(webcrypto) },
    configurable: true,
  });
  try {
    const field = await write<Field>("/fields", {
      name: "Совместимый UUID",
      area: 1,
    });
    expect(field.id).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
    );
  } finally {
    Object.defineProperty(globalThis, "crypto", {
      value: webcrypto,
      configurable: true,
    });
  }
});
