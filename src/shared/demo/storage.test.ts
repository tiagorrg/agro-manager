import {
  readDemoSnapshot,
  mutateDemoSnapshot,
  exportLegacyBackup,
  SNAPSHOT_KEY,
  BACKUP_KEY,
} from "./storage";
import { createDemoSeed, LEGACY_FIELDS, LEGACY_OPERATIONS } from "./seed";

beforeEach(() => {
  localStorage.clear();
  jest.restoreAllMocks();
});
const originalTemplates =
  '[{"id":"user-template","contentBase64":"user-docx"}]';

test("broken legacy JSON is retained for download", async () => {
  localStorage.setItem("agro_demo_v1:fields", "broken{");
  localStorage.setItem("agro_demo_v1:document_templates", originalTemplates);
  const result = readDemoSnapshot();
  expect(result.data).toBeNull();
  expect(result.legacyBackup).toBe("broken{");
  expect(result.error).not.toBeNull();
  expect(localStorage.getItem("agro_demo_v1:fields")).toBe("broken{");
  expect(localStorage.getItem(SNAPSHOT_KEY)).toBeNull();
  expect(localStorage.getItem("agro_demo_v1:document_templates")).toBe(
    originalTemplates,
  );
  const text = await new Promise<string>((resolve) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.readAsText(exportLegacyBackup());
  });
  expect(text).toBe("broken{");
});

test("valid legacy edits migrate independently, retaining exact originals and template keys", () => {
  const fields = JSON.parse(JSON.stringify(LEGACY_FIELDS));
  fields[0].name = "Моё поле";
  const raw = JSON.stringify(fields);
  localStorage.setItem("agro_demo_v1:fields", raw);
  localStorage.setItem(
    "agro_demo_v1:operations",
    JSON.stringify(LEGACY_OPERATIONS),
  );
  localStorage.setItem("agro_demo_v1:document_templates", originalTemplates);
  localStorage.setItem(
    "agro_demo_v1:hidden_default_document_templates",
    '["hidden"]',
  );
  const result = readDemoSnapshot();
  expect(result.error).toBeNull();
  expect(result.data?.fields[0].name).toBe("Моё поле");
  expect(result.data?.harvests.find((h) => h.id === "h3")?.grossHarvest).toBe(
    261.8,
  );
  expect(localStorage.getItem("agro_demo_v1:fields")).toBe(raw);
  expect(localStorage.getItem("agro_demo_v1:document_templates")).toBe(
    originalTemplates,
  );
  expect(
    localStorage.getItem("agro_demo_v1:hidden_default_document_templates"),
  ).toBe('["hidden"]');
  expect(JSON.parse(result.legacyBackup!)).toEqual({
    fields: raw,
    operations: JSON.stringify(LEGACY_OPERATIONS),
  });
});

test("conflicting crops stop migration without overwriting legacy", () => {
  const ops = JSON.parse(JSON.stringify(LEGACY_OPERATIONS));
  ops[0].cropId = "crp2";
  const raw = JSON.stringify(ops);
  localStorage.setItem("agro_demo_v1:operations", raw);
  expect(readDemoSnapshot().error).not.toBeNull();
  expect(localStorage.getItem("agro_demo_v1:operations")).toBe(raw);
  expect(localStorage.getItem(SNAPSHOT_KEY)).toBeNull();
});

test("quota failure is visible and prevents any new snapshot or lost legacy", () => {
  const raw = JSON.stringify(LEGACY_FIELDS);
  localStorage.setItem("agro_demo_v1:fields", raw);
  jest.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
    throw new DOMException("Full", "QuotaExceededError");
  });
  expect(readDemoSnapshot().error?.code).toBe("STORAGE_WRITE_FAILED");
  expect(localStorage.getItem(SNAPSHOT_KEY)).toBeNull();
  expect(localStorage.getItem("agro_demo_v1:fields")).toBe(raw);
});

test("single-key mutation rolls back on validation, quota and concurrent changes", () => {
  expect(readDemoSnapshot().error).toBeNull();
  const before = localStorage.getItem(SNAPSHOT_KEY);
  expect(() =>
    mutateDemoSnapshot((d) => {
      d.fields[0].area = 1;
    }),
  ).toThrow();
  expect(localStorage.getItem(SNAPSHOT_KEY)).toBe(before);
  expect(() =>
    mutateDemoSnapshot((d) => {
      localStorage.setItem(
        SNAPSHOT_KEY,
        JSON.stringify({ ...d, revision: 10 }),
      );
      d.fields[0].name = "lost";
    }),
  ).toThrow(/измен/);
  const concurrent = localStorage.getItem(SNAPSHOT_KEY);
  jest.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
    throw new Error("quota");
  });
  expect(() =>
    mutateDemoSnapshot((d) => {
      d.fields[0].name = "lost";
    }),
  ).toThrow();
  expect(localStorage.getItem(SNAPSHOT_KEY)).toBe(concurrent);
});

test("corrupt or unsupported v2 is surfaced without reset", () => {
  localStorage.setItem(SNAPSHOT_KEY, "{");
  expect(readDemoSnapshot().data).toBeNull();
  expect(localStorage.getItem(SNAPSHOT_KEY)).toBe("{");
  localStorage.setItem(
    SNAPSHOT_KEY,
    JSON.stringify({ ...createDemoSeed(), version: 3 }),
  );
  expect(readDemoSnapshot().error).not.toBeNull();
});

test("successful void callback persists exactly once and does not report an error after commit", () => {
  expect(() =>
    mutateDemoSnapshot((d) => {
      d.fields[0].name = "Сохранено";
    }),
  ).not.toThrow();
  expect(readDemoSnapshot().data?.fields[0].name).toBe("Сохранено");
});

test("backup precedes snapshot commit and a failed second write retains both originals", () => {
  const raw = JSON.stringify(LEGACY_FIELDS);
  localStorage.setItem("agro_demo_v1:fields", raw);
  const originalSet = Storage.prototype.setItem;
  const keys: string[] = [];
  jest.spyOn(Storage.prototype, "setItem").mockImplementation(function (
    this: Storage,
    key,
    value,
  ) {
    keys.push(key);
    if (key === SNAPSHOT_KEY) throw new Error("quota");
    originalSet.call(this, key, value);
  });
  const result = readDemoSnapshot();
  expect(result.data).toBeNull();
  expect(result.error?.code).toBe("STORAGE_WRITE_FAILED");
  expect(keys).toEqual(["agro_demo_v2:legacy_backup", SNAPSHOT_KEY]);
  expect(localStorage.getItem("agro_demo_v2:legacy_backup")).toBe(raw);
  expect(localStorage.getItem("agro_demo_v1:fields")).toBe(raw);
});

test("two malformed originals are exported with their exact strings and do not erase templates", async () => {
  localStorage.setItem("agro_demo_v1:fields", "broken{");
  localStorage.setItem("agro_demo_v1:operations", "[broken");
  const result = readDemoSnapshot();
  expect(JSON.parse(result.legacyBackup!)).toEqual({
    fields: "broken{",
    operations: "[broken",
  });
  expect(localStorage.getItem(SNAPSHOT_KEY)).toBeNull();
});

test("null legacy is corruption, missing legacy is a new independent demo seed", () => {
  expect(readDemoSnapshot().legacyBackup).toBeNull();
  expect(() => exportLegacyBackup()).toThrow(/отсутствуют/);
  localStorage.clear();
  localStorage.setItem("agro_demo_v1:fields", "null");
  expect(readDemoSnapshot().data).toBeNull();
  expect(readDemoSnapshot().legacyBackup).toBe("null");
});

test("user legacy operations retain their ID, dates, assignment and text", () => {
  const ops = [
    ...LEGACY_OPERATIONS,
    {
      id: "my-operation",
      fieldId: "field1",
      cropId: "crp1",
      type: "Посев",
      status: "План",
      calendarStatus: "Запланировано",
      date: "2026-09-01",
      timeStart: "07:00",
      timeEnd: "08:00",
      equipmentId: "eq6",
      description: "Пользовательская запись",
    },
  ];
  localStorage.setItem("agro_demo_v1:operations", JSON.stringify(ops));
  expect(
    readDemoSnapshot().data?.operations.find((o) => o.id === "my-operation"),
  ).toMatchObject({
    id: "my-operation",
    plannedDate: "2026-09-01",
    plannedTimeStart: "07:00",
    plannedTimeEnd: "08:00",
    equipmentIds: ["eq6"],
    description: "Пользовательская запись",
  });
});

test("autumn 2025 user operation belongs to the explicit winter legacy season 2026", () => {
  const ops = [
    ...LEGACY_OPERATIONS,
    {
      id: "winter-user",
      fieldId: "field1",
      cropId: "crp1",
      type: "Посев",
      status: "План",
      calendarStatus: "Запланировано",
      date: "2025-10-01",
    },
  ];
  localStorage.setItem("agro_demo_v1:operations", JSON.stringify(ops));
  const result = readDemoSnapshot();
  expect(result.error).toBeNull();
  expect(
    result.data?.operations.find((o) => o.id === "winter-user")?.plantingId,
  ).toBe("demo-planting-2026-field1");
  expect(
    result.data?.seasons.find((s) => s.id === "demo-season-2026"),
  ).toMatchObject({ dateStart: "2025-09-01", dateEnd: "2026-12-31" });
});

test("ambiguous 2027 legacy date blocks migration and never moves current crop or fabricates a season", () => {
  const raw = JSON.stringify([
    ...LEGACY_OPERATIONS,
    {
      id: "ambiguous",
      fieldId: "field1",
      cropId: "crp1",
      type: "Посев",
      status: "План",
      calendarStatus: "Запланировано",
      date: "2027-01-01",
    },
  ]);
  localStorage.setItem("agro_demo_v1:operations", raw);
  const result = readDemoSnapshot();
  expect(result.data).toBeNull();
  expect(result.error?.message).toMatch(/сезон/);
  expect(result.legacyBackup).toBe(raw);
  expect(localStorage.getItem("agro_demo_v1:operations")).toBe(raw);
  expect(localStorage.getItem(SNAPSHOT_KEY)).toBeNull();
});

test('corrupt v2 retains an already saved legacy backup when original v1 keys are absent', () => {
  localStorage.setItem(SNAPSHOT_KEY, 'broken-original');
  localStorage.setItem(BACKUP_KEY, '{"original":"данные"}');
  localStorage.setItem('agro_demo_v1:document_templates', 'original-template');
  const result = readDemoSnapshot();
  expect(result.error?.legacyBackup).toBe('{"original":"данные"}');
  expect(result.legacyBackup).toBe('{"original":"данные"}');
  expect(localStorage.getItem(SNAPSHOT_KEY)).toBe('broken-original');
  expect(localStorage.getItem('agro_demo_v1:document_templates')).toBe('original-template');
});
