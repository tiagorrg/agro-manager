const { asFiniteNumber: n } = require('./numericDate');
const { planting } = require('./referenceDataPresenter');
function storedField(row) {
  return {
    id: row.id,
    name: row.name,
    area: row.area,
    cadastralNumber: row.cadastral_number,
    coordinates: row.coordinates,
  };
}
function physicalField(row) {
  return { ...storedField(row), area: n(row.area) };
}
function field(row, seasonId = null) {
  return {
    ...physicalField(row),
    seasonId,
    planting: row.planting_id
      ? planting({
          id: row.planting_id,
          field_id: row.id,
          season_id: row.season_id,
          crop_id: row.crop_id,
          area: row.planting_area,
          planned_yield: row.planned_yield,
        })
      : null,
    currentCrop: row.planting_id
      ? { id: row.crop_id, name: row.crop_name }
      : null,
  };
}
// Child query rows carry the physical field plus seasonal planting context.
function relatedField(row) {
  return field(
    {
      ...row.field_record,
      ...row,
      id: row.field_id,
      area: row.field_record.area,
      name: row.field_record.name,
    },
    row.season_id,
  );
}
module.exports = { storedField, physicalField, field, relatedField };
