const { field: presentField } = require('./fieldsPresenter');
const { asFiniteNumber: n, asIsoDate: d } = require('./numericDate');
const { relatedCrop } = require('./referenceDataPresenter');
function harvest(row, field) {
  return {
    id: row.id,
    plantingId: row.planting_id,
    seasonId: row.season_id,
    fieldId: row.field_id,
    cropId: row.crop_id,
    date: d(row.date),
    grossHarvest: n(row.gross_t),
    harvestedArea: n(row.harvested_area),
    yield: n(row.yield),
    grainQuality: row.grain_quality,
    field:
      field ??
      presentField(
        {
          ...row.field_record,
          ...row,
          id: row.field_id,
          area: row.field_record.area,
          name: row.field_record.name,
        },
        row.season_id,
      ),
    crop: relatedCrop(row),
  };
}
function storedHarvest(row) {
  return {
    id: row.id,
    plantingId: row.planting_id,
    date: d(row.date),
    grossHarvest: row.gross_t,
    harvestedArea: row.harvested_area,
    grainQuality: row.grain_quality,
  };
}
module.exports = { harvest, storedHarvest };
