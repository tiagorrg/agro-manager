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
    field,
    crop: relatedCrop(row),
  };
}
module.exports = { harvest };
