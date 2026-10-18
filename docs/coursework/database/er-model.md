# ER-модель и реляционная схема

Одно хозяйство задаётся границей приложения. Поле существует независимо от посевов.
Посев — сочетание поля, явно заданного сезона и одной культуры; для пары поле/сезон
не более одной записи. Сезон может пересекать границу года и пересекаться по датам
с другими сезонами: уникален его ID, а не календарный год.

```mermaid
erDiagram
    FIELDS ||--o{ PLANTINGS : field_id
    SEASONS ||--o{ PLANTINGS : season_id
    CROPS ||--o{ PLANTINGS : crop_id
    PLANTINGS ||--o{ OPERATIONS : planting_id
    OPERATION_TYPES ||--o{ OPERATIONS : type_code
    PLANTINGS ||--o{ HARVESTS : planting_id
    OPERATIONS ||--o{ OPERATION_EQUIPMENT : operation_id
    EQUIPMENT ||--o{ OPERATION_EQUIPMENT : equipment_id
    FIELDS { text id PK }
    SEASONS { text id PK }
    CROPS { text id PK }
    PLANTINGS { text id PK }
    OPERATIONS { text id PK }
    OPERATION_TYPES { text code PK }
    HARVESTS { text id PK }
    EQUIPMENT { text id PK }
    OPERATION_EQUIPMENT {
      text operation_id PK,FK
      text equipment_id PK,FK
    }
    OPERATION_AUDIT {
      text id PK
      text operation_id
      jsonb before_snapshot
      jsonb after_snapshot
    }
```

Аудит имеет логическую ссылку operation_id, но намеренно **не FK**: историческое
событие должно переживать удаление работы. Снимок содержит её прежние справочные
данные и назначения, поэтому не зависит от последующих переименований.

## Переход к отношениям core

PK — первичный ключ; AK — альтернативный уникальный ключ; стрелка — внешний ключ.
Все не перечисленные здесь типы/поля раскрыты в [словаре](data-dictionary.md).

| Отношение | PK | AK | FK и удаление |
|---|---|---|---|
| fields | id | cadastral_number (nullable) | — |
| crops | id | name; code | — |
| seasons | id | name | — |
| plantings | id | (field_id,season_id) | field_id→fields, season_id→seasons, crop_id→crops; RESTRICT |
| operation_types | code | name | — |
| equipment | id | reg_number (nullable) | — |
| operations | id | — | planting_id→plantings, type_code→operation_types; RESTRICT |
| operation_equipment | (operation_id,equipment_id) | — | operation_id→operations CASCADE, equipment_id→equipment RESTRICT |
| harvests | id | — | planting_id→plantings RESTRICT |
| operation_audit | id | — | нет FK, сохраняется после удаления |

N:M работы/техника преобразована в отдельное отношение назначений. У посева 0..N
работ и 0..N сборов; каждый сбор принадлежит ровно одному посеву. Масса/площадь
относятся к конкретному сбору, а не к повторяющейся записи всего посева.

## Аналитическая звезда

```mermaid
erDiagram
    DIM_FIELDS ||--o{ FACT_HARVESTS : field_id
    DIM_CROPS ||--o{ FACT_HARVESTS : crop_id
    DIM_SEASONS ||--o{ FACT_HARVESTS : season_id
    DIM_DATES ||--o{ FACT_HARVESTS : harvest_date
    FACT_HARVESTS {
      text harvest_id PK
      text planting_id
      numeric gross_t
      numeric harvested_area
    }
```

`dim_fields(id,name)`, `dim_crops(id,name,code)`,
`dim_seasons(id,name,date_start,date_end)`, `dim_dates(date,year,month,day)`.
`fact_harvests(harvest_id,planting_id,field_id,crop_id,season_id,harvest_date,gross_t,harvested_area)`.
`refresh_runs(id,completed_at,facts_count,gross_t)` фиксирует каждый успешный refresh.
PK измерений — id или date. Четыре FK факта ссылаются только на измерения analytics,
а planting_id сохраняет происхождение без FK. Связей analytics→core нет:
снимок должен оставаться целостным после изменения источника. Он заменяется
целиком в транзакции, metadata записывается после загрузки.

Техническое отношение `public.schema_migrations(version PK,checksum,applied_at)`
связывает состояние схемы с неизменяемыми SQL-файлами. Оно входит в dump, но не XML.
