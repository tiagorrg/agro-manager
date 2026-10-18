# Серверная база данных Agro Manager: отчёт о выполнении

Дата среза: 18 октября 2026 года. Текущий этап: F01 — учебный SQL-комплект, модели данных и проверенный native backup/restore. A03 добавил OLAP UI. Общая приёмка F02 и основной migration004/refresh ещё впереди.

## Введение и границы работы

Объект автоматизации — учёт сельскохозяйственного производства КФХ «Тёплый Стан»
в веб-приложении Agro Manager. Цель работы — заменить оперативные
массивы backend постоянной реляционной БД и подготовить учебные SQL/XML/OLAP-артефакты.
Публичная статическая demo-сборка должна сохранить автономность.

Перечень восьми обязательных направлений взят из введения задания
«Лаб _ББД_2025.docx» и подтверждён пользователем; web-клиент CRUD допускается.
Наличие утверждённого плана не считается выполнением этих направлений.

| № | Требование | Фактическое состояние на F01 |
|---|---|---|
| 1 | ER-модель и переход к реляционной модели | [ER-диаграмма и реляционная схема](er-model.md), [словарь](data-dictionary.md), [нормализация](normalization.md) соответствуют миграциям001–004; диаграммы в Mermaid, без заявления об оформленном Word |
| 2 | Реализация БД в серверной СУБД | PostgreSQL 17.11: реестр миграций и предметная схема core применены в основной БД |
| 3 | Заполнение базы данных | Явный backend seed применён: 10 полей, 5 сезонов, 50 посевов, 50 операций, 40 сборов; отдельные SQL-тесты работают в _test |
| 4 | Не менее трёх SQL-запросов на операцию реляционной алгебры, кроме деления; запрос может покрывать несколько операций | F01:21 исполняемый SELECT; по≥3 IDs на каждую операцию, CROSS/θ/NATURAL JOIN раздельно; [coverage и независимые ожидаемые значения](query-coverage.md), read-only checker PASS на source и restore |
| 5 | Хранимые процедуры и триггеры | C03: процедура регистрации сбора, SQL guards и аудит; C05: HTTP-сервисы используют процедуру и те же ограничения |
| 6 | Клиент с CRUD | C09: полный web CRUD сезонов/культур/техники/полей/посевов/операций/сборов; PostgreSQL browser2/2 и автономное demo browser5/5 PASS, включая calendar completion, историю, карту и DOCX. Это локальная приёмка, не production deployment |
| 7 | Экспорт и импорт XML | X01–X03: формат v1, PostgreSQL/HTTP и клиент `/data-exchange` реализованы; браузером подтверждены export→пустая test DB→import, repeat skip, отказ без изменения данных и DOCX-регрессия. Demo явно блокирует серверный XML без сети |
| 8 | Хранилище данных и OLAP | A01–A03: шесть таблиц analytics, атомарный refresh, куб/детализация/HTTP и UI; локальные PostgreSQL E2E6/6, demo7/7 A03 PASS; F01 переносит40фактов и metadata. Основная004/refresh и F02 ещё впереди |

## Методика и исходное состояние

Работа ведётся в отдельном worktree и ветке `feat/postgresql-coursework`,
исходный commit `20c4a43`. Перед C01 контроллер подтвердил исходные проверки:
TypeScript — PASS, frontend Jest — 8/8, существующие backend document-тесты — 2/2.
Эти результаты характеризуют исходный код, а не готовность миграции.

Для C01 применён TDD: сначала создан набор интеграционных требований, получен
ожидаемый отказ из-за отсутствующего DB-модуля, затем реализована инфраструктура.
SQL исполняется настоящим сервером PostgreSQL, без подмены БД mock-объектами.
Тесты используют отдельную БД с именем, оканчивающимся `_test`, и выполняются
последовательно. Сброс основной БД запрещён.

## Реализованная инфраструктура C01

- `createApp({db})` отделяет создание Express-приложения от открытия порта;
  обработчики получают подключение через `app.locals.db`.
- `createDatabase(config)` создаёт `pg` pool и возвращает
  `{query,withTransaction,end,pool}`. Версия `pg` в lockfile — 8.23.1, Node.js — 22.15.0.
- `db.withTransaction(callback,{isolation,retries})` выполняет весь блок на одном
  client; rollback и release обязательны. Повтор допускается только для `40001`
  и `40P01`, максимум три попытки. Внешние побочные эффекты в callback запрещены.
- `migrate(client,migrationDir)` читает `backend/db/migrations`, сравнивает
  SHA-256 с `public.schema_migrations`, держит advisory lock и применяет каждую
  новую миграцию в отдельной транзакции вместе с записью реестра. C01 не создаёт
  предметные SQL-файлы; два запуска `db:migrate` завершились успешно.
- `/health` сохраняет `{status:'ok'}` и проверяет доступность HTTP-приложения.
  `/health/db` выполняет `SELECT 1`; недоступная БД даёт 503 в общем JSON-формате.
- `SIGINT`/`SIGTERM` закрывают HTTP-сервер, затем pool. Проверка реальным дочерним
  процессом: успешный HTTP/SQL-запрос, SIGTERM, код выхода 0, порт закрыт.

Для C02 и следующих этапов доступны `resetTestDatabase() -> db`,
`startTestApp({db}) -> {url,close}`, `closeTestDatabase()` из
`backend/test/helpers/testDatabase.js`. Reset читает только `TEST_DATABASE_URL`,
проверяет суффикс и фактическое имя БД перед очисткой `analytics`, `core`, `public`, применяет
миграции заново. Для сценария конкуренции можно получить два клиента через
`await db.pool.connect()`, обязательно освободив их в `finally`.
Вызов runner выполняется на checked-out client, вне предметной транзакции.
Уровни для будущих предметных записей — `SERIALIZABLE`; согласованное чтение —
`REPEATABLE READ READ ONLY`. Это контракт для последующих этапов, а не уже
проверенные предметные правила.

## Проверки C01 и ограничения окружения

Сначала `node --env-file=backend/.env.local --test backend/test/databaseInfrastructure.test.js`
получил ожидаемый RED: 12 неуспешных тестов, `MODULE_NOT_FOUND ../src/db/pool`,
ни одного подключения к БД. После реализации focused-запуск
`npm --prefix backend test -- test/databaseInfrastructure.test.js` дал 12/12 PASS:
commit, rollback, полный повтор по двум SQLSTATE, ограничение повторов,
release client, read-only isolation, идемпотентность и checksum миграций,
откат неуспешной миграции, защита от неверного URL, HTTP health и 503 при отказе БД.
Полный backend-запуск до исправления замечания review `npm --prefix backend test`: **14/14 PASS**,
включая два существующих document-теста, без пропусков и ошибок. Отдельная
проверка двумя реальными клиентами одновременно подтвердила сериализацию runner:
оба запуска успешны, SQL-эффект применён один раз. После проверки тестовая БД
возвращена helper-ом к состоянию миграций.

После review C01 добавлена безопасная диагностика отказов idle-соединений pool:
в журнал попадает только проверенный SQLSTATE/системный код, неизвестный формат
заменяется `UNKNOWN`; URI, credentials и исходное сообщение не выводятся.
Тест `idle PostgreSQL failures log only a safe error code` завершает настоящую
idle-сессию PostgreSQL из другого соединения и проверяет код `57P01`, затем
проверяет подавление искусственного сообщения и code с URI/паролем.
Сначала тест получил RED (журнал пуст), после исправления focused-запуск
`npm --prefix backend test -- test/databaseInfrastructure.test.js` дал **13/13 PASS**,
без диагностического шума. Теперь в backend 15 тестов; полный набор после этого
узкого исправления не перезапускался, предыдущий результат 14/14 относится к
предыдущей редакции.

Реальная тестовая среда: нативная PostgreSQL 17.11 на `127.0.0.1:55432`,
отдельные `agro_manager` и `agro_manager_test`. URL хранятся только в игнорируемом
`backend/.env.local` и не публикуются. `compose.db.yml` описывает постоянную
основную БД и тестовую БД в `tmpfs`; `docker compose -f compose.db.yml config --quiet`
успешен. Запуск Compose-контейнеров не проверен: существующий root-owned
`Docker.raw` мешает запуску Docker Desktop. Права и диск не изменялись.

Registry-запрос `docker buildx imagetools inspect postgres:17` без daemon
подтвердил image index PostgreSQL 17.11:
`sha256:2d2b8998d31037bf721cfdf764d76ba74171b4fab3431b7f72c27c56ddbdf9e3`.
Получение manifest не является проверкой запуска контейнера.

`npm --prefix backend audit --json` вернул четыре предупреждения о существующих
зависимостях: body-parser (low), qs (moderate), path-to-regexp (high), proxy-addr
(critical). Эти версии не менялись при добавлении `pg`; вывод аудита сам по себе
не доказывает достижимую уязвимость приложения. Обновление сторонних зависимостей
не входит в C01 и требует отдельной проверки.

Context7 дважды завершился `fetch failed`; актуальная API-сигнатура pool/connect/
release/end дополнительно сверена с README/source установленного `pg` 8.23.1 и
`pg-pool`. Свежая онлайн-проверка документации этим инструментом не подтверждена.

## Предметная модель C02

Миграция `backend/db/migrations/001_core.sql` создаёт десять таблиц. Ключи
основных сущностей — `text`; у типов работ первичный ключ `code`, у назначений —
составной первичный ключ. Новые UUID в будущих CRUD создаёт backend; seed
сохраняет существующие ID и вводит стабильные `season2022`…`season2026`,
`planting-field1-2022`… для реконструированных записей.

| Таблица core | Хранимые атрибуты и связи |
|---|---|
| fields | id, name, area, cadastral_number UNIQUE nullable, coordinates jsonb; currentCrop не хранится |
| crops | id, name UNIQUE, code UNIQUE, vegetation_period, planned_yield nullable |
| seasons | id, name UNIQUE, date_start, date_end |
| plantings | id, field_id/season_id/crop_id FK, area, planned_yield; UNIQUE(field_id,season_id) |
| operation_types | code PK, name UNIQUE; Посев, Обработка, Уборка, ВнесениеУдобрений |
| equipment | id, name, type, model, reg_number UNIQUE nullable |
| operations | id, planting_id FK, type_code FK, planned_date/planned_time_start/planned_time_end, calendar_status, actual_date/actual_time_start/actual_time_end, description |
| operation_equipment | operation_id/equipment_id PK/FK; операция допускает несколько назначений |
| harvests | id, planting_id FK, date, gross_t, harvested_area, grain_quality nullable; yield не хранится |
| operation_audit | id, operation_id без FK, action, changed_at, before_snapshot/after_snapshot jsonb |

Площадь и масса — `numeric(16,4)`, плановая урожайность — `numeric(12,4)`;
локальные проверки запрещают отрицательные значения и `NaN`, площадь строго
положительна. Даты — `date`, интервалы времени — `time(0)`, время аудита —
`timestamptz`. Начало сезона не позже окончания; обе границы времени либо
отсутствуют, либо заполнены и упорядочены. Для «Выполнено» требуется actual_date.
Все зависимые FK имеют `ON DELETE RESTRICT`; единственное каскадное удаление —
назначения техники при удалении операции. Аудит не удаляется вместе с операцией.
В C02 строки аудита заполняются только явно: триггеры будут добавлены в C03.

Индексы покрывают FK посевов по сезону/культуре (поле покрыто UNIQUE-парой),
операции по посеву+плановой дате, типу и каждой дате, назначения по технике,
сборы по посеву+дате и дате, аудит по операции+времени.
Связи field/crop/season → planting → operations/harvests исключают независимое
дублирование fieldId/cropId в операциях и сборах. Сезонные интервалы пересекаются
намеренно; принадлежность задана явной ссылкой.

`createDatabase` использует parser OID 1082 только в создаваемом pool:
SQL DATE возвращается строкой `YYYY-MM-DD`, независимо от TZ процесса. Глобальные
`pg.types` и стандартный NUMERIC-parser не меняются. API-форматирование времени
и чисел остаётся задачей следующих этапов.

## Воспроизводимое заполнение C02

Manifest `backend/db/seeds/legacy-manifest.json` содержит 5 явных сезонов,
50 посевов, 50 соответствий операций и 40 соответствий сборов. Интервал каждого
сезона — 01.09 предыдущего года … 31.12 года урожая. Для каждого соответствия
указаны seasonId/plantingId и пояснение реконструкции; исходные даты, статусы,
масса и округлённая урожайность сохранены для сверки.
Исторический plannedYield явно null, план 2026 скопирован из справочника.
Площадь посева и сбора — реконструкция полной площади legacy-поля, а не
подтверждённый производственный факт. Плановая дата операции равна legacy.date;
фактическая равна ей только для legacy.status=«Факт» и calendarStatus «В процессе»/
«Выполнено». Время перенесено в соответствующий плановый/фактический интервал.
Статус выполнения берётся только из calendarStatus. op38/op39 сохраняют «В процессе»
и исходное пересечение назначений техники; контроль занятости не добавлен.

`seedLegacy(client,manifest) -> {counts,differences}` вызывается в
`db.withTransaction(...,{isolation:'SERIALIZABLE'})`; собственную транзакцию не
открывает. До SQL-записи проверяются полнота ID, соответствия поля/культуры/сезона,
реконструкция и согласованность единиц. Затем таблицы блокируются в постоянном
порядке. Любая непустая предметная таблица, включая аудит, вызывает SEED_NOT_EMPTY;
фиксированный operation_types не препятствует seed. Ошибка проверки —
SEED_INVALID_MANIFEST с массивом details. Ошибка поздней вставки откатывает весь seed.
Данные не удаляются и не перезаписываются. Demo 20/22 не импортируется и не
объединяется с backend 40/50 по совпадающим ID.

Команды фактически выполнены из корня с Node.js 22.15.0:

```bash
PATH=/opt/homebrew/opt/node@22/bin:$PATH npm --prefix backend run db:migrate
PATH=/opt/homebrew/opt/node@22/bin:$PATH npm --prefix backend run db:seed
```

В основной agro_manager получены counts: fields=10, crops=2, seasons=5,
plantings=50, operationTypes=4, equipment=7, operations=50, operationEquipment=50,
harvests=40, operationAudit=0. В отчёте seed 40 строк сравнения; максимум абсолютной
разницы массы с исходной округлённой урожайностью — 0.05 т. h1:
`gross_t=583.2000`, `harvested_area=120.5000`, вычисленная урожайность
`48.3983402489626556` ц/га. Повторный db:seed завершился с exit=1 и SEED_NOT_EMPTY;
последующая SQL-проверка подтвердила те же h1 и 40 сборов.

## Проверки C02

TDD RED: до реализации команда
`PATH=/opt/homebrew/opt/node@22/bin:$PATH npm --prefix backend test -- test/coreModel.test.js test/legacySeed.test.js`
дала 0/12 PASS, 12 FAIL: схема core пуста/отсутствует, модуль legacySeed отсутствует.
Первый GREEN выявил ошибку самого FK-теста: проверка отсутствующей культуры
одновременно нарушала UNIQUE(field_id,season_id). Тест уточнён, чтобы проверять
отсутствующий FK без конкурирующего нарушения. Затем C02+C01 focused дал 25/25 PASS.
Добавлены проверки частично заполненных независимых таблиц и атомарного отката
после поздней SQL-ошибки; C02 focused — 14/14 PASS, без пропусков и шума.
Финальный полный backend-запуск:
`PATH=/opt/homebrew/opt/node@22/bin:$PATH npm --prefix backend test` —
**29/29 PASS** (15 существующих и 14 новых), 0 FAIL, 0 SKIP; вывод без
диагностического шума. C01-миграционные проверки продолжают проходить с полным
каталогом миграций и относительными baseline counts.

Проверены десять таблиц/четыре кода, SQLSTATE 23505 для второго посева на поле
в сезоне и 23503 для отсутствующих FK, ограничения удаления/каскад назначений/
сохранение аудита, локальные CHECK, unique nullable номера, оба TZ UTC/Moscow,
безопасный reset core/analytics, единицы массы/площади, все исходные IDs,
статусы/даты/пересечения техники, полный manifest, отказ повторного seed и rollback.

DDL сверена с официальной HTML-документацией установленной PostgreSQL **17.11**:
`/opt/homebrew/opt/postgresql@17/share/doc/postgresql@17/html/` —
`sql-createtable.html`, `ddl-constraints.html`, `datatype-numeric.html`.
API per-pool parser проверено по установленным pg 8.23.1 (`client.js`,
`type-overrides.js`, `result.js`, pg-types textParsers.js). Онлайн-доступ Context7
ранее не сработал; подтверждение свежей онлайн-документации не заявляется.

## C03: предметная целостность и аудит, 18.10.2026

Добавлены миграции `002_core_rules.sql`, `003_operation_audit.sql`. Применённая
`001_core.sql` не изменялась. Десять таблиц и их столбцы сохранены: технические
столбцы или дополнительные сущности не добавлялись. Миграция 002 сначала
блокирует затронутые таблицы и проверяет старые строки, затем устанавливает guards.
Межстрочные правила реализованы VOLATILE triggers; локальные CHECK/FK/UNIQUE C02
продолжают действовать. Ошибки отсутствующего родителя — 23503, предметные — 23514.

Проверены `sum(harvested_area) <= planting.area <= field.area`, положительная
площадь, масса >= 0 и запрет NaN. Сбор и обе даты операции входят в явный сезон.
История блокирует несовместимое уменьшение площадей/диапазона сезона и смену
культуры. Поле/сезон посева и посев сбора неизменяемы; RESTRICT защищает родителей.
Сезоны по-прежнему могут пересекаться, включая границу года. Для поля разрешены
посевы разных сезонов; занятость техники не ограничивается, op38/op39 сохранены.

`core.register_harvest(p_id text,p_planting_id text,p_date date,p_mass_t numeric,
p_area_ha numeric,p_quality text)` вставляет сбор в транзакции вызывающего кода,
без собственного COMMIT. Нулевой урожай с положительной площадью допустим;
отсутствие сборов отдельно проверено как SQL NULL агрегата. Два сбора 10 т/2 га и
20 т/8 га дают `30.0000000000000000` ц/га по суммам массы и площади.

Порядок родительских блокировок дочерней записи — сезон → поле → посев.
Равнозначные UPDATE создают версии строк, не меняя данные: name у сезона/поля,
planned_yield у посева. Это заставляет старый REPEATABLE READ/SERIALIZABLE снимок
отказать с 40001; READ COMMITTED после блокировки получает свежую проверку
VOLATILE-функцией. Обычного SELECT FOR UPDATE для старых снимков недостаточно.
Владельцы field/season UPDATE уже блокируют свою строку и проверяют зависимые
строки; planting UPDATE блокирует свои родительские строки перед проверкой.
Прямые UPDATE/DELETE могут взять строку назначения раньше trigger и получить
40P01 при обратном порядке; инвариант при этом сохранён. Прикладные записи должны
использовать SERIALIZABLE и полный retry callback C01, максимум три попытки.
Консервативная блокировка сериализует записи одного сезона; нагрузка не измерялась.

Автоматический аудит: INSERT/UPDATE/DELETE операции, полный снимок посева, поля,
сезона, культуры и списка техники. Assignment-only INSERT/UPDATE/DELETE видимы;
перенос назначения даёт события обеих операций. Parent DELETE снимает snapshot
до каскада, каскад не создаёт UPDATE удалённой операции. Повторный пропущенный
INSERT ON CONFLICT DO NOTHING не оставляет ложного события. Audit откатывается
вместе с предметными данными. Пользователь не идентифицируется через demo-auth.
Аудит описывает SQL-события: одна пользовательская операция может дать несколько.

### Фактически выполненные проверки C03

TDD RED:
`PATH=/opt/homebrew/opt/node@22/bin:$PATH npm --prefix backend test -- test/coreRules.test.js test/operationAudit.test.js`
— **1 PASS / 14 FAIL**: отсутствовали доменные отказы, procedure и аудит; исходная
проверка rollback без событий проходила. Затем первый GREEN — 15/15 PASS.
Дополнительный RED для пропущенного duplicate assignment дал 6 PASS / 1 FAIL;
проверка найденного случая добавлена и исправлена до применения миграций на main.
C02+C03 focused — 32/32 PASS. После дополнительной проверки гонки смены культуры
и усиления rollback assertion полный backend запуск:
`PATH=/opt/homebrew/opt/node@22/bin:$PATH npm --prefix backend test`
— **48/48 PASS**, 0 FAIL, 0 SKIP, без диагностического шума.

Два checked-out client реально выполняют конкурентные транзакции. Для посева
100 га два сбора по 60 га: ровно одна успешная транзакция, итог `60.0000`.
Проверены READ COMMITTED, заранее установленные REPEATABLE READ snapshots,
SERIALIZABLE app retry; гонки сбора и уменьшения посева/сезона, изменения поля и
посева, UPDATE/DELETE сборов, смены культуры и истории, назначения техники.
Существующие C02-тесты усилены: сохранённый ручной audit плюс 3 автоматических
события; новый seed — 100 событий (50 INSERT + 50 assignment UPDATE), rollback
поздней SQL-ошибки проверяет также пустой audit. Triggers не отключались.

Миграции 002/003 применены в основной `agro_manager` на native PostgreSQL 17.11,
порт 55432. До/после миграций и после контрольного ROLLBACK совпали counts и MD5
канонических JSON всех строк каждой из десяти таблиц. Сохранены 10 полей,
2 культуры, 5 сезонов, 50 посевов, 4 типа, 7 единиц техники, 50 операций,
50 назначений, 40 сборов. Audit основной БД остался 0: история до C03 не выдумывается.
В отдельной откатываемой транзакции созданы тестовый посев, два сбора с 30 ц/га,
получен ожидаемый 23514 для превышения площади, создана/назначена/удалена операция
с 3 событиями аудита. После ROLLBACK совпали исходные hashes; seed не повторялся.

Обоснование из официальной локальной документации PostgreSQL 17.11:
`/opt/homebrew/opt/postgresql@17/share/doc/postgresql@17/html/transaction-iso.html`,
`trigger-datachanges.html`, `ddl-constraints.html`. Онлайн Context7/прокси ранее
были недоступны; онлайн-проверка документации не заявляется.

## C04: SQL-репозитории и HTTP CRUD, 18.10.2026

Реализованы PostgreSQL-backed `/fields`, `/crops`, `/seasons`, `/plantings`,
`/equipment`: GET list/detail, POST 201, partial PUT 200, DELETE 200
`{deleted:true}`. Новые записи получают строковый UUID; исходные legacy IDs
сохранены. `/fields/catalog` — физический справочник без сезонной проекции,
зарегистрированный до `/:id`. `/operation-types` возвращает четыре фиксированных
кода и имени; записи/удаления через HTTP нет.

Контроллеры только связывают HTTP и сервис. Фабрики `createFieldsService`,
`createCropsService`, `createSeasonsService`, `createPlantingsService`,
`createEquipmentService` получают `{db}`. Параметризованные репозитории принимают
один checked-out client первым аргументом. Запись и её DTO выполняются в одном
SERIALIZABLE callback; полный callback повторяется только для 40001/40P01,
максимум три попытки. Ограничения C02/C03 остаются в SQL, triggers не отключаются.

`resolveReadSeason` без ID выбирает максимум dateEnd, при равенстве id ASC;
явный отсутствующий ID даёт 404. Нет сезонов — пустые сезонные списки. Выбранный
сезон определяет посев и текущую культуру; без посева `currentCrop:null`,
`planting:null`. Физическое поле остаётся доступно по detail и catalog.
Карточка поля сохраняет operations/harvests из SQL только выбранного посева,
в одном REPEATABLE READ READ ONLY snapshot. Read-presenters операций и сборов
на C04 подготовлены для повторного использования; standalone endpoints перенесены на C05 ниже.

PUT поля остаётся partial. PUT посева изменяет area/plannedYield/cropId;
неизменные fieldId/seasonId можно повторить, смена запрещена. Несовместимое
уменьшение площади/сезона или смена культуры с историей отклоняются SQL-правилами;
операции не передвигаются каскадом. UNIQUE/FK не обходятся сервисами.

NUMERIC в HTTP DTO преобразуется явно в конечный number; DATE сохраняет
`YYYY-MM-DD`. Глобальные NUMERIC/DATE parsers не изменялись. UTF-8 имени,
кадастрового номера и Polygon GeoJSON проверены HTTP roundtrip.
Внутренние `createInTransaction(client,inputWithId)` и
`getStoredInTransaction(client,id)` возвращают camelCase physical stored-record:
NUMERIC — точная pg-строка с четырьмя знаками, DATE — ISO; без enriched projection.
Внутренний create принимает decimal-строки и явный ID, не открывает транзакцию.
Проверено точное значение `999999999999.9999` без float roundtrip и общий rollback
всех пяти сущностей в XML-подобном caller transaction. Сам XML не реализовывался.

Ошибки новых HTTP: `{ok:false,error:{code,message,details?}}`.
Неверный DTO/JSON/фильтр или numeric overflow 22003 — 400 INVALID_REQUEST; отсутствующая запись — 404
NOT_FOUND; 23505/23503 — 409 CONFLICT; 23514/предметное правило — 422
VALIDATION_ERROR; исчерпанные 40001/40P01 — 409 CONCURRENT_CHANGE; недоступная БД —
503 DATABASE_UNAVAILABLE; неизвестная ошибка — 500 INTERNAL_SERVER_ERROR без
внутреннего сообщения. Прежние успешные JSON не обёрнуты в новый envelope;
`/documents` сохраняет существующий контракт.

### Фактически выполненные проверки C04

Первый TDD RED:
`PATH=/opt/homebrew/opt/node@22/bin:$PATH npm --prefix backend test -- test/referenceDataApi.test.js test/plantingsApi.test.js`
— **0 PASS / 14 FAIL**. Новые маршруты возвращали 404 вместо 201; legacy fields
возвращал 10 строк массива вместо 2 строк тестовой БД. Первый GREEN — 14/14.

При self-review добавлен RED для DTO поля вне write callback: 12 PASS / 1 FAIL,
ожидался выбранный seasonId вместо null. DTO перенесён внутрь той же SERIALIZABLE
транзакции. После уточнения обменного stored-контракта RED — 12 PASS / 2 FAIL
(строковый decimal не принимался, resolver возвращал snake_case даты). Исправлены
точные stored-record и camelCase Season. Дополнительный DTO RED — 15 PASS / 1 FAIL:
неизвестный ключ constructor принимался. Валидация ограничена собственными ключами
схемы; некорректные даты, включая год 0000, отклоняются как 400.

Итоговый focused C04 — **20/20 PASS**. C04+C01–C03:
`PATH=/opt/homebrew/opt/node@22/bin:$PATH npm --prefix backend test -- test/referenceDataApi.test.js test/plantingsApi.test.js test/databaseInfrastructure.test.js test/coreModel.test.js test/legacySeed.test.js test/coreRules.test.js test/operationAudit.test.js`
— **66/66 PASS**. Финальный полный backend запуск выполнен один раз:
`PATH=/opt/homebrew/opt/node@22/bin:$PATH npm --prefix backend test`
— **68/68 PASS**, 0 FAIL, 0 SKIP, без диагностического шума.

В dedicated `_test` настоящие PostgreSQL fault-triggers поочерёдно выдавали
40001 и 40P01. Неоткатываемая sequence доказала ровно три попытки каждого HTTP
write, итоговый ответ 409 CONCURRENT_CHANGE и отсутствие записанной культуры.
Проверены FK/UNIQUE, rollback, immutable ссылки посева, отсутствие межсезонной
утечки, null-культура незасеянного поля, отсутствие сезонов, неизменность дат работ
при отклонённом уменьшении сезона, и совместимость прежних backend tests.

Read-only HTTP smoke основной `agro_manager` выполнен с
`default_transaction_read_only=on`: `/fields` 10, `/fields/catalog` 10, `/crops` 2,
`/seasons` 5, `/plantings` 10 (выбранный season2026), `/equipment` 7,
`/operation-types` 4 — все HTTP 200. `/fields/field1` вернул
`planting-field1-2026`, 5 операций выбранного сезона, 0 сборов; межсезонная
принадлежность проверена assertion. `/documents/templates` — 200, прежний ok:true.
Основная БД не очищалась, seed и миграции повторно не запускались.

## Последующие разделы

Frontend/demo сезонный UI, графическая ER-модель, учебный SQL-каталог, XML,
аналитическая схема/OLAP и сквозная приёмка ещё не выполнялись.
На срезе C04/C05 consumers ещё использовали массивы; C06 ниже переводит их на SQL.
Ни один из этих этапов не подтверждает полную готовность миграции приложения.

### C04: исправления после review, раунд 1

Пять репозиториев сохраняются отдельно; общий алгоритм частичного UPDATE
(доверенные table/column maps, параметры значений, пустой patch) вынесен в
`repositories/updateRecord.js`. Поведение CRUD/SQL guards не менялось.
Переполнение NUMERIC после округления (SQLSTATE 22003) теперь даёт безопасный
400 INVALID_REQUEST вместо 500. Само округление остаётся PostgreSQL, без повторения
его правил через JavaScript float. NUMERIC(16,4) area: максимальное представимое
значение 999999999999.9999 сохраняется точно; следующий граничный JSON number
округляется JavaScript до 1e12 и уже отклоняется DTO-валидатором.

TDD RED для plannedYield=99999999.99996: **16 PASS / 1 FAIL**, ответ 500 вместо 400.
После исправления focused-команда
`PATH=/opt/homebrew/opt/node@22/bin:$PATH npm --prefix backend test -- test/referenceDataApi.test.js test/plantingsApi.test.js`
дала **21/21 PASS**, 0 FAIL, 0 SKIP. Проверены POST/PUT переполнения и rollback,
допустимые границы plannedYield/area, пустой PUT всех пяти сущностей и прежние
API-сценарии. Полный backend повторно не запускался для этого локального исправления;
68/68 выше относится к предыдущему C04-срезу.

## C05: SQL CRUD операций, назначений и сборов, 18.10.2026

Standalone `/operations` и `/harvests` переведены с массивов на PostgreSQL:
GET list/detail, POST 201, partial PUT, DELETE и прежние PATCH переноса/статуса
операций. Списки используют явный seasonId либо максимум dateEnd/id ASC; пустое
состояние без сезонов не подменяется legacy-массивами. Контроллеры вызывают
SQL-сервисы, значения запросов параметризованы.

Операция и замена назначений выполняются на одном SERIALIZABLE client с повтором
всего callback, максимум три попытки. Аудит ведут существующие C03 triggers,
удаление операции сохраняет историю; неуспешная смена техники откатывает и данные,
и аудит. Занятость техники не контролируется. Legacy POST через поле и необязательную
культуру разрешён только при точном совпадении с посевом сезона по умолчанию;
другой посев/культура/дата вне сезона отклоняются с 422.

Единые presenters используются standalone API и карточкой поля. Ответ операции
содержит плановый и фактический наборы; совместимые date/time выбирают целиком
фактический набор для начатой/выполненной работы с actualDate, иначе плановый.
Завершение требует actualDate и определяется только calendarStatus «Выполнено».
Список техники стабилен по ID; singular equipment/equipmentId заполнены только
при одном назначении, при нуле/нескольких — null. Перенос меняет только план.

Регистрация урожая вызывает точную процедуру C03 `core.register_harvest` и
перечитывает DTO на том же client. PUT не меняет plantingId; другой корректный
строковый ID, включая отсутствующий, даёт 422. SQL guards сохраняют контроль
площади/дат при HTTP, прямом SQL и последующем XML. Partial PUT сохраняет пропуски,
явный null очищает nullable-поля. Внутренние XML hooks принимают caller ID/client,
не создают транзакций и возвращают физические camelCase записи: точные pg-decimal
строки, включая `999999999999.9999`, и ISO DATE. Сам XML не реализован.

### Фактически выполненные проверки C05

TDD RED:
`PATH=/opt/homebrew/opt/node@22/bin:$PATH npm --prefix backend test -- test/operationsCompatibility.test.js test/harvestsApi.test.js`
— **0 PASS / 2 FAIL**: создание операции с plantingId возвращало 400 вместо 201,
POST урожая — 404 вместо 201. Первый GREEN — **2/2 PASS**, расширенный focused —
**20/20 PASS**, 0 FAIL, 0 SKIP.

После основной реализации один полный backend запуск:
`PATH=/opt/homebrew/opt/node@22/bin:$PATH npm --prefix backend test`
— **89/89 PASS**, 0 FAIL, 0 SKIP, без диагностического шума.
Этот результат получен **до последнего локального уточнения immutable plantingId**.
Для него добавлен отдельный regression: RED harvestsApi **8 PASS / 1 FAIL**
(409 вместо 422 при смене посева на missing); после beforeUpdate comparison команда
`PATH=/opt/homebrew/opt/node@22/bin:$PATH npm --prefix backend test -- test/harvestsApi.test.js`
дала **9/9 PASS**, 0 FAIL, 0 SKIP. Полный набор после этого уточнения не перезапускался.

Проверены exact completion assertions (неуспешный PATCH сохраняет «Запланировано»,
успешный с actualDate сохраняет исходный plannedDate), целостная date/time-проекция,
legacy default-lookup, stable assignments, scalar null, explicit null/omissions,
rollback назначения и аудит после DELETE. Два одновременных HTTP сбора по 60 га
для 100 га дали 201/422 и итог 60.0000 га. Конкурентные замены назначений оставили один
полный список и согласованный audit snapshot. Инъекция 40001 после реального INSERT
второго назначения доказала две попытки всего callback без дублей данных/аудита.

Два test-app instances запускались последовательно на одной БД: созданные операции
и сборы прочитаны после закрытия первого приложения и запуска второго. DI-имитация
недоступной БД вернула 503 на чтение/запись, без array fallback. Все интеграционные
данные проверялись на настоящей native PostgreSQL 17 в guarded `_test` по порту 55432;
основная БД не сбрасывалась и не засевалась повторно. Миграции и AI config не менялись.
Тесты для последующего обновления документации не перезапускались.

Срез C05 сам по себе не подтверждал C06; сезонные consumers реализованы следующим этапом ниже; frontend/demo, браузерная сквозная проверка и deployment не выполнялись.


## C06: сезонные сводки, отчёты, рекомендации и DOCX, 18.10.2026

Dashboard, reports, recommendations и данные DOCX переведены с пяти legacy-массивов
на PostgreSQL. `loadSeasonContext(client,seasonId)` возвращает согласованные сезон,
поля, посевы, операции, сборы, культуры и технику; транзакцию открывает caller-service
с `REPEATABLE READ READ ONLY`. Репозитории не создают вложенных транзакций. `db`
передаётся через app.locals/services; общего singleton нет. История dashboard читается
тем же client. Пять legacy-массивов импортируются runtime только явным seed.

Культура исторического поля определяется посевом выбранного сезона. Операции и
сборы используют общие C05 presenters: одна строка на операцию независимо от числа
назначений, ID-сортированный equipmentList, singular equipment только при одном
назначении, совместимые даты/время целым плановым либо фактическим набором.
Выполненность определяется только calendarStatus «Выполнено», не status «Факт».

Dashboard totalArea — физическая площадь всех полей; activeFields — количество
полей с посевом; cropsDistribution — посевная площадь культур, незасеянный остаток
выделен отдельно. areaTrend=null, демонстрационные 5% удалены. seasonHarvest — сумма
тонн выбранного сезона. hasSeasonHarvestData=false означает отсутствие строк,
true при нулевом сборе сохраняет числовой 0. Текст «Нет данных по урожаю» по этому
флагу добавляется frontend на C08. yieldByYear ограничена датой окончания выбранного
сезона, метка года соответствует окончанию сезона. Legacy harvestForecast хранит
последний известный исторический сбор, а не прогноз; подпись «Последний известный
сбор» остаётся C08. Деление на предыдущий нулевой сбор не создаёт Infinity/NaN.

Отчёты сохраняют прежние группировки, фильтры периода/поля и подсказки. Урожайность
поля вычисляется взвешенно: сумма тонн × 10 / сумма убранных гектаров. Рекомендации
сохраняют прежние лимиты, приоритеты и типы; плановая просрочка считается по плану,
возраст начатой работы — по фактической дате при наличии. Сегодня — календарный день
Москвы; историческому завершённому сезону не предлагаются upcoming/no_plan.
Погодный блок остаётся текущим и не привязывается к историческому сезону.

DOCX resolver стал асинхронным; template service ожидает данные до рендера,
controller передаёт db и сохраняет DOCX MIME, Content-Disposition и X-Document-*.
Registry совместно применяет сезон, период/день, поле и завершённость. Single
доступен по operationId, при явном seasonId проверяет принадлежность. Прежние tokens,
реквизиты предприятия/подписанты и template storage сохранены; токены техники
выводят полный список через `; ` в порядке ID, без размножения строк реестра.

### Фактически выполненные проверки C06

Первый TDD RED:
`PATH=/opt/homebrew/opt/node@22/bin:$PATH npm --prefix backend test -- test/seasonConsumers.test.js test/documentsDatabase.test.js test/documentsEnterpriseMarkers.test.js`
— **1 PASS / 9 FAIL**: реестр вернул 37 legacy-операций вместо одной, single не нашёл
DB-operation, dashboard вернул legacy-площадь, явный missing season давал 200.
Первый GREEN — **10/10 PASS**. Расширенный focused — **16/16 PASS**, включая
реальный upload→generate→unzip DOCX single/registry и сохранение HTTP-заголовков.
Отдельный RED для hasSeasonHarvestData: **8 PASS / 1 FAIL**, undefined вместо false;
после реализации тот же расширенный focused — **16/16 PASS**. Финальный focused
после self-review и расширения assertions — **16/16 PASS**, 0 FAIL, 0 SKIP.

Один финальный полный backend запуск:
`PATH=/opt/homebrew/opt/node@22/bin:$PATH npm --prefix backend test`
— **104/104 PASS**, 0 FAIL, 0 SKIP, 6.36 с, без диагностического шума.
`git diff --check` — PASS; поиск runtime imports пяти legacy-массивов по
`backend/src` нашёл только пять строк в `db/legacySeed.js`.

Реальная PostgreSQL 17, guarded `_test`: две культуры одного поля в разных сезонах,
взвешенная урожайность 6.0 ц/га вместо среднего двух yield, полный список техники,
нет межсезонных строк, фильтры реестра, отсутствие/нулевой сбор, empty datasets,
Moscow midnight и безопасный 503. Изменение поля/операции между SQL-выборками не
смешивает старые и новые DTO внутри одного snapshot; следующий запрос видит запись.
Основная БД не сбрасывалась/не засевалась, применённые миграции не менялись.

На границе C06 оставались frontend DTO/demo C07, подписи/интеграция UI C08, браузерная сквозная проверка C09, XML/OLAP,
учебный SQL-каталог и отдельная графическая ER-модель остаются невыполненными.
C06 не является подтверждением завершённой миграции, deploy или browser acceptance.


## C07 — версионированное автономное demo-хранилище

Статическая сборка сохраняет самостоятельный браузерный набор без Express и
PostgreSQL. `src/shared/demo/storage.ts` записывает все редактируемые сущности в
один снимок `agro_demo_v2:database` (version 2). Domain-проверки в `seasonalData.ts`
защищают связи, уникальность, диапазоны дат и площади, а также историческую
неизменность посевов/сборов. Типы ответов frontend согласованы с серверными DTO;
`CalendarOperation` теперь alias `Operation`, Equipment ID — строка.

До миграции legacy v1 создаётся резервная копия исходных строк. Ошибочный JSON,
конфликт культуры поля в одном сезоне, недоступное хранилище или превышение quota
останавливают перенос: исходник не стирается, новый seed вместо него не выдаётся.
`readDemoSnapshot()` возвращает явные data/error/legacyBackup;
`exportLegacyBackup()` позволяет скачать исходные данные, включая строку `broken{`.
Пользовательские DOCX-шаблоны и скрытые стандартные шаблоны сохраняют прежние ключи.

Demo fixtures не смешиваются с backend по совпадающим ID. В частности, demo h3
остаётся сбором подсолнечника field2: 261.8 т / 85 га = 30.8 ц/га. Начальный demo
набор: 10 полей, 2 культуры, 4 единицы техники, 3 сезона, 30 посевов, 22 операции,
20 сборов. Сезоны и посевы реконструируются явной процедурой; конфликт останавливает
перенос с исходной копией. Масса хранится в тоннах, площадь — в га;
для нескольких сборов урожайность вычисляется через взвешенный показатель:
 `сумма массы × 10 / сумма площади`.

Dashboard использует completed-only и различает отсутствие сборов/записанный ноль,
сохраняет historical harvestForecast и areaTrend=null. Reports хранит crop=null
для незасеянных физических полей и группирует историю по году окончания сезона.
Асинхронный demo DOCX resolver поддерживает seasonId, historical single by ID,
полный список техники в порядке ID и одну строку на операцию.

Nullable crop/geometry потребовали минимальных guards существующих карт/карточек:
поле без координат не рисует Polygon, WeatherWidget показывает сообщение.
`useFetch`, auth, сезонный refetch и полноценные CRUD-формы не менялись.

### Фактически выполненные проверки C07

Первый RED:
`PATH=/opt/homebrew/opt/node@22/bin:$PATH CI=true npm test -- --watchAll=false --runTestsByPath src/shared/demo/storage.test.ts src/shared/demo/seasonalData.test.ts`
— **2 failed suites**, `Cannot find module './storage'` до реализации.
Первый GREEN — **10/10 PASS**. Self-review regression RED — **16 PASS / 3 FAIL**:
void callback ошибочно выбрасывал JSON.parse(undefined) после записи, массив статуса
проходил строковое приведение, отчёт округлял каждый сбор до суммирования.
Исправления проверены тем же focused запуском. Focused до уточнения legacy-policy — **25/25 PASS**.

Один полный frontend запуск до уточнения legacy-policy:
`PATH=/opt/homebrew/opt/node@22/bin:$PATH CI=true npm test -- --watchAll=false`
— **33/33 PASS**, 4/4 suites, 0.971 с, без предупреждений.
`PATH=/opt/homebrew/opt/node@22/bin:$PATH npm run type-check` — **PASS**, exit 0.
Реальный DOCX-тест загружает пользовательский шаблон, формирует документ через
клиентские docxtemplater/PizZip и распаковывает XML: две единицы техники появляются
в одной строке, культура корректна, пользовательский шаблон сохранён.

Это локальные source/Jest/typecheck-проверки. Браузер C09, deploy и финальная
приёмка сезонного интерфейса не выполнялись. Основная/тестовая PostgreSQL не
сбрасывалась и не изменялась этой задачей. Учебный SQL-каталог, графическая ER-модель,
XML и OLAP остаются последующими задачами.

### Ограничение и передача C08

localStorage атомарно записывает один ключ, но не предоставляет SQL-изоляцию
между вкладками. Наблюдаемые stale/reentrant изменения отклоняются; строго
одновременные записи разных вкладок могут привести к потере одной правки.
Это ограничение demo явно принято; Web Locks/новая async mutation API не добавлялись.

Передача из C07 выполнена в C08 для выбора сезона, обновления данных, null-состояний,
storage error/backup и подписей dashboard. Полный CRUD UI и форма actualDate при
завершении остаются C09. Локальная интеграция C08 не считается сквозной приёмкой C09.


### Уточнение legacy-policy перед фиксацией C07

CurrentCrop и все v1 операции привязываются к явно известному demo-сезону 2026
с интервалом 2025-09-01..2026-12-31. Исторические сборы имеют отдельный явный
demo-манифест 2024/2025. Пользовательская дата 2027 не создаёт новый сезон и не
перемещает currentCrop: миграция останавливается с полным исходным backup.

Регрессионный RED тем же focused запуском: **25 PASS / 2 FAIL** — осень 2025
ошибочно попадала в 2025, операция 2027 ошибочно создавала сезон. После исправления:
**27/27 PASS**, 2/2 suites, 0.846 с. Повторный `npm run type-check` — **PASS**.
Полный frontend результат 33/33 выше получен до этой локальной policy-правки;
повторный полный прогон здесь не заявляется. C09 browser acceptance по-прежнему не выполнен.

### C07 — исправление идентификаторов по review

Новые v2 записи получают UUID v4 (Web Crypto); legacy ID сохраняются. Удаление и
повторное создание больше не переиспользуют ID, старый URL возвращает 404.
Регрессионный RED: **27 PASS / 1 FAIL**, повторный `demo-fields-1` после удаления.
После исправления и проверки native/fallback Web Crypto: **29/29 PASS**, 2/2 suites,
0.653 с тем же focused запуском storage/seasonalData; `npm run type-check` — PASS.
Полный frontend и браузер для этой локальной правки повторно не запускались.


## C08 — общий сезон и согласованные frontend-запросы

Слой изменений — frontend. SQL-схема, данные основной/тестовой PostgreSQL,
backend и система входа этой задачей не менялись. Работа продолжена в том же
изолированном worktree от C07 `ccb5286`.

`useSeasonStore` загружает сезоны, проверяет сохранённый ID и выбирает последний
по dateEnd с ID ASC при равенстве. При удалении каталог перечитывается и удалённый
ID исключается из выбора. `SeasonSelector` включён в общий layout и доступен
существующим ролям. Общее состояние не меняет полномочия guest/agronomist.

Новый `useSeasonData` очищает данные на первом render при смене сезона/revision,
игнорирует запоздалые результаты и ошибки; локальный requestKey учитывает ID поля
и фильтры отчёта. null season не приводит к неявному запросу последнего сезона.
Удалён fieldsCache; прежний useFetch не изменён. Карта синхронно сбрасывает detail
и перечитывает выбранное поле с прежним счётчиком запросов. Незасеянное поле
отображается нейтрально; новая работа требует plantingId выбранного сезона.

Сезон явно передают карта, dashboard, поля/карточка, календарь, журнал, отчёты,
рекомендации, уведомления и DOCX. После успешной mutation обновляется dataRevision;
при неуспехе формы сохраняют введённые значения и показывают причину.
Общие requestJson/requestBlob сохраняют JSON success shape и `ApiError` с
status/code/message/details. После скачивания Blob освобождается object URL.

Фактическая урожайность карточки равна сумме тонн × 10 / сумме убранных гектаров,
при отсутствии данных показано пустое состояние. План поля охватывает явный сезон,
включая переход года. Завершение определяется только calendarStatus. Дата/время
отображаются целиком из actual- или planned-набора DTO; перенос редактирует planned.
В dashboard различаются отсутствие сборов и зарегистрированный ноль, история
подписана «Последний известный сбор». Погода остаётся текущей по физическим полям.

При ошибке demo storage SeasonSelector показывает причину и доступную исходную
JSON-копию; отсутствие копии отмечается отдельно. Автоматического reset нет.

### Проверки C08

Node.js 22: команды выполнялись с `PATH=/opt/homebrew/opt/node@22/bin:$PATH`.
TDD RED: focused seasonStore/useSeasonData/seasonQueries/mapStore — 3 suites FAIL
из-за отсутствующих новых модулей, прежний mapStore — 4/4 PASS. После реализации
те же четыре suites — 16/16 PASS. Позднее добавлены проверки late error/reload,
season map reload/null selection, UI null/status/yield, backup и сохранения формы.
Полный frontend запуск `CI=true npm test -- --watch=false --runInBand` —
57/57 PASS, 8/8 suites, 1.669 с. После self-review focused UI/map/store —
17/17 PASS, 3/3 suites, 0.901 с. TypeScript `npm run type-check` — PASS.
`npm run build:pages` — PASS: Compiled successfully, demo bundle
main.dce61934.js, 251.79 kB gzip. Первая сборка нашла import/first в operations API;
порядок импортов исправлен. Единственное оставшееся уведомление сборщика —
возраст caniuse-lite; зависимости и lockfile не менялись.

Это source/Jest/typecheck/build-проверки. Браузерные сценарии C09, подключение
живой PostgreSQL к UI, deployment и итоговая приёмка не заявляются.

### Передача C09

Добавить полные CRUD-формы справочников/посевов/сборов/операций и форму завершения
с явными actualDate/actualTime. Старый completion action не выдумывает actualDate:
если её нет, серверная причина 422 остаётся видимой. Проверить в браузере оба режима,
смену сезона с pending request, отсутствие посева, редактирование/ошибки,
несколько единиц техники, DOCX, storage recovery, guest/agronomist и текущую погоду.
XML/OLAP и оставшиеся учебные направления выполняются отдельными задачами плана.


### Финальная проверка C08 после самопроверки

Дополнительно проверены сохранение формы при ошибке, отсутствие сезона на карте,
явный этап «В процессе» вместо ошибочного завершения/отсутствия, и ApiError при
null JSON ошибки. После этих изменений полный frontend повторён:
**61/61 PASS, 8/8 suites, 1.812 с**, без предупреждений тестового runner.
`npm run type-check` — PASS. `npm run build:pages` — **Compiled successfully**,
финальный demo bundle `main.f386153e.js`, 251.83 kB gzip; только прежнее уведомление
о возрасте caniuse-lite. Эти результаты заменяют предыдущий локальный срез C08.


## C09 — формы CRUD и приёмка основного приложения

Слой: frontend и изолированная test-only инфраструктура приёмки. SQL-схема,
production index, основные данные, useFetch и auth-система не изменялись.

`/reference-data` управляет сезонами, культурами и техникой. `/fields` создаёт
физическое поле; карточка поля редактирует/удаляет поле, посев выбранного сезона
и сборы. Единственность field+season, ссылочная целостность и историческая культура
остаются правилами предметного слоя. Новые операции выбирают plantingId явно,
редактируют план/назначения/описание, переносятся и удаляются. Несколько машин
показываются полным equipmentList в журнале, карточке, timeline, календаре и DOCX.
Одна операция даёт одну строку реестра, обе DOCX формы проверены загрузкой/скачиванием.

Небольшие формы объединяет ProductionForm: существующий agronomist редактирует,
guest/manager читают; серверная авторизация не добавлялась. Ошибка сохраняет
введённые данные и понятную причину; revision повышается только после успешного
API-ответа. Общие OperationActions используются и в календаре, и в таблице.
Завершение требует фактическую дату из видимого поля, автоматически из плана она
не копируется. PUT завершённой работы позволяет исправить фактическую дату/время.

Граница задаётся парами широты/долготы по строкам, контуры разделяются пустой
строкой. Внутри формы проверяются числа/диапазоны/три разные вершины, собирается
замкнутый Polygon. Создание не отправляет null-границу. Простое редактирование
сохраняет существующую null-границу и все внутренние кольца. Навигация и selector
проверены на375px; дополнительная ссылка не вызывает переполнения на планшете.

### Исправление, найденное реальной demo-приёмкой

При повреждении v2 сохранённый legacy backup ранее читался после JSON.parse и
ошибочно показывался отсутствующим. Новая регрессия сначала получила
Expected original/Received null; чтение durable backup перенесено перед parse
только в ветке existing v2. Миграционная проверка исходных v1 строк не ослаблена.
Browser подтвердил download точного backup, retry без сброса исходного broken JSON
и сохранение пользовательского DOCX-шаблона. Ни reset, ни искусственный seed при
повреждении не добавлялись.

### Проверки C09

- RED ProductionForms до реализации: Cannot find module './PlantingForm'. GREEN:
  11/11, включая field→planting→operation→completion→harvest и контрольный
  failed completion preserves entered actual date с ApiError422/2027-01-01.
- Дополнительный storage RED→GREEN; итог frontend:9 suites/73 tests PASS.
- Backend:104/104 PASS, реальная native PostgreSQL17.11, skip0.
- type-checkPASS; normal build и build:pages — Compiled successfully.
- Реальный PostgreSQL browser:2/2 PASS за15.9с. CRUD, 409/422, actualDate,
  историческая культура, карта, несколько машин, оба DOCX и полное равенство DTO
  до/после restart owned test backend. Все записи/удаления/reset/seed — только_test.
- Реальный static demo browser:5/5 PASS за12.9с. Та же основная цепочка без Express,
  guest, backup/retry, первый сезон,375px. Состояние сохраняется после reload.
- gstack/browse: фактический localhost PostgreSQL UI и demo-форма375px, screenshot
  evidence и scrollWidth≤innerWidth. Полная матрица: [core-acceptance](core-acceptance.md).

Playwright1.60.0 фактически запускался с Chromium151.0.7922.34/revision1234 через
локальную AGRO_E2E_CHROMIUM_PATH: matching148.0.7778.96/revision1223 отсутствовал.
Абсолютный путь не сохранён в config, default остаётся штатным Playwright browser.
Новые contexts/storage каждого теста/режима не используют пользовательский профиль.
Режимы шли последовательно. Зависимости не обновлялись, Context7 online не заявляется.

### Ограничение жизненного цикла и передача X–A

Production index при первой browser-нагрузке не завершился за10с после SIGTERM;
причина пока не классифицирована. Для детерминированного restart fixture использует
отдельный test-only worker с тем же createApp/db и closeAllConnections. Подтверждена
персистентность при restart **test backend**, штатный production lifecycle PASS не
заявляется. F02 должен воспроизвести/классифицировать index shutdown на own_test и
при подтверждённом дефекте исправить его с регрессией, без main.

C09 — завершённая локальная веха основного CRUD. Общий план из17 задач продолжается:
XML, учебные SQL/ER/OLAP-артефакты и последующие проверки ещё впереди. Ограничения
демо-сессии, конкурентных вкладок localStorage и недоступных внешних погодных/тайловых
запросов остаются явно описанными. Production deployment не выполнялся.


### C09: исправления после ревью, round1

Исправлены две важные проблемы: диалоги FieldDetail больше не переназначаются
между сезонами, а E2E supervisor не может создать child после SIGTERM в ожидании
reset/seed/restart. Диалоги живут в keyed field+season view; позднее завершение старого
view не закрывает новый диалог и не навигирует из него. Supervisor синхронно блокирует
spawn, прерывает readiness, ждёт pending I/O и очищает собственные ресурсы также при
ошибке запуска. Производственный index и основная БД не изменялись.

Дополнительно тест удаления использует реально существующую связанную культуру
crp1, проверяет именно409 и сохранение исходной записи (исключён ложный PASS на404).
Новые проверки и повторная браузерная приёмка описаны в core-acceptance.md;
полный backend suite не повторялся, поскольку предметный backend не менялся.


## X01: формат XML v1 и проверка недоверенного файла

Реализован подготовительный слой обмена без чтения/записи БД и без HTTP-маршрутов:
`xmlFormat.js` отвечает за SAX parser и сериализацию, `xmlValidation.js` — за
Ajv schema и предметные проверки, `v1.schema.json` фиксирует ExchangeDataset.
Прямые зависимости backend закреплены: saxes 5.0.1 и Ajv 8.20.0. Проверено реальное
поведение установленных библиотек по README/source и исполняемым тестам.

Формат содержит девять обязательных коллекций fields/crops/seasons/plantings/
operationTypes/equipment/operations/operationEquipment/harvests. Пустая коллекция
разрешена. Корень фиксирует version=1 и ha/t/c/ha. Идентификаторы id и внешние *Id —
атрибуты; operationType идентифицируется настоящим PK code, assignment — парой
operationId/equipmentId. Имя типа — хранимый текст, четыре кода фиксированы.
Остальные свойства — именованные дочерние элементы, nullable — null="true".
Полная whitelist описана в schema, включая распарсенный JSON GeoJSON Polygon.

Обмениваются физические значения: без enriched DTO и вычисляемых yield/currentCrop/
status, без списка equipmentIds внутри операции. Назначения техники идут отдельной
коллекцией. massTonnes соответствует stored grossHarvest. Decimal-строки содержат
ровно четыре знака; максимальное numeric(16,4) 999999999999.9999 сохраняется точно.
Площади сравниваются и суммируются через BigInt; DATE/TIME проверяются как
YYYY-MM-DD/HH:mm:ss. Озимый сезон 2025–2026 и фактические даты передаются явно.

До парсинга проверяется предел 15 MiB UTF-8; во время SAX parsing — глубина ≤32 и
суммарно ≤100000 записей. DTD запрещён, unknown entities отклоняются, внешние URL
не загружаются. Неизвестные ключи/коллекции/атрибуты и дубли отвергаются. Ошибки
синтаксиса/DTD — 400 INVALID_XML, лимитов — 400 XML_LIMIT_EXCEEDED, семантики —
422 INVALID_XML_DATASET. Детали имеют collection/index/id?/code/message; индекс
с нуля, -1 для уровня коллекции/набора. Проверка pure и не объявляет отсутствующую
в файле ссылку ошибкой: существующие записи могут находиться в БД. Проверка file+DB,
conflict/skip и атомарная запись остаются X02, а также fatal UTF-8 decoder HTTP-байтов.
Коллизии business keys (name/code/cadastralNumber/regNumber/fieldId+seasonId)
чистый формат пропускает; X02 должен вернуть 409 внутри транзакции, включая коллизии
двух строк одного файла. Дубли идентификаторов/assignment остаются 422.

### Проверки X01

TDD RED: до реализации `npm --prefix backend test -- test/xmlFormat.test.js`
падал с MODULE_NOT_FOUND для xmlFormat; 0 PASS / 1 FAIL. GREEN: тот же запуск —
17 тестов PASS, 0 FAIL, 0 SKIP. Проверены точный roundtrip кириллицы/метасимволов,
nullable качество, две единицы техники, озимый сезон, malformed tags/DOCTYPE,
неизвестные версии/единицы/ключи, duplicate IDs, неполное TIME, invalid dates,
GeoJSON, точные суммы/диапазоны, максимальные decimal и граничные лимиты.
HTTP listener на loopback принял 0 запросов внешних DTD/entities; чистый процесс
проверил реальный parse/serialize с запрещёнными DB/network imports.
Итоговый `npm --prefix backend test` на Node.js 22: 121 PASS, 0 FAIL, 0 SKIP
(включая 17 XML-тестов); SQL-регрессии использовали только защищённую `_test` БД.

На момент завершения X01 это подтверждало только чистый формат. HTTP и конкурентная
транзакционная приёмка реализованы далее в X02; UI X03 ещё не подтверждён. Миграции, основная БД,
frontend/demo, auth и deployment в этой задаче не изменялись.


## X02: snapshot-экспорт и атомарный XML-импорт PostgreSQL

Добавлены HTTP GET `/data-exchange/export` и POST `/data-exchange/import`.
Экспорт возвращает `agro-manager-v1.xml` с Content-Type
`application/xml; charset=utf-8`. Все девять предметных коллекций читаются в одном
`REPEATABLE READ READ ONLY` snapshot; идентификаторы и пары назначений сортируются.
В XML входят только physical stored records. История аудита и аналитические данные
не загружаются и не экспортируются.

Импорт принимает raw `application/xml` и строго декодирует UTF-8. Media-type guard
выполняется перед глобальным JSON parser: неподдерживаемый или отсутствующий
Content-Type даёт 415 даже для битого JSON. Тело больше 15 MiB даёт 413, ровно
15 MiB допускается, некорректные UTF-8/XML дают 400. Повторно используются X01
parser/schema/validator, отдельная схема формата не создана.

В одной SERIALIZABLE транзакции проверяются ссылки на объединение файла и БД,
площади посевов/сборов, границы сезона, natural keys и существующие записи.
Same ID/code с теми же значениями пропускается; отличие или коллизия business key
даёт 409. Отсутствующая ссылка, площадь или дата дают 422. Порядок JSON object keys
не влияет на сравнение; числовые значения остаются точными decimal-строками,
даты/время/null и текст не нормализуются через enriched DTO.

Новые строки записываются через общие core transaction hooks в порядке
справочники/поля → посевы → операции/урожай → назначения техники. Harvest вызывает
процедуру `core.register_harvest`; аудит создаётся SQL triggers. Новая пара техники
может добавляться к существующей операции, не заменяя другие пары. Четыре type code
фиксированы, name сравнивается как реальный stored text. HTTP возвращает
`{added,skipped}` со счётчиками каждой коллекции только после COMMIT.

40001/40P01 повторяет весь callback, включая чтение и валидацию, максимум три
попытки. При отказе откатываются предметные записи и автоматический audit.
Ошибки сохраняют C01 envelope и ImportIssue[] с collection/index/id?/code/message;
index=-1 используется для ошибок всего файла.

### Проверки X02

TDD RED: `npm --prefix backend test -- test/xmlDatabase.test.js` до реализации
сервисов завершился MODULE_NOT_FOUND для xmlExportService (0 PASS / 1 FAIL).
GREEN: тот же targeted запуск — 14 PASS, 0 FAIL, 0 SKIP на Node.js 22 и PostgreSQL 17.
Проверены:

- экспорт источника и импорт в пустую предметную БД с четырьмя fixed seed types:
  совпали полный XML, stored counts/references, сумма тонн/площадей и взвешенная урожайность;
- повторный импорт даёт added=0 и не увеличивает audit; canonical decimal
  999999999999.9999, кириллица/метасимволы/пробелы, null, TIME и JSON key order сохраняются;
- same ID/different values, отдельные natural keys и fixed type names дают 409;
  missing FK, combined площадь и дата дают 422 с указанием записи;
- контрольный `failed import leaves database unchanged` сравнивает before/after
  exportDataset и audit count; поздний SQL trigger отказал на второй паре техники
  после вставки операции/первой пары, их данные и audit полностью откатились;
- при конкурентном изменении поля и культуры экспорт сохранил единый старый snapshot;
- обычный harvest успел занять площадь во время импорта: первая попытка XML
  получила serialization conflict, вторая перечитала данные и отвергла превышение;
- три реальных serialization failures через HTTP дали один 409 CONCURRENT_CHANGE,
  сохранив пустые предметные таблицы и прежний audit; проверены 415/400/413 и граница 15 MiB.

Полный backend после завершения production-правок: `npm --prefix backend test` —
135 PASS, 0 FAIL, 0 SKIP (включая 14 новых XML database tests и 17 X01 format tests).

Все reset/write выполнялись только через guarded `_test` helper. Основная БД
не изменялась, миграции 001/002/003 сохранены. UI X03, браузерная приёмка обмена,
учебный SQL/OLAP и deployment остаются отдельными этапами; готовность полного
пользовательского XML-сценария пока не заявляется.


## X03: клиент XML и локальная приёмка, 18.10.2026

В `/data-exchange` добавлены экспорт Blob `agro-manager-v1.xml` и импорт исходного
File с Content-Type application/xml. Клиент использует общие JSON/Blob helpers;
предварительного декодирования байтов нет. Агроном видит импорт, гость и менеджер —
экспорт и пояснение. Это ограничение существующего учебного UI auth; новая
серверная авторизация не реализовывалась.

При ошибке остаются файл и текущие данные; UI показывает коллекцию, номер записи,
ID, код и причину из проверенного ImportIssue[]. Успешный общий POST обновляет
revision ровно один раз. После COMMIT перезагружаются сезоны с проверкой выбранного
ID. Ошибка этой загрузки не объявляется откатом импорта: таблица успешных счётчиков
остаётся, отдельная кнопка повторяет только загрузку сезонов.

В demo нет XML-кнопок и сетевых XML-вызовов, включая прямой вызов API helper.
Страница объясняет необходимость подключённого сервера. JSON recovery остаётся
самостоятельным сценарием; DOCX не входит в XML. Новый пункт навигации проверен
на мобильном экране; desktop padding уменьшен, чтобы девять ссылок помещались.

TDD RED: до API/page/panel контрольный тест
`CI=true npm test -- --watchAll=false --runTestsByPath src/components/XmlImportPanel.test.tsx`
получил MODULE_NOT_FOUND dataExchange, suite FAIL, 0 выполненных тестов. GREEN
проверяет mock422 с сохранением того же File, отсутствием invalidation/reload,
`harvests` и причиной; успех со всеми счётчиками, проверку выбранного сезона,
успешный COMMIT с отказом reload и повтором только reload, гостевой read-only.
Отдельные API-тесты проверяют raw File identity, XML header, ровно одну success
invalidation, Blob и блокировку demo без fetch.

После окончательной реализации выполнены:

| Проверка | Результат | Сырой лог относительно worktree |
|---|---|---|
| Backend полный | 135/135 PASS | `.tmp/task12/backend-full.log` |
| XML parser + PostgreSQL/HTTP | 31/31 PASS | `.tmp/task12/backend-xml.log` |
| Frontend полный | 88/88 PASS, 13 suites | `.tmp/task12/frontend-full.log` |
| TypeScript | PASS | `.tmp/task12/type-check.log` |
| Обычная сборка | PASS | `.tmp/task12/build-normal.log` |
| GitHub Pages demo сборка | PASS | `.tmp/task12/build-pages.log` |
| PostgreSQL browser | 4/4 PASS | `.tmp/task12/e2e-postgresql.log` |
| Статическое demo browser | 6/6 PASS | `.tmp/task12/e2e-demo.log` |
| Test supervisor lifecycle (не production index) | 8/8 PASS | `.tmp/task12/harness.log` |

XML browser-сценарий создаёт собственную fixture, скачивает XML с кириллицей,
`&` и кавычками, сбрасывает только guarded agro_manager_test и восстанавливает
данные через UI. Пустая цель содержит лишь четыре фиксированных типа работ из
миграции; их skip=4, остальные imported counts равны исходному набору. Повторный
экспорт посимвольно равен исходному, повторный импорт даёт added=0 по всем
коллекциям. Ошибочная ссылка harvests сохраняет файл и сезон; повторный экспорт
подтверждает неизменность данных. После восстановления снова скачаны и распакованы
оба DOCX: single и registry, обе единицы техники присутствуют без дублирования строк.
Отдельно проверены гостевой экспорт, мобильное меню, 375px импортная таблица и
1280px навигация без горизонтального overflow. Demo включает оба DOCX, JSON recovery
и нулевое число серверных/обменных запросов на XML-странице.

Среда: Node 22.15.0, native PostgreSQL 17.11, Playwright 1.60.0 с явно выбранным
Chromium 151.0.7922.34 из имеющегося локального cache. В tracked config обычный
browser default сохранён. Test reset выполняется существующим helper в процессе
тестов с URL+current_database() guard; production reset route не добавлялся.
Основная agro_manager и исходный checkout не изменялись.

Gstack responsive-скриншоты 375/768/1280 визуально просмотрены:
`.tmp/task12/xml-demo-{mobile,tablet,desktop}.png`; журнал `.tmp/task12/gstack-demo.log`.
На странице XML нет кнопок и запросов обмена. Существующие dashboard OSM tiles
перед навигацией блокируются внешним proxy (ERR_NO_SUPPORTED_PROXIES); это не XML
ошибка. CRA/Browserslist/deprecation/цветовые warnings остаются прежними.
Docker остаётся BLOCKED из-за root-owned Docker.raw; native результаты не выданы
за Docker PASS. Production index shutdown issue зарезервирован для F02 и здесь
не исправлялся. Эта локальная X03-приёмка должна войти в будущие acceptance-results
F02; итоговая приёмка всей ветки, deployment и публикация не заявляются.


## A01 — схема «звезда» и атомарное обновление снимка

Добавлена миграция `004_analytics.sql`; существующие 001–003 не менялись.
Хранилище содержит `dim_fields`, `dim_crops`, `dim_seasons`, `dim_dates`,
`fact_harvests`, `refresh_runs`. Измерения поля/культуры/сезона сохраняют source IDs
и названия; сезон сохраняет собственный интервал. Дата сбора хранится отдельным
DATE, включая год, месяц и день; календарный год не определяет сезон.

Гранулярность — один факт на запись сбора (`harvest_id` PK). В факте сохранены
`planting_id`, четыре FK измерений, масса `gross_t` в тоннах и убранная площадь
`harvested_area` в гектарах. Несколько сборов одного посева дают несколько фактов;
план и площадь посева не копируются как суммируемые меры. Числовые ограничения
повторяют core: масса >=0, площадь >0, NaN и бесконечности отвергаются.
Ни одна analytics-таблица не ссылается FK на core: удаление источника не разрушает
старый снимок. Индексы предусмотрены для FK, даты и комбинаций фильтра с датой.

`refreshAnalytics(db)` использует общий C01 transaction wrapper и один client.
REPEATABLE READ фиксирует согласованную версию core; transaction advisory try-lock
с ключом 1736021301 отклоняет параллельный refresh без ожидания: status409,
code `ANALYTICS_REFRESH_RUNNING`. Замена выполняется через DELETE фактов, DELETE
измерений, INSERT измерений и фактов. TRUNCATE отсутствует: старый reader может
продолжать читать MVCC-версии до конца своей транзакции.

Метаданные `{ id, completedAt, factsCount, grossHarvest }` записываются только после
загрузки фактов в той же транзакции, completedAt берётся из `clock_timestamp()`.
Общий COMMIT публикует данные и результат вместе. Ошибка после удаления или даже
после вставки completion metadata откатывает все шесть таблиц к старому состоянию.
При пустом успешном обновлении сохраняются нулевые count/mass и запись результата;
до первого обновления refresh_runs пуста. История runs не является SCD-историей фактов.

### Проверки и свидетельства A01

Команды из worktree с Node22 (`PATH=/opt/homebrew/opt/node@22/bin:$PATH`):

- `npm --prefix backend test -- test/analyticsRefresh.test.js`: RED 0/9,
  MODULE_NOT_FOUND до создания сервиса и миграции; финальный GREEN 11/11.
- `npm --prefix backend test -- test/coreModel.test.js`: 7/7 PASS после совместимой
  адаптации прежнего reset-теста к наличию новой analytics-схемы.
- `npm --prefix backend test`: первый прогон 145/146 (старый reset-тест выполнял
  CREATE SCHEMA analytics и ожидал её отсутствия); после обновления fixture/assertions
  финальный прогон 146/146 PASS, 0 failed/skipped/cancelled.

11 focused tests проверили canonical seed→40 фактов; точное соответствие IDs,
дат, масс и площадей источнику; FK измерений; repeat refresh без дублей; два сбора
одного посева; озимый сезон2025 с датой 2024-10-05; исправление/удаление core только
после явного refresh; удаление всех source dimensions с сохранением старого снимка;
rollback SQL-ошибки при записи новых фактов после DELETE; rollback после записи run;
пустой успешный снимок; две перекрывающиеся реальные refresh-транзакции (один успех,
один409); старый RR-reader во время DELETE и после COMMIT; изменения поля/сбора и
удаление другого сбора на втором connection во время загрузки; completedAt после
завершения загрузки; отказ invalid numeric и orphan FK.

Подробные команды, сырые журналы и описание границы A02 находятся в локальном
`.superpowers/sdd/2026-10-11-agro-manager-postgresql/task-13-report.md`;
журналы `task-13-{red,green,core-model,suite-final}.log` лежат рядом.
Все разрушительные fixtures выполнялись существующим helper только после проверки
TEST_DATABASE_URL и current_database() для `agro_manager_test`. Миграция 004
проверена в test DB; основная БД и исходный checkout не изменялись. В основной БД
остаётся 001–003; применение 004 отложено до отдельного migrate, main refresh не было.

SQL-семантика проверялась по локальному официальному руководству PostgreSQL17
(functions-admin, functions-datetime, transaction-iso), без заявления актуальной
онлайн-проверки. Native PostgreSQL17.11 — PASS; Docker остаётся BLOCKED из-за
root-owned Docker.raw. Это серверная локальная проверка A01: HTTP/queryService/UI,
куб/группировки, браузерная OLAP-приёмка, F02, deployment и публикация не заявляются.


## A02 — многомерные запросы и HTTP аналитики

Реализованы `queryService`, controller и route `/analytics`, подключённые к
существующему Express-приложению. GET status возвращает последний успешный
RefreshResult/null; POST refresh использует ранее проверенный атомарный A01-сервис;
GET cube/facts возвращают `{snapshot,rows}`/`{snapshot,facts}`.

Куб поддерживает field/crop/season/date/month, срезы по IDs и включительному
интервалу дат, консолидацию поле→культура→хозяйство и перестановку измерений pivot.
SQL identifiers выбираются из whitelist, значения фильтров передаются pg отдельно.
Месяц содержит год (YYYY-MM), озимый сезон определяется явным season_id посева,
а не календарным годом. Детализация сохраняет одну запись на исходный сбор и
snapshot-названия; несколько сборов одного посева суммируются каждый один раз.
План/факт остаётся в core reports C06, план и посевная площадь не присоединяются
к фактам analytics.

Урожайность считается на сервере из сумм массы и убранной площади:
10т/2га + 20т/8га = 30т/10га = 30ц/га. Записанная масса0 при положительной
площади даёт yield0. При отсутствии фактов rows=[]: искусственная итоговая строка
с нулями не создаётся. До первого refresh metadata=null; после пустого успешного
refresh metadata существуют с factsCount/grossHarvest=0.

Весь ответ читается одной REPEATABLE READ READ ONLY транзакцией: последний run,
проверки dimension IDs и строки. Читаются только analytics-таблицы, без live core
joins. Поэтому изменения core, включая подписи и удаления, не меняют снимок до
следующего явного обновления. Оба gate-теста останавливают настоящий PostgreSQL
reader после metadata SELECT, выполняют core update и полный refresh другим
connection, затем разрешают row SELECT: ответ сохраняет старые totals/labels и
тот же run. Проверены реальные transaction_isolation и transaction_read_only.

HTTP400/INVALID_REQUEST покрывает неизвестные/повторные/пустые параметры,
неизвестные/дублированные группировки, типы, несуществующие даты и обратный интервал.
HTTP404/NOT_FOUND — явно указанный ID, отсутствующий в каталоге непустого снимка;
ID без фактов или пустой снимок дают200/пустые строки. HTTP409/
ANALYTICS_REFRESH_RUNNING проверен реальным advisory lock. HTTP503/
DATABASE_UNAVAILABLE проверен детерминированной ошибкой драйвера, без раскрытия
внутренних сведений и без подключения к другой БД.

### Свидетельства и ограничения A02

`PATH=/opt/homebrew/opt/node@22/bin:$PATH npm --prefix backend test -- test/analyticsQueries.test.js`:
RED14/14 ожидаемых MODULE_NOT_FOUND до query layer; первый GREEN13/14 выявил
погрешность JS-сложения decimal DTO в тесте (13986.699999999999 вместо13986.7).
Проверка точных четырёхзнаковых единиц исправлена без изменения SQL/контракта;
добавлен отдельный тест нескольких сборов посева. Финальный focused15/15 PASS.
`npm --prefix backend test`: один полный финальный прогон161/161 PASS,
failed/skipped/cancelled=0; длительность10.39с.
Canonical40 фактов дают те же массы/площади, что core в момент refresh.

Подробные сырые журналы и handoff A03 находятся в локальном
`.superpowers/sdd/2026-10-11-agro-manager-postgresql/task-14-report.md` и соседних
`task-14-*.log`. Точный DTO и URLSearchParams-кодирование описаны в DOCUMENTATION.md.
Все writes/reset выполнялись существующим guarded helper после URL+
current_database() проверки agro_manager_test. Основная БД, original checkout и
миграции001–004 не изменялись; main refresh не выполнялся. Основная004 и F02 впереди.
Native PostgreSQL17.11 подтверждён; Docker остаётся BLOCKED из-за root-owned
Docker.raw. Онлайн-свежесть SQL-документации, UI/browser OLAP, deployment и публикация
не заявляются. A03 должен отдельно реализовать экран, состояния и браузерную приёмку.

## A03 — клиент многомерного анализа урожая

Экран `/analytics` реализует срез по полю/культуре/сезону/датам, вращение осей, консолидацию до хозяйства и детализацию до отдельных сборов. Строки и timestamp/factsCount берутся из одного ответа куба; детализация подписана своим snapshot. Никаких live-подмен названий измерений нет. Варианты фильтров получены из unfiltered фактов. Локальный режим всех сезонов не меняет общий выбранный сезон; смена общего сезона не вызывает обновление хранилища.

Урожайность в ячейках и итогах вычисляется как сумма тонн ×10 / сумма гектаров. Пустой срез не содержит фиктивного нуля; записанный нулевой урожай остаётся нулём. Начальный snapshot=null и завершённый пустой snapshot различаются. Явный refresh доступен агроному в UI, повторная отправка блокируется; ошибка сохраняет предыдущие данные. Поздние ответы не меняют новый контекст фильтров/осей. Demo сообщает о необходимости PostgreSQL и не отправляет analytics/XML запросы.

### Результаты приёмки A03

Frontend:16 suites,101/101 PASS; backend161/161 PASS; type-check и normal/demo production builds PASS. Реальный Chromium151.0.7922.34, Playwright1.60, native PostgreSQL17.11: полный PostgreSQL E2E6/6 PASS (включая core,XML,DOCX), demo E2E7/7 PASS. После финальных UI-правок focused OLAP E2E2/2 PASS. Исходный RED обеих новых frontend-suites получен до реализации, затем GREEN; точные команды и сырые журналы — `.superpowers/sdd/2026-10-11-agro-manager-postgresql/task-15-report.md` и `task-15-evidence/`.

Независимый OLAP fixture проверяет срез10т/2га, поворот и хозяйство30т/10га/30ц-га, детализацию до2 фактов; shared-сезон2025 даёт12т/4га без POST refresh; все сезоны42т/14га без смены shared selection. После correction10→30т источник изменяется, snapshot остаётся30т до кнопки, затем50т/10га. После удаления второго сбора остаётся50т до кнопки, затем30т/2га/150ц-га и factsCount2. Timestamp сохраняется до и меняется после refresh. Guest initial state без refresh/инициализации. Demo OLAP не отправляет analytics/XML requests.

gstack/browse дополнительно проверил реальный UI на canonical40 фактах:13986.7т/3686.8га/37.9372ц-га, screenshot desktop/mobile просмотрены. Ширины375/768/1280 без body overflow; широкая таблица прокручивается внутри контейнера. Аналитика после прямой загрузки без console errors. Ранее посещённый Dashboard имеет известные внешние OSM/weather proxy failures; их исправление не заявляется.

Все тестовые writes через guarded agro_manager_test (URL + current_database); основная БД не reset/reseed/domain-write/refresh. Основная004/F02, Docker, production lifecycle и публикация остаются за рамками доказательств A03. Старый CRA/caniuse-lite и middleware deprecation warnings сохранены без broad upgrade.

## F01: SQL-комплект, модели и перенос экземпляра

Созданы README, ER/реляционная модель, словарь данных, обоснование3НФ оперативной
схемы и объяснение намеренной денормализации analytics/audit. Покрытие SQL связано
с метаданными21 запросов: проекция, селекция, объединение, пересечение, разность,
декартово произведение, условное и естественное соединения, переименование.
Каждая операция встречается минимум в3 разных IDs, деление исключено.
NATURAL JOIN использует только явно ограниченные подзапросы с одним общим ключом.
Контрольный JSON выведен вручную из canonical backend seed и не обновляется checker-ом.

Каноническая проверка: 21/21 запрос совпал со статическим expected-results.json.
`coursework:check` — read-only, не меняет пользовательские данные. В integration
source fixture только agro_manager_test, URL и current_database проверяются до
reset. После seed сохранены100 событий аудита; явный refresh дал40 фактов,
13986.7т/3686.8га, урожайность37.9372355430ц/га. Основная БД не менялась.

`db:backup`/`db:restore` сохраняют плановый Docker-путь; разрешён явно выбранный
native17 fallback. Источник dump проверяется на имя и major17. Restore отказывает
для active/source/системных имён, любых существующих целей (включая пустые),
невалидных имён, неизвестных flags, отсутствующего/некорректного архива. Новую
agro_restore_* БД создаёт сама команда из template0; затем проверяет владельца,
фактическое имя и пустоту. Архив — всей БД; single-transaction/exit-on-error,
без clean/overwrite/disable-triggers. Credentials не попадают в argv/логи.
Внешние DOCX-файлы, роли/ACL и переключение приложения не входят в перенос.

Настоящий native pg_dump/pg_restore сохранил17таблиц:10core,6analytics,1реестр.
Сравнены **все строки всех таблиц**, включая100audit,40facts,1refresh_run и4записи
schema_migrations с checksum; также типы/обязательность столбцов, определения FK/
CHECK/UNIQUE/PK, индексы, триггеры, функции и процедура. Число сборов и суммы
массы/площади/расчётная урожайность совпали в core и analytics. После restore
проверены HTTP create/read/update/delete сезона, отказ guard при уменьшении
поля, CALL register_harvest и новый audit event при UPDATE работы. Источник
после этих действий совпадает со своим исходным снимком.

Существующая пустая и затем заполненная собственная тестовая цель были отклонены
без потери контрольной строки. Усечённый custom archive прошёл чтение TOC, затем
получил настоящий отказ pg_restore после создания новой цели: все user tables
отсутствуют, подтверждён атомарный rollback. Новые цели удалены только тестом,
который сам подтвердил их создание; DROP без FORCE, preexisting DBs не удаляются.
CLI также проверены; неизвестный --clean отклонён до CREATE.

Focused F01:6/6 PASS без skipped/cancelled. RED перед реализацией:
MODULE_NOT_FOUND checkCourseworkQueries. Промежуточная проверка нашла неточную
метку selection у J03 без WHERE; метка убрана, условное JOIN осталось, покрытие
selection20. Эталонные значения при этом не менялись. Сырые журналы и точные
команды — `.superpowers/sdd/2026-10-11-agro-manager-postgresql/task-16-report.md`
и `task-16-evidence/`. Полный backend после финального кода:167/167 PASS (14.1с), без failures/skips/cancelled.

Ограничения: native PostgreSQL17.11 PASS; Docker runtime BLOCKED из-за
существующего root-owned Docker.raw, ремонт не выполнялся. Docker argv без shell
проверены, но это не runtime-доказательство. Опции инструментов сверены с
официальным **локальным** HTML-manual PostgreSQL17 (app-pgdump/app-pgrestore),
онлайн-доступ не заявляется. GitHub Pages продолжает отдельный demo-режим;
F01 backend/docs изменения не являются новой browser/demo-приёмкой.

Для F02: проверить разрешённое применение004 к основной БД и явный refresh,
перезапуск/CRUD/SQL/XML/OLAP в общей приёмке, актуальные browser/demo регрессии;
Docker-перенос повторить после устранения внешней проблемы окружения.
Текущий комплект не утверждает принятие преподавателем, завершение формального
DOCX-отчёта, production deployment или публикацию.

Полный backend-прогон оставлял последнюю fixture общего набора. После него
в тест добавлены только безопасные source/target имена в evidence-вывод и выполнен
focused6/6 повторно (green-final.log). Поэтому итоговая agro_manager_test содержит
canonical seed и40фактов; это временная test fixture, не основная БД. Следующие
тесты всё равно должны готовить данные через guarded helper. Проверка pg_database
после cleanup вернула0 agro_restore_* целей; dump-файлы также удалены тестами.
