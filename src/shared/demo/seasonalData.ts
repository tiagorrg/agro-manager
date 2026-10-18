import type { Field, FieldCoordinates } from "../../entities/field/types";
import type { Crop } from "../../entities/crop/types";
import type { Season } from "../../entities/season/types";
import type { Planting } from "../../entities/planting/types";
import type { Equipment } from "../../entities/equipment/types";
import type { Operation } from "../../entities/operation/types";
import type { Harvest } from "../../entities/harvest/types";

export type PhysicalField = Pick<
  Field,
  "id" | "name" | "area" | "coordinates" | "cadastralNumber"
>;
export type StoredOperation = Pick<
  Operation,
  | "id"
  | "plantingId"
  | "type"
  | "plannedDate"
  | "plannedTimeStart"
  | "plannedTimeEnd"
  | "calendarStatus"
  | "actualDate"
  | "actualTimeStart"
  | "actualTimeEnd"
  | "description"
  | "equipmentIds"
>;
export type StoredHarvest = Pick<
  Harvest,
  | "id"
  | "plantingId"
  | "date"
  | "grossHarvest"
  | "harvestedArea"
  | "grainQuality"
>;
export interface DemoSnapshot {
  version: 2;
  revision: number;
  fields: PhysicalField[];
  crops: Crop[];
  seasons: Season[];
  plantings: Planting[];
  equipment: Equipment[];
  operations: StoredOperation[];
  harvests: StoredHarvest[];
}
export type Entity =
  | "fields"
  | "crops"
  | "seasons"
  | "plantings"
  | "equipment"
  | "operations"
  | "harvests";
export const operationTypes = [
  "Посев",
  "Обработка",
  "Уборка",
  "ВнесениеУдобрений",
] as const;
const statuses = ["Запланировано", "В процессе", "Выполнено"];
export function domainError(
  message: string,
  status = 422,
  code = "VALIDATION_ERROR",
): never {
  throw Object.assign(new Error(message), { status, code });
}
const invalid = (message = "Некорректные данные") =>
  domainError(message, 400, "INVALID_REQUEST");
const conflict = (message: string) => domainError(message, 409, "CONFLICT");
export const text = (v: unknown): v is string =>
  typeof v === "string" && v.trim().length > 0;
const nullableText = (v: unknown) => v === null || text(v);
const number = (v: unknown): v is number =>
  typeof v === "number" && Number.isFinite(v) && Math.abs(v) < 1e12;
const plan = (v: unknown) => v === null || (number(v) && Math.abs(v) < 1e8);
export const date = (v: unknown): v is string => {
  if (
    typeof v !== "string" ||
    !/^\d{4}-\d{2}-\d{2}$/.test(v) ||
    v.startsWith("0000")
  )
    return false;
  const parsed = new Date(`${v}T00:00:00.000Z`);
  return (
    Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === v
  );
};
const time = (v: unknown) =>
  v === null ||
  (typeof v === "string" && /^(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/.test(v));
const polygon = (v: unknown): v is FieldCoordinates | null => {
  if (v === null) return true;
  if (
    !v ||
    typeof v !== "object" ||
    !("type" in v) ||
    v.type !== "Polygon" ||
    !("coordinates" in v) ||
    !Array.isArray(v.coordinates)
  )
    return false;
  return (
    v.coordinates.length > 0 &&
    v.coordinates.every(
      (ring) =>
        Array.isArray(ring) &&
        ring.length >= 4 &&
        ring.every(
          (point) =>
            Array.isArray(point) &&
            point.length === 2 &&
            point.every((n) => typeof n === "number" && Number.isFinite(n)) &&
            Math.abs(point[0]) <= 180 &&
            Math.abs(point[1]) <= 90,
        ) &&
        ring[0][0] === ring[ring.length - 1][0] &&
        ring[0][1] === ring[ring.length - 1][1],
    )
  );
};
type Rule = (v: unknown) => boolean;
const schemas: Record<Entity, Record<string, Rule>> = {
  fields: {
    name: text,
    area: number,
    cadastralNumber: nullableText,
    coordinates: polygon,
  },
  crops: {
    name: text,
    code: text,
    vegetationPeriod: (v) =>
      Number.isInteger(v) && Math.abs(Number(v)) <= 2147483647,
    plannedYield: plan,
  },
  seasons: { name: text, dateStart: date, dateEnd: date },
  plantings: {
    fieldId: text,
    seasonId: text,
    cropId: text,
    area: number,
    plannedYield: plan,
  },
  equipment: { name: text, type: text, model: text, regNumber: nullableText },
  operations: {
    plantingId: text,
    type: (v) => operationTypes.some((t) => t === v),
    plannedDate: date,
    plannedTimeStart: time,
    plannedTimeEnd: time,
    calendarStatus: (v) => typeof v === "string" && statuses.includes(v),
    actualDate: (v) => v === null || date(v),
    actualTimeStart: time,
    actualTimeEnd: time,
    description: nullableText,
    equipmentIds: (v) =>
      Array.isArray(v) && v.every(text) && new Set(v).size === v.length,
  },
  harvests: {
    plantingId: text,
    date: date,
    grossHarvest: number,
    harvestedArea: number,
    grainQuality: nullableText,
  },
};
const required: Record<Entity, string[]> = {
  fields: ["name", "area"],
  crops: ["name", "code", "vegetationPeriod"],
  seasons: ["name", "dateStart", "dateEnd"],
  plantings: ["fieldId", "seasonId", "cropId", "area"],
  equipment: ["name", "type", "model"],
  operations: ["plantingId", "type", "plannedDate"],
  harvests: ["plantingId", "date", "grossHarvest", "harvestedArea"],
};
function record(value: unknown): asserts value is Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value))
    invalid("Ожидается объект");
}
function validateRecord(
  value: unknown,
  rules: Record<string, Rule>,
  keys: string[],
) {
  record(value);
  for (const [key, v] of Object.entries(value))
    if (!Object.prototype.hasOwnProperty.call(rules, key) || !rules[key](v))
      invalid(`Некорректное поле: ${key}`);
  for (const key of keys)
    if (!(key in value)) invalid(`Обязательное поле: ${key}`);
  return value;
}
const round4 = (value: number) =>
  Math.round((value + Number.EPSILON) * 1e4) / 1e4;
function unique(items: unknown[], message: string) {
  const values = items.filter((v) => v !== null);
  if (new Set(values).size !== values.length) conflict(message);
}
function parent<T extends { id: string }>(rows: T[], id: string): T {
  const value = rows.find((r) => r.id === id);
  return value ?? conflict(`Связанная запись отсутствует: ${id}`);
}
export function findById<T extends { id: string }>(rows: T[], id: string): T {
  return (
    rows.find((r) => r.id === id) ??
    domainError("Запись не найдена", 404, "NOT_FOUND")
  );
}
export function resolveSeason(d: DemoSnapshot, id?: string): Season | null {
  if (id !== undefined) {
    if (!text(id)) invalid("Некорректный сезон");
    return findById(d.seasons, id);
  }
  return (
    [...d.seasons].sort(
      (a, b) => b.dateEnd.localeCompare(a.dateEnd) || a.id.localeCompare(b.id),
    )[0] ?? null
  );
}
/** Validate the entire candidate before any persistent write, including SQL cross-row rules. */
export function validateSnapshot(
  value: unknown,
): asserts value is DemoSnapshot {
  record(value);
  if (
    value.version !== 2 ||
    !Number.isSafeInteger(value.revision) ||
    Number(value.revision) < 0
  )
    invalid("Неподдерживаемая версия снимка");
  for (const entity of Object.keys(schemas) as Entity[]) {
    const rows = value[entity];
    if (!Array.isArray(rows)) invalid(`Нет коллекции ${entity}`);
    for (const row of rows as unknown[])
      validateRecord(row, { id: text, ...schemas[entity] }, [
        "id",
        ...Object.keys(schemas[entity]),
      ]);
  }
  // Structural validation above establishes the persisted schema; domain validation follows.
  const d = value as unknown as DemoSnapshot;
  for (const entity of Object.keys(schemas) as Entity[])
    unique(
      d[entity].map((r) => r.id),
      "Повторный идентификатор",
    );
  unique(
    d.fields.map((f) => f.cadastralNumber),
    "Кадастровый номер занят",
  );
  unique(
    d.crops.map((c) => c.name),
    "Название культуры занято",
  );
  unique(
    d.crops.map((c) => c.code),
    "Код культуры занят",
  );
  unique(
    d.seasons.map((s) => s.name),
    "Название сезона занято",
  );
  unique(
    d.equipment.map((e) => e.regNumber),
    "Госномер занят",
  );
  unique(
    d.plantings.map((p) => JSON.stringify([p.fieldId, p.seasonId])),
    "На поле уже есть посев в этом сезоне",
  );
  for (const f of d.fields)
    if (!(f.area > 0)) domainError("Площадь должна быть положительной");
  for (const c of d.crops)
    if (
      c.vegetationPeriod <= 0 ||
      (c.plannedYield !== null && c.plannedYield < 0)
    )
      domainError("Некорректные параметры культуры");
  for (const s of d.seasons)
    if (s.dateStart > s.dateEnd) domainError("Начало сезона позже окончания");
  for (const p of d.plantings) {
    const f = parent(d.fields, p.fieldId);
    parent(d.seasons, p.seasonId);
    parent(d.crops, p.cropId);
    if (
      !(p.area > 0) ||
      p.area > f.area ||
      (p.plannedYield !== null && p.plannedYield < 0)
    )
      domainError("Некорректная площадь или урожайность посева");
    const harvested = d.harvests
      .filter((h) => h.plantingId === p.id)
      .reduce((sum, h) => sum + Math.round(h.harvestedArea * 1e4), 0);
    if (harvested > Math.round(p.area * 1e4))
      domainError("Площадь сборов превышает площадь посева");
  }
  const context = (id: string, dates: Array<string | null>) => {
    const p = parent(d.plantings, id),
      s = parent(d.seasons, p.seasonId);
    if (
      dates.some(
        (day) => day !== null && (day < s.dateStart || day > s.dateEnd),
      )
    )
      domainError("Дата выходит за границы сезона");
  };
  for (const h of d.harvests) {
    context(h.plantingId, [h.date]);
    if (h.grossHarvest < 0 || !(h.harvestedArea > 0))
      domainError("Некорректная масса или площадь сбора");
  }
  for (const op of d.operations) {
    context(op.plantingId, [op.plannedDate, op.actualDate]);
    if (op.calendarStatus === "Выполнено" && op.actualDate === null)
      domainError("Для завершения нужна фактическая дата");
    for (const [start, end] of [
      [op.plannedTimeStart, op.plannedTimeEnd],
      [op.actualTimeStart, op.actualTimeEnd],
    ]) {
      if (
        (start === null) !== (end === null) ||
        (start !== null &&
          end !== null &&
          (end.length === 5 ? end + ":00" : end) <
            (start.length === 5 ? start + ":00" : start))
      )
        domainError("Укажите согласованную пару времени");
    }
    op.equipmentIds.forEach((id) => parent(d.equipment, id));
  }
}

export function projectField(
  d: DemoSnapshot,
  f: PhysicalField,
  seasonId: string | null,
): Field {
  const planting =
    d.plantings.find((p) => p.fieldId === f.id && p.seasonId === seasonId) ??
    null;
  const crop = planting ? parent(d.crops, planting.cropId) : null;
  return {
    ...f,
    seasonId,
    planting,
    currentCrop: crop ? { id: crop.id, name: crop.name } : null,
  };
}
export function projectOperation(
  d: DemoSnapshot,
  op: StoredOperation,
): Operation {
  const p = parent(d.plantings, op.plantingId);
  const actual =
    op.calendarStatus !== "Запланировано" && op.actualDate !== null;
  const equipmentList = op.equipmentIds
    .map((id) => parent(d.equipment, id))
    .sort((a, b) => a.id.localeCompare(b.id));
  return {
    ...op,
    seasonId: p.seasonId,
    fieldId: p.fieldId,
    cropId: p.cropId,
    status: op.calendarStatus === "Запланировано" ? "План" : "Факт",
    date: actual ? op.actualDate! : op.plannedDate,
    timeStart: actual ? op.actualTimeStart : op.plannedTimeStart,
    timeEnd: actual ? op.actualTimeEnd : op.plannedTimeEnd,
    field: projectField(d, parent(d.fields, p.fieldId), p.seasonId),
    crop: parent(d.crops, p.cropId),
    equipmentIds: equipmentList.map((e) => e.id),
    equipmentList,
    equipmentId: equipmentList.length === 1 ? equipmentList[0].id : null,
    equipment: equipmentList.length === 1 ? equipmentList[0] : null,
  };
}
export function projectHarvest(d: DemoSnapshot, h: StoredHarvest): Harvest {
  const p = parent(d.plantings, h.plantingId);
  return {
    ...h,
    seasonId: p.seasonId,
    fieldId: p.fieldId,
    cropId: p.cropId,
    yield: (h.grossHarvest * 10) / h.harvestedArea,
    field: projectField(d, parent(d.fields, p.fieldId), p.seasonId),
    crop: parent(d.crops, p.cropId),
  };
}
export function seasonContext(d: DemoSnapshot, seasonId?: string) {
  const season = resolveSeason(d, seasonId);
  const plantings = d.plantings
    .filter((p) => p.seasonId === season?.id)
    .sort((a, b) => a.id.localeCompare(b.id));
  const ids = new Set(plantings.map((p) => p.id));
  return {
    season,
    plantings,
    fields: [...d.fields]
      .sort((a, b) => a.id.localeCompare(b.id))
      .map((f) => projectField(d, f, season?.id ?? null)),
    operations: d.operations
      .filter((o) => ids.has(o.plantingId))
      .sort(
        (a, b) =>
          a.plannedDate.localeCompare(b.plannedDate) ||
          a.id.localeCompare(b.id),
      )
      .map((o) => projectOperation(d, o)),
    harvests: d.harvests
      .filter((h) => ids.has(h.plantingId))
      .sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id))
      .map((h) => projectHarvest(d, h)),
  };
}
const defaults: Record<Entity, Record<string, unknown>> = {
  fields: { cadastralNumber: null, coordinates: null },
  crops: { plannedYield: null },
  seasons: {},
  plantings: { plannedYield: null },
  equipment: { regNumber: null },
  operations: {
    plannedTimeStart: null,
    plannedTimeEnd: null,
    calendarStatus: "Запланировано",
    actualDate: null,
    actualTimeStart: null,
    actualTimeEnd: null,
    description: null,
    equipmentIds: [],
  },
  harvests: { grainQuality: null },
};
export function mutateEntity(
  d: DemoSnapshot,
  entity: Entity,
  method: string,
  id: string | undefined,
  input: unknown,
  action?: string,
): unknown {
  // The generic write is validated before assigning a row; the complete snapshot is checked before commit.
  const rows = d[entity] as Array<{ id: string } & Record<string, unknown>>;
  const current = id ? findById(rows, id) : null;
  if (method === "DELETE") {
    if (!current) invalid();
    rows.splice(rows.indexOf(current!), 1);
    validateSnapshot(d);
    return { deleted: true };
  }
  record(input);
  if (entity === "operations" && method === "POST" && "fieldId" in input) {
    const valid = validateRecord(
      input,
      {
        fieldId: text,
        cropId: text,
        type: schemas.operations.type,
        date,
        timeStart: time,
        timeEnd: time,
      },
      ["fieldId", "type", "date"],
    );
    const season = resolveSeason(d);
    const p = d.plantings.find(
      (p) => p.fieldId === valid.fieldId && p.seasonId === season?.id,
    );
    if (!p || ("cropId" in valid && valid.cropId !== p.cropId))
      domainError(
        "Поле и культура должны соответствовать посеву сезона по умолчанию",
      );
    input = {
      plantingId: p!.id,
      type: valid.type,
      plannedDate: valid.date,
      ...("timeStart" in valid ? { plannedTimeStart: valid.timeStart } : {}),
      ...("timeEnd" in valid ? { plannedTimeEnd: valid.timeEnd } : {}),
    };
  } else if (entity === "operations" && method === "PATCH") {
    if (action === "reschedule") {
      const v = validateRecord(
        input,
        { date, timeStart: time, timeEnd: time },
        ["date"],
      );
      input = {
        plannedDate: v.date,
        ...("timeStart" in v ? { plannedTimeStart: v.timeStart } : {}),
        ...("timeEnd" in v ? { plannedTimeEnd: v.timeEnd } : {}),
      };
    } else if (action === "status")
      input = validateRecord(
        input,
        {
          calendarStatus: schemas.operations.calendarStatus,
          actualDate: schemas.operations.actualDate,
          actualTimeStart: time,
          actualTimeEnd: time,
        },
        ["calendarStatus"],
      );
    else invalid("Неизвестное действие");
  }
  const valid = validateRecord(
    input,
    schemas[entity],
    method === "POST" ? required[entity] : [],
  );
  if (current && entity === "plantings") {
    for (const key of ["fieldId", "seasonId"])
      if (key in valid && valid[key] !== current[key])
        domainError("Поле и сезон посева неизменяемы");
    if (
      "cropId" in valid &&
      valid.cropId !== current.cropId &&
      (d.operations.some((o) => o.plantingId === id) ||
        d.harvests.some((h) => h.plantingId === id))
    )
      domainError("Нельзя изменить культуру посева с историей");
  }
  if (
    current &&
    entity === "harvests" &&
    "plantingId" in valid &&
    valid.plantingId !== current.plantingId
  )
    domainError("Посев зарегистрированного урожая неизменяем");
  const row: { id: string } & Record<string, unknown> = {
    ...(current ?? defaults[entity]),
    ...valid,
    id: current?.id ?? newId(),
  };
  for (const key of ["area", "plannedYield", "grossHarvest", "harvestedArea"])
    if (typeof row[key] === "number") row[key] = round4(row[key] as number);
  if (current) rows[rows.indexOf(current)] = row;
  else rows.push(row);
  validateSnapshot(d);
  if (entity === "fields")
    return projectField(
      d,
      findById(d.fields, row.id),
      resolveSeason(d)?.id ?? null,
    );
  if (entity === "operations")
    return projectOperation(d, findById(d.operations, row.id));
  if (entity === "harvests")
    return projectHarvest(d, findById(d.harvests, row.id));
  return row;
}
function newId(): string {
  if (typeof crypto.randomUUID === "function") return crypto.randomUUID();
  // Older browser contexts still expose cryptographically secure random bytes.
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}
