import type { FieldCoordinates } from '../../entities/field/types';
import type { Crop } from '../../entities/crop/types';
import type { Equipment } from '../../entities/equipment/types';
import type { OperationType, CalendarStatus } from '../../entities/operation/types';
import type { DemoSnapshot, StoredOperation } from './seasonalData';
import { validateSnapshot, domainError } from './seasonalData';
export interface LegacyField { id:string; name:string; area:number; cadastralNumber?:string; coordinates:FieldCoordinates; currentCrop:{id:string;name:string}|null }
export interface LegacyOperation { id:string;fieldId:string;date:string;timeStart?:string;timeEnd?:string;type:OperationType;status:'План'|'Факт';calendarStatus?:CalendarStatus;cropId?:string|null;equipmentId?:string|null;description?:string }
interface LegacyHarvest {id:string;fieldId:string;date:string;cropId:string;grossHarvest:number;yield:number;grainQuality:string|null}
// These are the original browser-demo records, deliberately independent of the server seed.
export const LEGACY_FIELDS: LegacyField[] = [
  {
    id: "field1",
    name: "Поле №1",
    area: 120.5,
    cadastralNumber: "23:01:0101001:1",
    coordinates: {
      type: "Polygon",
      coordinates: [[
        [39.516622334508384, 46.26753728828723],
        [39.5405203713004, 46.255100730747984],
        [39.536206989854435, 46.25204459169328],
        [39.51272336193912, 46.26378965489343],
        [39.51655741492519, 46.26750778080364],
        [39.516622334508384, 46.26753728828723],
      ]],
    },
    currentCrop: { id: "crp1", name: "Пшеница озимая" },
  },
  {
    id: "field2",
    name: "Поле №2",
    area: 85,
    cadastralNumber: "23:01:0101001:2",
    coordinates: {
      type: "Polygon",
      coordinates: [[
        [39.519217530995974, 46.26984216343425],
        [39.52021825338048, 46.2693390613363],
        [39.520824751795885, 46.26980023843561],
        [39.52864858135342, 46.265481791836294],
        [39.52852728167076, 46.26499961406367],
        [39.52952800405532, 46.263154720822115],
        [39.5327424456562, 46.26124686819591],
        [39.53165074850915, 46.26007277204235],
        [39.516973486859484, 46.26782972733531],
        [39.519217530995974, 46.26984216343425],
      ]],
    },
    currentCrop: { id: "crp2", name: "Подсолнечник" },
  },
  {
    id: "field3",
    name: "Поле №3",
    area: 95,
    cadastralNumber: "23:01:0101001:3",
    coordinates: {
      type: "Polygon",
      coordinates: [[
        [39.512150520329214, 46.263525741987706],
        [39.53582512524534, 46.251701689681255],
        [39.535066886771006, 46.249670786688],
        [39.53420735441344, 46.24888770593202],
        [39.53174745146018, 46.248144642255795],
        [39.508832251920325, 46.26021461015918],
        [39.51205680590644, 46.26344017011337],
        [39.512150520329214, 46.263525741987706],
      ]],
    },
    currentCrop: { id: "crp1", name: "Пшеница озимая" },
  },
  {
    id: "field4",
    name: "Поле №4",
    area: 101.7,
    cadastralNumber: "23:01:0101001:4",
    coordinates: {
      type: "Polygon",
      coordinates: [[
        [39.508732091015474, 46.25999089734702],
        [39.5310551, 46.2479838],
        [39.5264533, 46.2476566],
        [39.5214873, 46.2492671],
        [39.5174049, 46.2488812],
        [39.5038563, 46.255395],
        [39.508732091015474, 46.25999089734702],
      ]],
    },
    currentCrop: { id: "crp1", name: "Пшеница озимая" },
  },
  {
    id: "field5",
    name: "Поле №5",
    area: 103.8,
    cadastralNumber: "23:01:0101001:5",
    coordinates: {
      type: "Polygon",
      coordinates: [[
        [39.50353320390826, 46.255205012334045],
        [39.5160391, 46.248951],
        [39.514903, 46.2483001],
        [39.5164456, 46.2478729],
        [39.5180392, 46.2480969],
        [39.5229816, 46.2454347],
        [39.517103610173535, 46.24165048620216],
        [39.4991757, 46.2512027],
        [39.50353320390826, 46.255205012334045],
      ]],
    },
    currentCrop: { id: "crp2", name: "Подсолнечник" },
  },
  {
    id: "field6",
    name: "Поле №6",
    area: 98.6,
    cadastralNumber: "23:01:0101001:6",
    coordinates: {
      type: "Polygon",
      coordinates: [[
        [39.492972046129466, 46.267933393432116],
        [39.5040549, 46.2623993],
        [39.5029553, 46.2613144],
        [39.5046867, 46.260555],
        [39.5073111, 46.2594646],
        [39.50238803901155, 46.2552359697967],
        [39.4874578, 46.2625401],
        [39.492972046129466, 46.267933393432116],
      ]],
    },
    currentCrop: { id: "crp2", name: "Подсолнечник" },
  },
  {
    id: "field7",
    name: "Поле №7",
    area: 97.9,
    cadastralNumber: "23:01:0101001:7",
    coordinates: {
      type: "Polygon",
      coordinates: [[
        [39.487159826728146, 46.26240148133601],
        [39.5022202, 46.2548584],
        [39.4966751, 46.2499462],
        [39.4819111, 46.2573818],
        [39.487159826728146, 46.26240148133601],
      ]],
    },
    currentCrop: { id: "crp1", name: "Пшеница озимая" },
  },
  {
    id: "field8",
    name: "Поле №8",
    area: 76.3,
    cadastralNumber: "23:01:0101001:8",
    coordinates: {
      type: "Polygon",
      coordinates: [[
        [39.51390014729196, 46.265824683981066],
        [39.498741, 46.2733151],
        [39.500585, 46.2745979],
        [39.5020918, 46.2749616],
        [39.5041474, 46.2736817],
        [39.5037539, 46.2731226],
        [39.504588, 46.2725452],
        [39.5053837, 46.2732656],
        [39.5025664, 46.2749239],
        [39.5073389, 46.2756785],
        [39.5105912, 46.2732529],
        [39.5156131, 46.2710559],
        [39.5174787, 46.2724498],
        [39.5199553, 46.2711384],
        [39.51390014729196, 46.265824683981066],
      ]],
    },
    currentCrop: { id: "crp2", name: "Подсолнечник" },
  },
  {
    id: "field9",
    name: "Поле №9",
    area: 98.3,
    cadastralNumber: "23:01:0101001:9",
    coordinates: {
      type: "Polygon",
      coordinates: [[
        [39.4986075, 46.2731377],
        [39.5136597, 46.2654041],
        [39.50835782522472, 46.26044639156052],
        [39.4934066, 46.268185],
        [39.4986075, 46.2731377],
      ]],
    },
    currentCrop: { id: "crp1", name: "Пшеница озимая" },
  },
  {
    id: "field10",
    name: "Поле №10",
    area: 44.6,
    cadastralNumber: "23:01:0101001:10",
    coordinates: {
      type: "Polygon",
      coordinates: [[
        [39.4773736, 46.2678055],
        [39.4872615, 46.2628526],
        [39.4925231, 46.2681503],
        [39.4882748, 46.2701992],
        [39.4860777, 46.2690453],
        [39.484771, 46.2685079],
        [39.4837788, 46.2688477],
        [39.4815421, 46.268569],
        [39.4773736, 46.2678055],
      ]],
    },
    currentCrop: { id: "crp1", name: "Пшеница озимая" },
  },
];

export const LEGACY_CROPS: Crop[] = [
  { id: "crp1", name: "Пшеница озимая", code: "WHEAT", vegetationPeriod: 270, plannedYield: 48 },
  { id: "crp2", name: "Подсолнечник", code: "SUNFL", vegetationPeriod: 120, plannedYield: 28 },
];

export const LEGACY_EQUIPMENT: Equipment[] = [
  { id: "eq2", name: "Ростсельмаш Torum", type: "Комбайн", model: "Torum 785", regNumber: "КЛ 5678 23" },
  { id: "eq3", name: "Amazone UX", type: "Опрыскиватель", model: "UX 11200", regNumber: "МН 9012 23" },
  { id: "eq6", name: "Horsch Pronto", type: "Сеялка", model: "Pronto 9 DC", regNumber: null },
  { id: "eq7", name: "Amazone ZA-TS", type: "Разбрасыватель", model: "ZA-TS 4200", regNumber: null },
];

export const LEGACY_OPERATIONS: LegacyOperation[] = [
  { id: "op1", fieldId: "field1", date: "2026-05-20", timeStart: "07:30", timeEnd: "11:20", type: "ВнесениеУдобрений", status: "Факт", calendarStatus: "Выполнено", cropId: "crp1", equipmentId: "eq7" },
  { id: "op2", fieldId: "field2", date: "2026-05-20", timeStart: "12:10", timeEnd: "16:40", type: "Посев", status: "Факт", calendarStatus: "Выполнено", cropId: "crp2", equipmentId: "eq6" },
  { id: "op3", fieldId: "field3", date: "2026-05-21", timeStart: "08:00", timeEnd: "12:10", type: "ВнесениеУдобрений", status: "Факт", calendarStatus: "Выполнено", cropId: "crp1", equipmentId: "eq7" },
  { id: "op4", fieldId: "field4", date: "2026-05-21", timeStart: "13:00", timeEnd: "17:20", type: "Обработка", status: "Факт", calendarStatus: "Выполнено", cropId: "crp1", equipmentId: "eq3" },
  { id: "op5", fieldId: "field5", date: "2026-05-22", timeStart: "07:20", timeEnd: "12:00", type: "Посев", status: "Факт", calendarStatus: "Выполнено", cropId: "crp2", equipmentId: "eq6" },
  { id: "op6", fieldId: "field6", date: "2026-05-22", timeStart: "12:40", timeEnd: "16:30", type: "Посев", status: "Факт", calendarStatus: "Выполнено", cropId: "crp2", equipmentId: "eq6" },
  { id: "op37", fieldId: "field4", date: "2026-06-09", timeStart: "07:20", timeEnd: "09:50", type: "ВнесениеУдобрений", status: "Факт", calendarStatus: "Выполнено", cropId: "crp1", equipmentId: "eq7" },
  { id: "op38", fieldId: "field1", date: "2026-06-18", timeStart: "08:00", timeEnd: "12:00", type: "Обработка", status: "Факт", calendarStatus: "В процессе", cropId: "crp1", equipmentId: "eq3" },
  { id: "op39", fieldId: "field2", date: "2026-06-19", timeStart: "10:20", timeEnd: "13:30", type: "Обработка", status: "Факт", calendarStatus: "В процессе", cropId: "crp2", equipmentId: "eq3" },
  { id: "op40", fieldId: "field5", date: "2026-06-20", timeStart: "09:00", timeEnd: "12:30", type: "Обработка", status: "План", calendarStatus: "Запланировано", cropId: "crp2", equipmentId: "eq3" },
  { id: "op41", fieldId: "field1", date: "2026-06-21", timeStart: "07:30", timeEnd: "11:00", type: "Обработка", status: "План", calendarStatus: "Запланировано", cropId: "crp1", equipmentId: "eq3" },
  { id: "op42", fieldId: "field2", date: "2026-06-22", timeStart: "08:20", timeEnd: "11:40", type: "Обработка", status: "План", calendarStatus: "Запланировано", cropId: "crp2", equipmentId: "eq3" },
  { id: "op43", fieldId: "field3", date: "2026-06-23", timeStart: "06:50", timeEnd: "10:30", type: "Обработка", status: "План", calendarStatus: "Запланировано", cropId: "crp1", equipmentId: "eq3" },
  { id: "op44", fieldId: "field4", date: "2026-06-24", timeStart: "07:40", timeEnd: "10:20", type: "ВнесениеУдобрений", status: "План", calendarStatus: "Запланировано", cropId: "crp1", equipmentId: "eq7" },
  { id: "op45", fieldId: "field5", date: "2026-06-25", timeStart: "09:00", timeEnd: "12:30", type: "Обработка", status: "План", calendarStatus: "Запланировано", cropId: "crp2", equipmentId: "eq3" },
  { id: "op46", fieldId: "field6", date: "2026-06-26", timeStart: "08:10", timeEnd: "11:20", type: "ВнесениеУдобрений", status: "План", calendarStatus: "Запланировано", cropId: "crp2", equipmentId: "eq7" },
  { id: "op47", fieldId: "field3", date: "2026-07-03", timeStart: "06:40", timeEnd: "11:30", type: "Уборка", status: "План", calendarStatus: "Запланировано", cropId: "crp1", equipmentId: "eq2" },
  { id: "op48", fieldId: "field6", date: "2026-07-08", timeStart: "07:10", timeEnd: "10:40", type: "Уборка", status: "План", calendarStatus: "Запланировано", cropId: "crp2", equipmentId: "eq2" },
  { id: "op49", fieldId: "field7", date: "2026-07-10", timeStart: "07:20", timeEnd: "11:10", type: "Уборка", status: "План", calendarStatus: "Запланировано", cropId: "crp1", equipmentId: "eq2" },
  { id: "op50", fieldId: "field8", date: "2026-07-12", timeStart: "08:30", timeEnd: "12:00", type: "Обработка", status: "План", calendarStatus: "Запланировано", cropId: "crp2", equipmentId: "eq3" },
  { id: "op51", fieldId: "field9", date: "2026-07-14", timeStart: "06:40", timeEnd: "11:30", type: "Уборка", status: "План", calendarStatus: "Запланировано", cropId: "crp1", equipmentId: "eq2" },
  { id: "op52", fieldId: "field10", date: "2026-07-16", timeStart: "07:10", timeEnd: "10:40", type: "Уборка", status: "План", calendarStatus: "Запланировано", cropId: "crp1", equipmentId: "eq2" },
];

export const LEGACY_HARVESTS: LegacyHarvest[] = [
  { id: "h1", fieldId: "field1", date: "2025-07-31", cropId: "crp1", grossHarvest: 583.2, yield: 48.4, grainQuality: "2 класс" },
  { id: "h2", fieldId: "field1", date: "2024-07-29", cropId: "crp1", grossHarvest: 529, yield: 43.9, grainQuality: "3 класс" },
  { id: "h3", fieldId: "field2", date: "2025-09-16", cropId: "crp2", grossHarvest: 261.8, yield: 30.8, grainQuality: null },
  { id: "h4", fieldId: "field2", date: "2024-09-12", cropId: "crp2", grossHarvest: 248.2, yield: 29.2, grainQuality: null },
  { id: "h5", fieldId: "field3", date: "2025-07-31", cropId: "crp1", grossHarvest: 453.1, yield: 47.7, grainQuality: "2 класс" },
  { id: "h6", fieldId: "field3", date: "2024-07-29", cropId: "crp1", grossHarvest: 410.4, yield: 43.2, grainQuality: "3 класс" },
  { id: "h7", fieldId: "field4", date: "2025-07-31", cropId: "crp1", grossHarvest: 492.2, yield: 48.4, grainQuality: "2 класс" },
  { id: "h8", fieldId: "field4", date: "2024-07-29", cropId: "crp1", grossHarvest: 446.5, yield: 43.9, grainQuality: "3 класс" },
  { id: "h9", fieldId: "field5", date: "2025-09-16", cropId: "crp2", grossHarvest: 319.7, yield: 30.8, grainQuality: null },
  { id: "h10", fieldId: "field5", date: "2024-09-12", cropId: "crp2", grossHarvest: 303.1, yield: 29.2, grainQuality: null },
  { id: "h11", fieldId: "field6", date: "2025-09-16", cropId: "crp2", grossHarvest: 289.9, yield: 29.4, grainQuality: null },
  { id: "h12", fieldId: "field6", date: "2024-09-12", cropId: "crp2", grossHarvest: 274.1, yield: 27.8, grainQuality: null },
  { id: "h13", fieldId: "field7", date: "2025-07-31", cropId: "crp1", grossHarvest: 473.8, yield: 48.4, grainQuality: "2 класс" },
  { id: "h14", fieldId: "field7", date: "2024-07-29", cropId: "crp1", grossHarvest: 429.8, yield: 43.9, grainQuality: "3 класс" },
  { id: "h15", fieldId: "field8", date: "2025-09-16", cropId: "crp2", grossHarvest: 235, yield: 30.8, grainQuality: null },
  { id: "h16", fieldId: "field8", date: "2024-09-12", cropId: "crp2", grossHarvest: 222.8, yield: 29.2, grainQuality: null },
  { id: "h17", fieldId: "field9", date: "2025-07-31", cropId: "crp1", grossHarvest: 468.9, yield: 47.7, grainQuality: "2 класс" },
  { id: "h18", fieldId: "field9", date: "2024-07-29", cropId: "crp1", grossHarvest: 424.7, yield: 43.2, grainQuality: "3 класс" },
  { id: "h19", fieldId: "field10", date: "2025-07-31", cropId: "crp1", grossHarvest: 215.9, yield: 48.4, grainQuality: "2 класс" },
  { id: "h20", fieldId: "field10", date: "2024-07-29", cropId: "crp1", grossHarvest: 195.8, yield: 43.9, grainQuality: "3 класс" },
];


// Explicit provenance for the original browser harvest fixtures; IDs never come from backend.
const LEGACY_HARVEST_SEASONS: Record<string, number> = {
  h1:2025,h2:2024,h3:2025,h4:2024,h5:2025,h6:2024,h7:2025,h8:2024,h9:2025,h10:2024,
  h11:2025,h12:2024,h13:2025,h14:2024,h15:2025,h16:2024,h17:2025,h18:2024,h19:2025,h20:2024,
};
const LEGACY_SEASONS = [
  {id:'demo-season-2024',name:'Сезон 2024',dateStart:'2024-01-01',dateEnd:'2024-12-31'},
  {id:'demo-season-2025',name:'Сезон 2025',dateStart:'2025-01-01',dateEnd:'2025-12-31'},
  {id:'demo-season-2026',name:'Сезон 2026',dateStart:'2025-09-01',dateEnd:'2026-12-31'},
];
/** Reconstruct browser records only. Legacy currentCrop/operations describe the
 * known 2026 season, including winter sowing in autumn 2025. Unknown dates are
 * ambiguous and require manual recovery from backup, never a guessed new season. */
export function createDemoSeed(fieldsInput: unknown = LEGACY_FIELDS, operationsInput: unknown = LEGACY_OPERATIONS): DemoSnapshot {
  if (!Array.isArray(fieldsInput) || !Array.isArray(operationsInput)) domainError('Старое хранилище должно содержать массивы');
  const fields = fieldsInput as LegacyField[], operations = operationsInput as LegacyOperation[];
  const fieldKeys = ['id','name','area','cadastralNumber','coordinates','currentCrop'];
  const opKeys = ['id','fieldId','date','timeStart','timeEnd','type','status','calendarStatus','cropId','equipmentId','description'];
  for (const row of fields) {
    if (!row || typeof row !== 'object' || Object.keys(row).some(k => !fieldKeys.includes(k)) || !row.currentCrop || !LEGACY_CROPS.some(c => c.id === row.currentCrop?.id && c.name === row.currentCrop.name)) domainError('Не удалось однозначно восстановить культуру поля');
  }
  for (const row of operations) {
    if (!row || typeof row !== 'object' || Object.keys(row).some(k => !opKeys.includes(k)) || typeof row.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(row.date) || !['План','Факт'].includes(row.status) || (row.equipmentId != null && typeof row.equipmentId !== 'string')) domainError('Некорректная старая операция');
  }
  const snapshot: DemoSnapshot = {
    version:2,revision:0,
    fields:fields.map(f => ({id:f.id,name:f.name,area:f.area,cadastralNumber:f.cadastralNumber ?? null,coordinates:f.coordinates})),
    crops:JSON.parse(JSON.stringify(LEGACY_CROPS)),equipment:JSON.parse(JSON.stringify(LEGACY_EQUIPMENT)),
    seasons:LEGACY_SEASONS.map(s => ({...s})),
    plantings:[],operations:[],harvests:[],
  };
  function planting(fieldId: string, cropId: string, year: number, area?: number) {
    const field = fields.find(f => f.id === fieldId), crop = snapshot.crops.find(c => c.id === cropId);
    if (!field || !crop) domainError('Старая запись ссылается на неизвестное поле или культуру');
    const seasonId = `demo-season-${year}`;
    const existing = snapshot.plantings.find(p => p.fieldId === fieldId && p.seasonId === seasonId);
    if (existing && existing.cropId !== cropId) domainError('Конфликт культур одного поля и сезона: перенос остановлен');
    if (existing) return existing;
    const result = {id:`demo-planting-${year}-${fieldId}`,fieldId,seasonId,cropId,area:area ?? field!.area,plannedYield:crop!.plannedYield};
    snapshot.plantings.push(result); return result;
  }
  fields.forEach(f => planting(f.id,f.currentCrop!.id,2026));
  for (const o of operations) {
    const field = fields.find(f => f.id === o.fieldId);
    if (!field) domainError('Поле старой операции отсутствует');
    if (o.date < '2025-09-01' || o.date > '2026-12-31') domainError('Дата старой операции вне известного сезона 2026 (2025-09-01–2026-12-31). Нужен ручной разбор резервной копии; новый сезон автоматически не создаётся.');
    const p = planting(o.fieldId,o.cropId ?? field!.currentCrop!.id,2026);
    const calendarStatus = o.calendarStatus ?? (o.status === 'Факт' ? 'Выполнено' : 'Запланировано');
    const op: StoredOperation = {id:o.id,plantingId:p.id,type:o.type,plannedDate:o.date,plannedTimeStart:o.timeStart ?? null,plannedTimeEnd:o.timeEnd ?? null,
      calendarStatus,actualDate:calendarStatus === 'Запланировано' ? null : o.date,
      actualTimeStart:calendarStatus === 'Запланировано' ? null : o.timeStart ?? null,actualTimeEnd:calendarStatus === 'Запланировано' ? null : o.timeEnd ?? null,
      description:o.description ?? null,equipmentIds:o.equipmentId ? [o.equipmentId] : []};
    snapshot.operations.push(op);
  }
  for (const h of LEGACY_HARVESTS) {
    // Original browser harvest mass is already tonnes. Historical area comes from
    // that same browser fixture, never a server record sharing its ID (notably h3).
    const historicalArea = LEGACY_FIELDS.find(f => f.id === h.fieldId)!.area;
    const p = planting(h.fieldId,h.cropId,LEGACY_HARVEST_SEASONS[h.id],historicalArea);
    snapshot.harvests.push({id:h.id,plantingId:p.id,date:h.date,grossHarvest:h.grossHarvest,harvestedArea:historicalArea,grainQuality:h.grainQuality});
  }
  validateSnapshot(snapshot); return snapshot;
}
