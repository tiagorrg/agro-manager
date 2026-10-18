async function seedSeasonFixture(db) {
  await db.query(`INSERT INTO core.fields(id,name,area) VALUES ('f','Поле из БД',100),('empty','Пар',50);
    INSERT INTO core.crops(id,name,code,vegetation_period) VALUES ('w','Пшеница','W',200),('r','Рожь','R',180);
    INSERT INTO core.seasons VALUES ('s','2026','2025-09-01','2026-12-31'),('old','2025','2024-09-01','2025-08-31'),('future','2027','2027-01-01','2027-12-31');
    INSERT INTO core.plantings(id,field_id,season_id,crop_id,area) VALUES ('p','f','s','w',80),('po','f','old','r',60),('pf','f','future','r',90);
    INSERT INTO core.equipment(id,name,type,model,reg_number) VALUES ('e1','Комбайн','harvester','M1','A1'),('e2','Трактор','tractor','M2','A2');
    INSERT INTO core.operations(id,planting_id,type_code,planned_date,calendar_status,actual_date) VALUES
      ('done','p','Уборка','2026-06-01','Выполнено','2026-06-09'),
      ('started','p','Обработка','2026-05-01','В процессе','2026-06-08'),
      ('plan','p','Посев','2026-05-01','Запланировано',null),
      ('op37','po','Уборка','2025-06-09','Выполнено','2025-06-09'),
      ('future-op','pf','Посев','2027-05-01','Запланировано',null);
    INSERT INTO core.operation_equipment(operation_id,equipment_id) VALUES ('done','e2'),('done','e1');
    INSERT INTO core.harvests(id,planting_id,date,gross_t,harvested_area) VALUES
      ('h1','p','2026-06-09',10,10),('h2','p','2026-06-10',20,40),('ho','po','2025-06-09',12,60),('hf','pf','2027-06-09',90,90);`);
}
module.exports = {
  seedSeasonFixture
};
