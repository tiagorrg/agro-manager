const { field: presentField } = require('./fieldsPresenter');
const { asIsoDate: d } = require('./numericDate');
const { equipment, relatedCrop } = require('./referenceDataPresenter');
// Read projection shared by field detail and the later operation service.
function operation(row, field) {
  const actual =
    row.calendar_status !== 'Запланировано' && row.actual_date !== null;
  const equipmentList = row.equipment_list.map(equipment);
  return {
    id: row.id,
    plantingId: row.planting_id,
    seasonId: row.season_id,
    fieldId: row.field_id,
    cropId: row.crop_id,
    type: row.type_code,
    calendarStatus: row.calendar_status,
    status: row.calendar_status === 'Запланировано' ? 'План' : 'Факт',
    plannedDate: d(row.planned_date),
    date: d(actual ? row.actual_date : row.planned_date),
    plannedTimeStart: row.planned_time_start,
    plannedTimeEnd: row.planned_time_end,
    timeStart: actual ? row.actual_time_start : row.planned_time_start,
    timeEnd: actual ? row.actual_time_end : row.planned_time_end,
    actualDate: row.actual_date === null ? null : d(row.actual_date),
    actualTimeStart: row.actual_time_start,
    actualTimeEnd: row.actual_time_end,
    description: row.description,
    equipmentIds: equipmentList.map(e => e.id),
    equipmentList,
    equipmentId: equipmentList.length === 1 ? equipmentList[0].id : null,
    equipment: equipmentList.length === 1 ? equipmentList[0] : null,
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
function storedOperation(row) {
  return {
    id: row.id,
    plantingId: row.planting_id,
    type: row.type_code,
    plannedDate: d(row.planned_date),
    plannedTimeStart: row.planned_time_start,
    plannedTimeEnd: row.planned_time_end,
    calendarStatus: row.calendar_status,
    actualDate: row.actual_date === null ? null : d(row.actual_date),
    actualTimeStart: row.actual_time_start,
    actualTimeEnd: row.actual_time_end,
    description: row.description,
    equipmentIds: row.equipment_list.map(e => e.id),
  };
}
module.exports = { operation, storedOperation };
