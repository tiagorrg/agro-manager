# Словарь данных

Источник истины — миграции001–004. `NN` означает NOT NULL; не помеченные NN поля
допускают SQL NULL. PK всегда NN. Строковые ID сохраняют legacy-значения; новые
предметные UUID приложение хранит как text. SQL DATE — календарная дата без
часового пояса; TIME(0) — время без долей секунд. TIMESTAMPTZ — момент времени.
NUMERIC сохраняет точные десятичные значения; DTO преобразуют их отдельно.

## Оперативная схема core

| Таблица | Поля, типы, смысл и ограничения |
|---|---|
| fields | **id** text PK; **name** text NN — название; **area** numeric(16,4) NN >0 га; **cadastral_number** text UNIQUE — кадастровый номер; **coordinates** jsonb — геометрия GeoJSON |
| crops | **id** text PK; **name** text NN UNIQUE — название; **code** text NN UNIQUE — код; **vegetation_period** integer NN >0 дней; **planned_yield** numeric(12,4) ≥0 ц/га — справочный план |
| seasons | **id** text PK; **name** text NN UNIQUE; **date_start**, **date_end** date NN; start≤end; явный интервал, не автоматически календарный год |
| plantings | **id** text PK; **field_id**, **season_id**, **crop_id** text NN FK; UNIQUE(field_id,season_id); **area** numeric(16,4) NN >0 га; **planned_yield** numeric(12,4) ≥0 ц/га — план этого посева |
| operation_types | **code** text PK; **name** text NN UNIQUE; фиксированные коды Посев, Обработка, Уборка, ВнесениеУдобрений |
| equipment | **id** text PK; **name**, **type**, **model** text NN; **reg_number** text UNIQUE |
| operations | **id** text PK; **planting_id** text NN FK; **type_code** text NN FK; **planned_date** date NN; **planned_time_start**, **planned_time_end** time(0); **calendar_status** text NN default Запланировано; **actual_date** date; **actual_time_start**, **actual_time_end** time(0); **description** text |
| operation_equipment | **operation_id**, **equipment_id** text NN FK; составной PK(operation_id,equipment_id) |
| harvests | **id** text PK; **planting_id** text NN FK; **date** date NN; **gross_t** numeric(16,4) NN ≥0 т; **harvested_area** numeric(16,4) NN >0 га; **grain_quality** text |
| operation_audit | **id** text PK; **operation_id** text NN, без FK; **action** text NN (INSERT/UPDATE/DELETE); **changed_at** timestamptz NN default clock_timestamp(); **before_snapshot**, **after_snapshot** jsonb — снимки события |

Дополнительные ограничения:

- NaN запрещён у всех числовых площадей/масс/урожайностей CHECK-условиями;
  конечная precision NUMERIC(p,s) отвергает ±Infinity и переполнение.
- calendar_status ∈ {Запланировано, В процессе, Выполнено}; «Выполнено» требует
  actual_date. В каждой паре start/end либо оба времени NULL, либо оба заполнены,
  end≥start. Календарная дата не смещается из-за TZ процесса.
- FK каталога и посева — ON DELETE RESTRICT. Удаление работы каскадно удаляет
  её назначения техники, но сохраняет события аудита.
- Триггеры проверяют area посева≤area поля и SUM(harvested_area)≤area посева,
  включение дат работ/сборов в интервал сезона и безопасность уменьшения площади/
  сужения сезона. Поле и сезон существующего посева неизменяемы; культуру нельзя
  менять после появления истории. Сбор нельзя перенести на другой посев.
- CHECK/FK проверяют серверные инварианты; GeoJSON и ограничения пользовательских
  строк дополнительно валидируются API. Наличие JSONB само по себе не проверяет
  правильность геометрии. Нет предположения о занятости техники или разделении полей.

## Аналитическая схема analytics

| Таблица | Поля и назначение |
|---|---|
| dim_fields | **id** text PK, **name** text NN — подпись поля на момент снимка |
| dim_crops | **id** text PK, **name**, **code** text NN — культура снимка |
| dim_seasons | **id** text PK, **name** text NN, **date_start**, **date_end** date NN; start≤end |
| dim_dates | **date** date PK, **year**, **month**, **day** integer NN; month1..12/day1..31; все части совпадают с EXTRACT из date |
| fact_harvests | **harvest_id** text PK, **planting_id** text NN — происхождение; **field_id**, **crop_id**, **season_id** text NN FK в измерения; **harvest_date** date NN FK→dim_dates.date; **gross_t** numeric(16,4) NN ≥0 т; **harvested_area** numeric(16,4) NN >0 га |
| refresh_runs | **id** uuid PK; **completed_at** timestamptz NN; **facts_count** integer NN ≥0; **gross_t** numeric NN ≥0, конечное число т |

Плановая урожайность и площадь посева не являются аддитивными мерами факта и не
дублируются. Масса и убранная площадь суммируются; урожайность группы вычисляется
SUM(gross_t)×10/SUM(harvested_area). Пустой срез не равен нулевой массе записанного
сбора. Все FK факта остаются внутри analytics; снимок читается без core joins.

## Технические данные и единицы

`public.schema_migrations`: **version** text PK — имя миграции;
**checksum** text NN — SHA-256 SQL; **applied_at** timestamptz NN default now().

| Величина | Единица | Хранение/преобразование |
|---|---|---|
| Площадь поля, посева, убранная площадь | гектар | numeric(16,4) |
| Масса сбора | тонна | numeric(16,4); 1т=10ц |
| Плановая/фактическая урожайность | центнер/гектар | план numeric(12,4); факт вычисляемый |
| Вегетационный период | сутки | целое положительное число |
| Дата сезона/работы/сбора | YYYY-MM-DD | DATE, явный сезон через FK |
| Время аудита/refresh | момент с TZ | TIMESTAMPTZ; HTTP ISO timestamp |

В XML массы и decimal-значения сериализуются строками без потери SQL precision;
`massUnit="t"`, `areaUnit="ha"`, `yieldUnit="c/ha"`. SQL backup сохраняет и аудит,
и analytics, и реестр; XML этих технических/исторических слоёв не содержит.
