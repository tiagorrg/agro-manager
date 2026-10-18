const fields = require('../data/fields');
const crops = require('../data/crops');
const equipment = require('../data/equipment');
const operations = require('../data/operations');
const harvests = require('../data/harvests');

const TABLES = {
  fields: 'fields', crops: 'crops', seasons: 'seasons', plantings: 'plantings',
  operationTypes: 'operation_types', equipment: 'equipment', operations: 'operations',
  operationEquipment: 'operation_equipment', harvests: 'harvests', operationAudit: 'operation_audit',
};

function invalid(details) {
  return Object.assign(new Error('Манифест переноса не соответствует исходным backend-данным'), {
    code: 'SEED_INVALID_MANIFEST', details,
  });
}

function validate(manifest) {
  const errors = [];
  const differences = [];
  if (!manifest || manifest.version !== 1 || manifest.units?.mass !== 't' || manifest.units?.area !== 'ha' || manifest.units?.yield !== 'centner/ha') {
    throw invalid(['Expected manifest version 1, mass t, area ha, yield centner/ha']);
  }
  for (const key of ['seasons','plantings','operations','harvests']) {
    if (!Array.isArray(manifest[key]) || manifest[key].some((row) => !row || typeof row.id !== 'string')) {
      throw invalid([`${key}: expected explicit rows with string IDs`]);
    }
  }
  const byId = (rows, label) => {
    const map = new Map(rows.map((row) => [row.id, row]));
    if (map.size !== rows.length) errors.push(`${label}: duplicate IDs`);
    return map;
  };
  const fieldMap = byId(fields, 'source fields');
  const cropMap = byId(crops, 'source crops');
  const equipmentMap = byId(equipment, 'source equipment');
  const seasonMap = byId(manifest.seasons, 'seasons');
  const plantingMap = byId(manifest.plantings, 'plantings');
  if (manifest.seasons.length !== 5 || manifest.plantings.length !== 50) errors.push('Expected 5 seasons and 50 plantings');
  for (const year of [2022,2023,2024,2025,2026]) {
    const season = seasonMap.get(`season${year}`);
    if (!season || season.name !== String(year) || season.dateStart !== `${year-1}-09-01` || season.dateEnd !== `${year}-12-31`) {
      errors.push(`season${year}: expected explicit historical interval`);
    }
    for (const field of fields) {
      if (manifest.plantings.filter((p) => p.fieldId === field.id && p.seasonId === `season${year}`).length !== 1) {
        errors.push(`${field.id}/season${year}: expected exactly one planting`);
      }
    }
  }
  for (const p of manifest.plantings) {
    const field = fieldMap.get(p.fieldId);
    const crop = cropMap.get(p.cropId);
    const expectedPlan = p.seasonId === 'season2026' ? crop?.plannedYield : null;
    if (!field || !crop || !seasonMap.has(p.seasonId) || p.area !== field.area || p.plannedYield !== expectedPlan || !p.reconstruction) {
      errors.push(`${p.id}: missing reference or invalid reconstructed area/plan`);
    }
    if (p.seasonId === 'season2026' && field?.currentCrop?.id !== p.cropId) errors.push(`${p.id}: source current crop conflict`);
  }
  const checkRows = (mapped, source, label, check) => {
    const map = byId(mapped, label);
    const sourceMap = byId(source, `source ${label}`);
    if (map.size !== sourceMap.size || [...map.keys()].some((id) => !sourceMap.has(id))) errors.push(`${label}: incomplete or extra legacy IDs`);
    for (const row of source) {
      const mapping = map.get(row.id);
      if (!mapping) { errors.push(`${row.id}: missing mapping`); continue; }
      const planting = plantingMap.get(mapping.plantingId);
      const season = seasonMap.get(mapping.seasonId);
      if (!planting || !season || planting.seasonId !== mapping.seasonId || planting.fieldId !== row.fieldId || planting.cropId !== row.cropId) {
        errors.push(`${row.id}: inconsistent field/crop/planting/season mapping`);
        continue;
      }
      if (!mapping.reconstruction) errors.push(`${row.id}: missing reconstruction note`);
      check(row, mapping, season);
    }
  };
  checkRows(manifest.operations, operations, 'operations', (row, mapping, season) => {
    const actual = row.status === 'Факт' && ['В процессе','Выполнено'].includes(row.calendarStatus) ? row.date : null;
    if (mapping.sourceDate !== row.date || mapping.sourceStatus !== row.status || mapping.sourceCalendarStatus !== row.calendarStatus ||
        mapping.seasonId !== 'season2026' || mapping.plannedDate !== row.date || mapping.actualDate !== actual ||
        row.date < season.dateStart || row.date > season.dateEnd ||
        !['Запланировано','В процессе','Выполнено'].includes(row.calendarStatus) ||
        !['Посев','Обработка','Уборка','ВнесениеУдобрений'].includes(row.type) ||
        (row.equipmentId && !equipmentMap.has(row.equipmentId))) {
      errors.push(`${row.id}: invalid operation date/status/type/equipment`);
    }
  });
  checkRows(manifest.harvests, harvests, 'harvests', (row, mapping, season) => {
    const area = fieldMap.get(row.fieldId)?.area;
    const calculatedYield = row.grossHarvest * 10 / mapping.harvestedArea;
    const massDifferenceT = row.grossHarvest - row.yield * mapping.harvestedArea / 10;
    if (mapping.sourceDate !== row.date || mapping.sourceGrossHarvest !== row.grossHarvest || mapping.sourceYield !== row.yield ||
        !Number.isFinite(row.yield) || !Number.isFinite(row.grossHarvest) || row.grossHarvest < 0 ||
        mapping.harvestedArea !== area || row.date < season.dateStart || row.date > season.dateEnd ||
        !Number.isFinite(calculatedYield) || Math.abs(massDifferenceT) > 0.05000001) {
      errors.push(`${row.id}: invalid reconstructed area, season date or mass/yield units`);
    }
    differences.push({ id: row.id, sourceYield: row.yield, calculatedYield, yieldDifference: calculatedYield-row.yield,
      grossT: row.grossHarvest, harvestedArea: mapping.harvestedArea, massDifferenceT });
  });
  if (errors.length) throw invalid(errors);
  return differences;
}

// Call inside db.withTransaction(..., { isolation: 'SERIALIZABLE' }).
// It never opens a nested transaction; the caller rolls back any failed insert.
async function seedLegacy(client, manifest) {
  const differences = validate(manifest);
  // Fixed ordering serializes seed attempts and prevents concurrent domain writes.
  await client.query(`LOCK TABLE ${Object.values(TABLES).sort().map((table) => `core.${table}`).join(', ')} IN EXCLUSIVE MODE`);
  for (const [key, table] of Object.entries(TABLES)) {
    if (key === 'operationTypes') continue;
    if ((await client.query(`SELECT EXISTS(SELECT 1 FROM core.${table}) AS populated`)).rows[0].populated) {
      throw Object.assign(new Error('Загрузка требует пустых предметных таблиц; данные не изменены'), { code: 'SEED_NOT_EMPTY', table });
    }
  }
  // Identifiers below are internal constants; every source value is parameterized.
  const insert = (table, columns, values) => client.query(
    `INSERT INTO core.${table} (${columns}) VALUES (${values.map((_, i) => `$${i+1}`).join(',')})`, values,
  );
  for (const f of fields) await insert('fields', 'id,name,area,cadastral_number,coordinates', [f.id,f.name,f.area,f.cadastralNumber ?? null,f.coordinates ?? null]);
  for (const c of crops) await insert('crops', 'id,name,code,vegetation_period,planned_yield', [c.id,c.name,c.code,c.vegetationPeriod,c.plannedYield ?? null]);
  for (const s of manifest.seasons) await insert('seasons', 'id,name,date_start,date_end', [s.id,s.name,s.dateStart,s.dateEnd]);
  for (const p of manifest.plantings) await insert('plantings', 'id,field_id,season_id,crop_id,area,planned_yield', [p.id,p.fieldId,p.seasonId,p.cropId,p.area,p.plannedYield]);
  for (const e of equipment) await insert('equipment', 'id,name,type,model,reg_number', [e.id,e.name,e.type,e.model,e.regNumber ?? null]);
  const operationMappings = new Map(manifest.operations.map((m) => [m.id,m]));
  for (const o of operations) {
    const m = operationMappings.get(o.id);
    await insert('operations', 'id,planting_id,type_code,planned_date,planned_time_start,planned_time_end,calendar_status,actual_date,actual_time_start,actual_time_end,description',
      [o.id,m.plantingId,o.type,m.plannedDate,o.timeStart ?? null,o.timeEnd ?? null,o.calendarStatus,m.actualDate,
        m.actualDate ? o.timeStart ?? null : null,m.actualDate ? o.timeEnd ?? null : null,o.description ?? null]);
    if (o.equipmentId) await insert('operation_equipment', 'operation_id,equipment_id', [o.id,o.equipmentId]);
  }
  const harvestMappings = new Map(manifest.harvests.map((m) => [m.id,m]));
  for (const h of harvests) {
    const m = harvestMappings.get(h.id);
    await insert('harvests', 'id,planting_id,date,gross_t,harvested_area,grain_quality', [h.id,m.plantingId,h.date,h.grossHarvest,m.harvestedArea,h.grainQuality ?? null]);
  }
  const counts = {};
  for (const [key,table] of Object.entries(TABLES)) counts[key] = (await client.query(`SELECT count(*)::int AS n FROM core.${table}`)).rows[0].n;
  return { counts, differences };
}

module.exports = { seedLegacy };
