const { asIsoDate: d } = require('./numericDate');
const { equipment, relatedCrop } = require('./referenceDataPresenter');
// Read projection shared by field detail and the later operation service.
function operation(row, field) {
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
    date: d(row.planned_date),
    plannedTimeStart: row.planned_time_start,
    plannedTimeEnd: row.planned_time_end,
    timeStart: row.planned_time_start,
    timeEnd: row.planned_time_end,
    actualDate: row.actual_date === null ? null : d(row.actual_date),
    actualTimeStart: row.actual_time_start,
    actualTimeEnd: row.actual_time_end,
    description: row.description,
    equipmentIds: equipmentList.map(e => e.id),
    equipmentList,
    equipmentId: equipmentList.length === 1 ? equipmentList[0].id : null,
    equipment: equipmentList.length === 1 ? equipmentList[0] : null,
    field,
    crop: relatedCrop(row),
  };
}
module.exports = { operation };
