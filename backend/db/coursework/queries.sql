-- Canonical backend seed only. Ordered distinct rows implement set semantics.
-- query: P01; operations: projection,selection,rename,sorting
SELECT DISTINCT name AS season FROM core.seasons WHERE name >= '2025' ORDER BY season;
-- query: P02; operations: projection,selection,rename,sorting
SELECT DISTINCT code AS crop FROM core.crops WHERE vegetation_period > 200 ORDER BY crop;
-- query: P03; operations: projection,selection,rename,sorting
SELECT DISTINCT id AS field FROM core.fields WHERE area < 80 ORDER BY field;
-- query: U01; operations: projection,selection,union,rename
SELECT name AS season FROM core.seasons WHERE name IN ('2022','2023')
UNION SELECT name AS season FROM core.seasons WHERE name IN ('2023','2024') ORDER BY season;
-- query: U02; operations: projection,selection,union,rename
SELECT code AS crop FROM core.crops WHERE planned_yield > 40
UNION SELECT code AS crop FROM core.crops WHERE vegetation_period < 200 ORDER BY crop;
-- query: U03; operations: projection,selection,union,rename
SELECT id AS field FROM core.fields WHERE id IN ('field1','field2')
UNION SELECT id AS field FROM core.fields WHERE id IN ('field2','field3') ORDER BY field;
-- query: I01; operations: projection,selection,intersection,rename
SELECT name AS season FROM core.seasons WHERE name IN ('2022','2023')
INTERSECT SELECT name AS season FROM core.seasons WHERE name IN ('2023','2024') ORDER BY season;
-- query: I02; operations: projection,selection,intersection,rename
SELECT code AS crop FROM core.crops WHERE planned_yield > 20
INTERSECT SELECT code AS crop FROM core.crops WHERE vegetation_period > 200 ORDER BY crop;
-- query: I03; operations: projection,selection,intersection,rename
SELECT id AS field FROM core.fields WHERE id IN ('field1','field2')
INTERSECT SELECT id AS field FROM core.fields WHERE id IN ('field2','field3') ORDER BY field;
-- query: D01; operations: projection,selection,difference,rename
SELECT name AS season FROM core.seasons WHERE name IN ('2022','2023')
EXCEPT SELECT name AS season FROM core.seasons WHERE name IN ('2023','2024') ORDER BY season;
-- query: D02; operations: projection,selection,difference,rename
SELECT code AS crop FROM core.crops WHERE planned_yield > 20
EXCEPT SELECT code AS crop FROM core.crops WHERE vegetation_period > 200 ORDER BY crop;
-- query: D03; operations: projection,selection,difference,rename
SELECT id AS field FROM core.fields WHERE id IN ('field1','field2')
EXCEPT SELECT id AS field FROM core.fields WHERE id IN ('field2','field3') ORDER BY field;
-- query: X01; operations: projection,selection,cross_join,rename
SELECT DISTINCT f.id AS field,c.code AS crop
FROM (SELECT id FROM core.fields WHERE id IN ('field1','field2')) AS f
CROSS JOIN (SELECT code FROM core.crops) AS c ORDER BY field,crop;
-- query: X02; operations: projection,selection,cross_join,rename
SELECT DISTINCT s.name AS season,c.code AS crop
FROM (SELECT name FROM core.seasons WHERE name='2026') AS s
CROSS JOIN (SELECT code FROM core.crops) AS c ORDER BY season,crop;
-- query: X03; operations: projection,selection,cross_join,rename
SELECT DISTINCT f.id AS field,s.name AS season
FROM (SELECT id FROM core.fields WHERE id='field1') AS f
CROSS JOIN (SELECT name FROM core.seasons WHERE name IN ('2025','2026')) AS s ORDER BY field,season;
-- query: J01; operations: projection,selection,conditional_join,rename
SELECT DISTINCT earlier.name AS earlier,later.name AS later
FROM core.seasons AS earlier JOIN core.seasons AS later ON earlier.date_end < later.date_start
WHERE earlier.name='2022' AND later.name IN ('2023','2024') ORDER BY earlier,later;
-- query: J02; operations: projection,selection,conditional_join,rename
SELECT DISTINCT small.id AS smaller,large.id AS larger
FROM core.fields AS small JOIN core.fields AS large ON small.area < large.area
WHERE small.id IN ('field1','field2') AND large.id IN ('field1','field2') ORDER BY smaller,larger;
-- query: J03; operations: projection,conditional_join,rename
SELECT DISTINCT low.code AS lower,high.code AS higher
FROM core.crops AS low JOIN core.crops AS high ON low.planned_yield < high.planned_yield ORDER BY lower,higher;
-- NATURAL JOIN operands expose exactly one shared column, the intended FK.
-- query: N01; operations: projection,selection,natural_join,rename
SELECT DISTINCT field_id,field_name
FROM (SELECT field_id FROM core.plantings WHERE season_id='season2026' AND field_id IN ('field1','field2')) AS p
NATURAL JOIN (SELECT id AS field_id,name AS field_name FROM core.fields) AS f ORDER BY field_id;
-- query: N02; operations: projection,selection,natural_join,rename
SELECT DISTINCT crop_id,crop_code
FROM (SELECT crop_id FROM core.plantings WHERE season_id='season2026' AND field_id IN ('field1','field2')) AS p
NATURAL JOIN (SELECT id AS crop_id,code AS crop_code FROM core.crops) AS c ORDER BY crop_id;
-- query: N03; operations: projection,selection,natural_join,rename
SELECT DISTINCT season_id,season_name
FROM (SELECT season_id FROM core.plantings WHERE field_id='field1' AND season_id IN ('season2025','season2026')) AS p
NATURAL JOIN (SELECT id AS season_id,name AS season_name FROM core.seasons) AS s ORDER BY season_id;
-- Grouping aggregates the planting grain; no harvest join can multiply area.
-- query: G01; operations: projection,rename,grouping,sorting
SELECT season_id AS season, count(*)::int AS plantings, sum(area)::text AS area
FROM core.plantings GROUP BY season_id ORDER BY season;
-- query: G02; operations: projection,selection,rename,grouping,sorting
SELECT field_id AS field, count(*)::int AS seasons, sum(area)::text AS area
FROM core.plantings WHERE field_id IN ('field1','field2') GROUP BY field_id ORDER BY sum(area) DESC,field;
-- query: G03; operations: projection,selection,rename,grouping,sorting
SELECT crop_id AS crop, count(*)::int AS fields, sum(area)::text AS area
FROM core.plantings WHERE season_id='season2026' GROUP BY crop_id ORDER BY crop;
