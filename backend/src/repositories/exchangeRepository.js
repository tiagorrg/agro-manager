// Physical records only: preserve pg NUMERIC/DATE/TIME strings and stored labels.
// Identifiers are a closed map, never supplied by an XML document.
const queries = {
  fields: 'SELECT id,name,area,cadastral_number AS "cadastralNumber",coordinates FROM core.fields ORDER BY id COLLATE "C"',
  crops: 'SELECT id,name,code,vegetation_period AS "vegetationPeriod",planned_yield AS "plannedYield" FROM core.crops ORDER BY id COLLATE "C"',
  seasons: 'SELECT id,name,date_start AS "dateStart",date_end AS "dateEnd" FROM core.seasons ORDER BY id COLLATE "C"',
  operationTypes: 'SELECT code,name FROM core.operation_types ORDER BY code COLLATE "C"',
  equipment: 'SELECT id,name,type,model,reg_number AS "regNumber" FROM core.equipment ORDER BY id COLLATE "C"',
  plantings: 'SELECT id,field_id AS "fieldId",season_id AS "seasonId",crop_id AS "cropId",area,planned_yield AS "plannedYield" FROM core.plantings ORDER BY id COLLATE "C"',
  operations: `SELECT id,planting_id AS "plantingId",type_code AS type,
    planned_date AS "plannedDate",planned_time_start AS "plannedTimeStart",planned_time_end AS "plannedTimeEnd",
    calendar_status AS "calendarStatus",actual_date AS "actualDate",actual_time_start AS "actualTimeStart",
    actual_time_end AS "actualTimeEnd",description FROM core.operations ORDER BY id COLLATE "C"`,
  harvests: 'SELECT id,planting_id AS "plantingId",date,gross_t AS "massTonnes",harvested_area AS "harvestedArea",grain_quality AS "grainQuality" FROM core.harvests ORDER BY id COLLATE "C"',
  operationEquipment: 'SELECT operation_id AS "operationId",equipment_id AS "equipmentId" FROM core.operation_equipment ORDER BY operation_id COLLATE "C",equipment_id COLLATE "C"',
};
async function readDataset(client) {
  const dataset = {};
  for (const [collection, query] of Object.entries(queries))
    dataset[collection] = (await client.query(query)).rows;
  return dataset;
}
module.exports = { readDataset };
