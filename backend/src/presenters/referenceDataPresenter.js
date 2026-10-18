const { asFiniteNumber, asIsoDate } = require('./numericDate');

// Stored records are camelCase and keep exact pg NUMERIC strings for XML.
function storedCrop(row) {
  return {
    id: row.id,
    name: row.name,
    code: row.code,
    vegetationPeriod: row.vegetation_period,
    plannedYield: row.planned_yield,
  };
}
function crop(row) {
  return {
    ...storedCrop(row),
    vegetationPeriod: asFiniteNumber(row.vegetation_period),
    plannedYield:
      row.planned_yield === null ? null : asFiniteNumber(row.planned_yield),
  };
}
function relatedCrop(row) {
  return crop({
    id: row.crop_id,
    name: row.crop_name,
    code: row.crop_code,
    vegetation_period: row.vegetation_period,
    planned_yield: row.crop_planned_yield,
  });
}
function season(row) {
  return {
    id: row.id,
    name: row.name,
    dateStart: asIsoDate(row.date_start),
    dateEnd: asIsoDate(row.date_end),
  };
}
function equipment(row) {
  return {
    id: row.id,
    name: row.name,
    type: row.type,
    model: row.model,
    regNumber: row.reg_number,
  };
}
function storedPlanting(row) {
  return {
    id: row.id,
    fieldId: row.field_id,
    seasonId: row.season_id,
    cropId: row.crop_id,
    area: row.area,
    plannedYield: row.planned_yield,
  };
}
function planting(row) {
  return {
    ...storedPlanting(row),
    area: asFiniteNumber(row.area),
    plannedYield:
      row.planned_yield === null ? null : asFiniteNumber(row.planned_yield),
  };
}
module.exports = {
  crop,
  storedCrop,
  relatedCrop,
  season,
  equipment,
  planting,
  storedPlanting,
};
