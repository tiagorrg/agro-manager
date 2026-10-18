# Основная БД и сезонный учёт Implementation Plan

**Статус на 19.10.2026:** план утверждён пользователем 18.10.2026; C01–C09 реализованы и прошли поэтапное ревью. Итоговые измерения и ограничения — [F02 acceptance-results](../../coursework/database/acceptance-results.md). На19.10 общее независимое ревью и ревью исправлений I01–I03/M01–M02 завершены Approved без новых Critical/Important.

Чекбоксы отмечают фактически выполненные шаги; исходные команды/намерения сохранены. Историческое отклонение18.10: согласованный native PostgreSQL17.11 вместо недоступного Docker. Исторический Docker BLOCKED18.10 заменён D01 PASS19.10 на runtime48b9531: backend173/PGbrowser7/SQL24, реальные Docker dump/restore/rollback. Собственные ресурсы удалены, native main сохранена; [evidence](../../coursework/database/evidence/d01-docker-checks.txt).

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Получить работающее приложение с постоянной PostgreSQL, сезонами, посевами, CRUD, аудитом и совместимым demo.

**Architecture:** Общие предметные сервисы вызывают SQL-репозитории через переданный клиент транзакции. Express-приложение отделяется от запуска HTTP-сервера. React использует единый выбранный сезон и явное обновление запросов; demo реализует тот же контракт локально.

**Tech Stack:** PostgreSQL 17, `pg` 8, Node.js 22/CommonJS, Express 5, React 19, TypeScript 5, Zustand 5, `node:test`, Jest/Testing Library, Playwright.

**Spec:** [Утверждённая спецификация](../specs/2026-10-06-agro-manager-database-design.md); порядок частей — [общий план](2026-10-11-agro-manager-postgresql.md).

## Global Constraints

- «Для пары `field_id + season_id` существует не более одного посева. У посева ровно одна культура.»
- «Сезон задаётся явной записью и может пересекать границу календарного года.»
- «Площади хранятся в гектарах, масса урожая — в тоннах, урожайность — в центнерах на гектар.»
- «Фактическая урожайность вычисляется: `масса_т × 10 / площадь_га`.»
- «Публичная сборка должна по-прежнему работать без Express и БД, включая карту, сезонные данные и DOCX-шаблоны.»
- Остальные Global Constraints общего плана включены по ссылке. Не менять `useFetch`, не объединять backend/demo по ID; не добавлять новую auth-систему или инфраструктуру вне локального PostgreSQL.

## Review Focus

- DATE и озимые в разных TZ: возвращать исходные `YYYY-MM-DD`, явный сезон — C02/C03.
- Смена сезона при незавершённом запросе: старый ответ не появляется на карте — C08.
- Одновременное изменение площади и регистрация сбора: инварианты сохраняются — C03.
- Старое или повреждённое хранилище demo: сохранение исходника и шаблонов — C07.
- Несколько единиц техники и async DOCX: одна строка на операцию, полный список техники — C06/C09.

## 1. Окружение и соглашения для тестов

Команды выполняются из корня репозитория. Команды `npm --prefix backend run …` реализованы в соответствующих задачах. `npm --prefix backend test -- test/NAME.test.js` после C01 запускает только выбранный файл; без аргументов — все backend-тесты. Runner использует `node:test` с последовательными test files, при отсутствии test PostgreSQL завершает запуск ошибкой, а не молча пропускает проверки.

`compose.db.yml`: сервис `db` с persistent volume и БД `agro_manager`, отдельный `db-test` с непостоянными данными и БД `agro_manager_test`; порты по умолчанию 5432/5433 изменяемы через env. Helper читает только `TEST_DATABASE_URL`, проверяет имя `_test`, очищает только этот экземпляр. Сценарии конкуренции запускают два checked-out client внутри одного теста. Основная БД тестами не очищается.

## 2. Общие интерфейсы

### Backend

- `createApp({ db }) -> Express`: сборка приложения без `listen`; `db` имеет `query(text, values)` и `withTransaction(fn, { isolation, retries })`.
- `withTransaction(fn: (client) => Promise<T>, options) -> Promise<T>`: один client, rollback/release в гарантированном завершении; повтор только полного блока при `40001`/`40P01`, максимум 3 попытки, без внешних side effects в callback. Предметные записи — `SERIALIZABLE`; согласованные выборки/XML export — `REPEATABLE READ READ ONLY`.
- Репозитории получают `client` первым аргументом. Сервисы экспортируют фабрики `createFieldsService({db})`, `createCropsService({db})`, `createSeasonsService({db})`, `createPlantingsService({db})`, `createEquipmentService({db})`, `createOperationsService({db})`, `createHarvestsService({db})`; методы `list(filter)`, `get(id)`, `create(input)`, `update(id, patch)`, `remove(id)` возвращают Promise DTO; `remove` возвращает `{ deleted: true }`. Для передачи в XML сервисы также экспортируют `createInTransaction(client, inputWithId)` и `getStoredInTransaction(client, id)`; внутри них новая транзакция не открывается.
- `resolveReadSeason(client, seasonId?: string) -> Promise<Season|null>`: указанный отсутствующий ID →404; без ID → максимальная `dateEnd`, при равенстве `id ASC`; нет сезонов →null/пустые списки.
- `OperationDto`: строковые `id/plantingId/seasonId/fieldId/cropId`, фиксированный `type`, `calendarStatus`, вычисляемый `status` («Запланировано» →«План», остальные два состояния →«Факт»), обязательные `plannedDate` и совместимый `date`; время и actual-поля nullable; `equipmentIds: string[]`, `equipmentList: Equipment[]`, singular `equipmentId/equipment` nullable; enriched `field/crop` сохраняются. Признак завершения вычисляется исключительно `calendarStatus==='Выполнено'`; «Факт» не означает завершение.
- `FieldDto`: существующие поля + `seasonId: string|null`, `planting: Planting|null`, `currentCrop: CurrentCrop|null`. `HarvestDto`: существующие поля + `plantingId`, `seasonId`, `harvestedArea`; `grossHarvest` в т, вычисляемый `yield` в ц/га.
- `Season`: `{ id, name, dateStart, dateEnd }`; `Planting`: `{ id, fieldId, seasonId, cropId, area, plannedYield: number|null }`; `Crop`: `{ id, name, code, vegetationPeriod, plannedYield: number|null }`; `Equipment`: `{ id: string, name, type: string, model, regNumber: string|null }`.
- Ошибка JSON: `{ ok:false, error:{ code, message, details? } }`. Успешные старые ответы не оборачивать в новый envelope; документы сохраняют свой existing success envelope. SQL `23505/23503` →409, `23514` и предметные правила →422, неправильный DTO →400, отсутствие записи →404, потеря подключения →503. `40001/40P01` после исчерпания повторов →409 `CONCURRENT_CHANGE`, непредвиденные ошибки →500 с общим сообщением.

### HTTP

- `/fields`, `/crops`, `/seasons`, `/plantings`, `/equipment`: GET list/detail, POST, PUT `/:id`, DELETE `/:id`. Existing PUT `/fields/:id` остаётся partial patch. GET `/fields/catalog` — физические поля без сезонной проекции для справочника; зарегистрировать до `/:id`.
- `/operation-types`: GET фиксированного каталога четырёх существующих кодов. Внешние ключи защищают удаление используемого типа; произвольные новые коды в интерфейс первой версии не добавлять.
- `/operations`: existing GET/POST/PATCH + PUT/DELETE `/:id`. Новый POST/PUT принимает `{ plantingId,type,plannedDate,plannedTimeStart?,plannedTimeEnd?,calendarStatus?,actualDate?,actualTimeStart?,actualTimeEnd?,equipmentIds?,description? }`.
- PATCH `/operations/:id/reschedule` меняет план, принимает существующие `date/timeStart/timeEnd`; PATCH `/:id/status` принимает `{ calendarStatus,actualDate?,actualTimeStart?,actualTimeEnd? }`, завершение без фактической даты →422.
- `/harvests`: GET list/detail, POST, PUT/DELETE `/:id`; запись `{ plantingId,date,grossHarvest,harvestedArea,grainQuality? }`. Смена `plantingId` существующего урожая запрещена →422; ошибочную привязку исправлять явным удалением и новой регистрацией.
- Сезонные списки, карточка поля, dashboard, reports и recommendations принимают `seasonId`. После удаления season ID сохранённый клиентом не должен оставаться активным. POST с `plantingId` не зависит от сезона по умолчанию. Legacy POST операции поддерживается по правилам spec.

### Frontend

В `src/entities` определяются DTO, соответствующие Backend выше. `CalendarOperation` становится alias общего `Operation`, а не второй несовместимой формой. API-функции сохраняют текущие имена; `fetchFields(seasonId?)`, `fetchFieldDetail(id,seasonId?)`, `fetchOperations(seasonId?)`, `fetchDashboard(seasonId?)`, `fetchRecommendations(seasonId?)`, `fetchReports({…filters,seasonId?})`. Новые CRUD-модули экспортируют `fetchX/createX/updateX/deleteX` для `Seasons`, `Crops`, `Plantings`, `Equipment`, `Harvests` (единственное число в create/update/delete).

`useSeasonStore`: `{ seasons, selectedSeasonId, loading, error, dataRevision, loadSeasons(), selectSeason(id), invalidateData() }`. `useSeasonData<T>(fetcher, seasonId, dataRevision)` делает запрос по двум явным зависимостям, очищает старое значение и игнорирует запоздалый результат; состояния `{ data,loading,error,reload }`. Поведение existing `useFetch` не меняется.

## C01: PostgreSQL, миграционный runner и тестовый backend

**Files:** Create `compose.db.yml`, `backend/.env.example`, `backend/src/app.js`, `backend/src/db/pool.js`, `backend/src/db/transaction.js`, `backend/src/db/migrate.js`, `backend/src/middleware/errorHandler.js`, `backend/scripts/migrateDatabase.js`, `backend/scripts/runTests.js`, `backend/test/helpers/testDatabase.js`, `backend/test/databaseInfrastructure.test.js`; Modify `backend/src/index.js`, `backend/package.json`, `backend/package-lock.json`, `.gitignore`.

**Interfaces:** Produces `createApp`, `db.query`, `withTransaction`, `migrate(client, migrationDir) -> Promise<void>` и `db:migrate`; test helper `resetTestDatabase() -> Promise<db>`, `startTestApp({db}) -> Promise<{url,close}>`, `closeTestDatabase()`. Последующие задачи используют их.

- [x] Написать `databaseInfrastructure.test.js`: commit сохраняет запись; exception откатывает; повтор transaction использует новый полный блок; client released; изменённый checksum выполненной миграции →ошибка; wrong TEST_DATABASE_URL →отказ до очистки; `/health/db` при недоступной БД →503.

Контрольный тест: `test('transaction rolls back on exception')`; assertions: `await assert.rejects(() => db.withTransaction(async client => { await client.query('INSERT INTO tx_probe VALUES (1)'); throw new Error('rollback'); })); assert.equal((await db.query('SELECT count(*)::int AS n FROM tx_probe')).rows[0].n, 0)`. `tx_probe` создаётся только в test DB fixture.
- [x] Запустить тест и получить FAIL до подключения; поднять разрешённое окружение. **Выполнено через согласованный native fallback17.11.** Исходная Docker-команда `docker compose -f compose.db.yml up -d --wait db db-test` была BLOCKED18.10 из-за root-owned Docker.raw; D01 получила PASS19.10 без ремонта диска/прав.
- [x] Добавить `pg@8` с lockfile, SQL-runner: реестр `public.schema_migrations(version,checksum,applied_at)`, advisory lock на runner, каждая новая migration в transaction. Node22 env-file `.env.local`, `.env.example` разрешить в git точным исключением; actual `.env.local` не коммитить. Обработчики получают db через app factory; `/health` сохраняет текущий смысл, `/health/db` выполняет `SELECT 1`.
- [x] Запустить тест и `db:migrate` дважды; PASS, без повторного исполнения миграций. Проверить штатное закрытие HTTP и pool; зафиксировать image digest PostgreSQL17 в документации окружения.
- [x] Commit: `git add compose.db.yml backend/src/app.js backend/src/db backend/src/middleware backend/src/index.js backend/scripts backend/test/helpers backend/test/databaseInfrastructure.test.js backend/package.json backend/package-lock.json .gitignore`, добавить отслеживаемый `backend/.env.example`; `git commit -m "Подготовить PostgreSQL и тестовое окружение backend"`.

## C02: Таблицы и воспроизводимый перенос учебных данных

**Files:** Create `backend/db/migrations/001_core.sql`, `backend/db/seeds/legacy-manifest.json`, `backend/scripts/seedDatabase.js`, `backend/src/db/legacySeed.js`, `backend/test/coreModel.test.js`, `backend/test/legacySeed.test.js`; Modify `backend/package.json`.

**Interfaces:** Produces десять `core` таблиц из spec, `seedLegacy(client, manifest) -> { counts, differences }`, `db:seed`. C03 добавляет правила к этой модели. Legacy исходные массивы остаются в `backend/src/data` только как источники seed, исключение — реквизиты и шаблоны.

- [x] Тесты: две культуры для `(field1,season2026)` →23505; missing FK →23503; `currentCrop` не является column поля; одинаковые даты сериализуются неизменно при TZ UTC/Moscow; после seed 10 полей, 5 сезонов, 50 посевов, 50 операций, 40 сборов. Все legacy IDs сохранены.

Контрольный тест: `test('legacy seed preserves mass units')`; assertions: `assert.equal(result.counts.harvests,40); assert.equal((await client.query("SELECT gross_t::text FROM core.harvests WHERE id='h1'")).rows[0].gross_t,'583.2000')`. Column массы во всех миграциях/репозиториях — `gross_t`, площади сбора — `harvested_area`.
- [x] Запустить оба теста, получить FAIL до схемы/manifest.
- [x] DDL: ID `text`, площадь/масса `numeric(16,4)`, плановая урожайность `numeric(12,4)`, даты `date`, время `time(0)`, аудит `timestamptz`, GeoJSON/snapshots `jsonb`; UNIQUE cadastral/registration при non-null, code/name/pair; RESTRICT зависимых FK, CASCADE только назначения техники операции; аудит без FK на удаляемую операцию. Индексы на FK/фильтры посева и даты. UUID новых записей генерирует backend через `crypto.randomUUID()`.
- [x] Manifest фиксирует сезоны 2022–2026 с интервалами `01 сентября предыдущего года → 31 декабря года урожая`; каждой записи явные `seasonId/plantingId`. Historical plannedYield=null, 2026 — копия справочного плана. HarvestedArea=площадь поля как реконструкция demo; масса без ×10; исходный yield сверяется с новым с допуском округления. PlannedDate=legacy.date; actualDate=legacy.date только у «В процессе/Выполнено» с исходным `status=Факт`; обе даты реконструированы и описаны. Статус берётся из calendarStatus; overlap техники не исправляется. `db:seed` требует пустые основные таблицы, повторный запуск отказывает без удаления/перезаписи данных.
- [x] Получить PASS и отчёт seed, проверить 583.2 т, 120.5 га и вычисляемые 48.398… ц/га для h1. Commit: `git add backend/db backend/src/db/legacySeed.js backend/scripts/seedDatabase.js backend/test/coreModel.test.js backend/test/legacySeed.test.js backend/package.json`; `git commit -m "Создать сезонную модель БД и перенос учебных данных"`.

## C03: Предметные ограничения, регистрация урожая и аудит

**Files:** Create `backend/db/migrations/002_core_rules.sql`, `backend/db/migrations/003_operation_audit.sql`, `backend/test/coreRules.test.js`, `backend/test/operationAudit.test.js`.

**Interfaces:** Produces `core.register_harvest(p_id text,p_planting_id text,p_date date,p_mass_t numeric,p_area_ha numeric,p_quality text)` как procedure без собственного COMMIT; triggers `guard_planting_write`, `guard_harvest_write`, `guard_field_write`, `guard_season_write`, `guard_operation_write`, `audit_operation_change`. Все способы записи, включая XML, проходят эти ограничения.

- [x] Тесты: сумма harvestedArea≤planting.area≤field.area; положительные площади/неотрицательная масса и запрет NUMERIC NaN; дата входит в season; shrink field/planting/season при истории отклоняется; смена культуры с историей отклоняется; parent поля/сезона посева неизменяемы; actualDate обязательна при «Выполнено»; delete parent with children отказывает. Два concurrent сбора по 60 га для посева 100 га не могут оба сохраниться; сбор параллельно уменьшению площади тоже не нарушает правило.

Контрольный тест: `test('concurrent harvests cannot exceed planted area')`; assertions после двух клиентских транзакций для fixture100га: `assert.equal(results.filter(r=>r.status==='fulfilled').length,1); assert.equal((await client.query('SELECT sum(harvested_area)::text AS a FROM core.harvests WHERE planting_id=$1',[plantingId])).rows[0].a,'60.0000')`. Нельзя ограничиться последовательными вызовами.
- [x] Запустить `npm --prefix backend test -- test/coreRules.test.js test/operationAudit.test.js`, получить FAIL на отсутствующих правилах.
- [x] Ограничения одной строки — CHECK/FK/UNIQUE; межстрочные — triggers. Блокировать связанные season/field/planting строки в фиксированном порядке и повторно проверять агрегаты после блокировки; app writes выполняются SERIALIZABLE с retry C01. Прямые SQL INSERT/UPDATE/DELETE тоже тестируются, а не только procedure. Audit INSERT/UPDATE/DELETE сохраняет контекст; изменение `operation_equipment` добавляет UPDATE-event с snapshots полного списка техники, чтобы assignment-only update не был невидимым. Parent DELETE snapshot фиксируется до cascade assignments; их cascade не создаёт ложных UPDATE-событий уже удалённой операции. Один пользовательский update может содержать несколько событий SQL; журнал не выдаётся за идентификацию автора.
- [x] В тестах использовать mass=0 с positive area, отсутствие урожая отдельно, два сбора 10т/2га и 20т/8га →30 ц/га; audit rollback не оставляет события; удаление операции сохраняет audit. Все сценарии PASS.
- [x] Commit: `git add backend/db/migrations/002_core_rules.sql backend/db/migrations/003_operation_audit.sql backend/test/coreRules.test.js backend/test/operationAudit.test.js`; `git commit -m "Добавить правила целостности урожая и аудит операций"`.

## C04: Репозитории и HTTP справочников, полей и посевов

**Files:** Create repositories и services для пяти сущностей по карте ниже; `backend/src/services/core/seasonResolver.js`, `backend/src/presenters/fieldsPresenter.js`, `backend/src/presenters/numericDate.js`, `backend/test/referenceDataApi.test.js`, `backend/test/plantingsApi.test.js`. Modify `backend/src/controllers/fieldsController.js`, `backend/src/routes/fields.js`, `backend/src/app.js`.

| Entity | Create repository | Create service | Controller | Route |
|---|---|---|---|---|
| fields | `backend/src/repositories/fieldsRepository.js` | `backend/src/services/core/fieldsService.js` | Existing fieldsController | Existing fields route |
| crops | `backend/src/repositories/cropsRepository.js` | `backend/src/services/core/cropsService.js` | `backend/src/controllers/cropsController.js` | `backend/src/routes/crops.js` |
| seasons | `backend/src/repositories/seasonsRepository.js` | `backend/src/services/core/seasonsService.js` | `backend/src/controllers/seasonsController.js` | `backend/src/routes/seasons.js` |
| plantings | `backend/src/repositories/plantingsRepository.js` | `backend/src/services/core/plantingsService.js` | `backend/src/controllers/plantingsController.js` | `backend/src/routes/plantings.js` |
| equipment | `backend/src/repositories/equipmentRepository.js` | `backend/src/services/core/equipmentService.js` | `backend/src/controllers/equipmentController.js` | `backend/src/routes/equipment.js` |

**Interfaces:** Produces service/repository conventions §2 и CRUD routes. `numericDate.js`: `asFiniteNumber(decimalText)`, `asIsoDate(dateText)`. No global NUMERIC parser override.

- [x] HTTP tests: CRUD сохраняется; read season defaults latest/tie id; explicit missing season404; no seasons →empty seasonal lists; `/fields/catalog` возвращает физические поля; field without planting `currentCrop=null`; UNIQUE/FK failures409, malformed JSON400, предметные rules422; get fields does not leak planting другого сезона.

Контрольный тест: `test('unplanted field has null crop')`; assertion HTTP detail fixture без посева: `assert.equal(response.status,200); assert.equal(body.currentCrop,null); assert.equal(body.planting,null)`.
- [x] Запустить оба API-теста, получить FAIL для новых маршрутов.
- [x] Реализовать параметризованные repository methods и services; DTO формируются presenters. PUT посева изменяет только area/plannedYield/cropId, fieldId/seasonId неизменяемы. Уменьшение сезона не обходится каскадом правок работ. POST выдаёт201, delete200 `{deleted:true}`; GET detail missing404. Add GET `/operation-types` fixed catalogue through `backend/src/routes/operationTypes.js` and `backend/src/controllers/operationTypesController.js`.
- [x] Получить PASS, roundtrip UTF-8 кадастрового номера/name и GeoJSON, конечные numeric DTO; run C01–C03 regression.
- [x] Commit перечисленных repository/service/controller/route/presenter файлов и tests: `git commit -m "Перевести поля и сезонные справочники на PostgreSQL"`.

## C05: Операции, назначения и CRUD урожая

**Files:** Create `backend/src/repositories/operationsRepository.js`, `backend/src/repositories/harvestsRepository.js`, `backend/src/services/core/operationsService.js`, `backend/src/services/core/harvestsService.js`, `backend/src/presenters/operationsPresenter.js`, `backend/src/presenters/harvestsPresenter.js`, `backend/test/operationsCompatibility.test.js`, `backend/test/harvestsApi.test.js`; Modify existing controllers/routes operations и harvests.

**Interfaces:** Produces OperationDto/HarvestDto и HTTP §2. `harvestsService.createInTransaction` calls procedure C03; update/delete enforce same triggers. `operationsPresenter` owns projected date/time/status/equipment fields for all later consumers.

- [x] Тесты: legacy operation POST resolves only exact default planting; mismatch422; reschedule меняет только plan; completed without actualDate422; projection выбирает целиком один набор; scalar equipment при 0/2 assignments=null, при1=id; assignments списком стабильны по id. DELETE сохраняет audit; duplicate equipment IDs отклоняется400.

Контрольный тест: `test('completion requires actual date')`; assertions для PATCH без actualDate: `assert.equal(response.status,422); assert.equal(stored.calendarStatus,'Запланировано')`; для повторного PATCH с датой: `assert.equal(completed.calendarStatus,'Выполнено'); assert.equal(completed.date,completed.actualDate); assert.equal(completed.plannedDate,originalPlannedDate)`.
- [x] Запустить два теста, получить FAIL до newcontract.
- [x] Реализовать CRUD/transacted assignment replacement; без повторного хранения cropId/fieldId/status. Harvest update не меняет plantingId; registration returns reread HarvestDto in same transaction. Незнакомый type400; actualDate=null при reopen допускается только при непротиворечивом статусе; PUT partial omissions сохраняют existing values, explicit null очищает nullable поля.
- [x] Получить PASS на API; перезапустить два test-app instances последовательно с одной test DB и прочитать созданную запись; simulated db outage503, никаких array fallback.
- [x] Commit только Files задачи: `git commit -m "Перенести операции и учёт урожая в PostgreSQL"`.

## C06: Dashboard, отчёты, рекомендации и DOCX

**Files:** Create `backend/src/repositories/seasonConsumersRepository.js`, `backend/src/services/dashboardService.js`, `backend/src/services/reportsService.js`, `backend/src/services/recommendationsService.js`, `backend/test/seasonConsumers.test.js`, `backend/test/documentsDatabase.test.js`; Modify controllers dashboard/reports/recommendations, `backend/src/services/documents/documentDataResolver.js`, `backend/src/services/documents/documentTemplateService.js`, `backend/src/controllers/documentsController.js`, `backend/test/documentsEnterpriseMarkers.test.js`.

**Interfaces:** `loadSeasonContext(client,seasonId) -> { season,fields,plantings,operations,harvests,crops,equipment }` is one consistent read transaction. `resolveDocumentData({...existing,seasonId?}) -> Promise<DocumentPayload>`; caller `generateDocument` awaits it. Existing token names/headers/template storage preserved.

- [x] Tests: две культуры field1 в разных seasons дают правильные historical crop и сборы; completed count только «Выполнено»; empty dataset no NaN; recommendations содержат только выбранный сезон. DOCX single/registry содержат DB-updated field name, сортированный полный список техники и одну строку на операцию; existing enterprise markers остаются.

Контрольный тест: `test('DOCX registry uses selected season without equipment duplicates')`; assertions после `await resolveDocumentData(input)`: `assert.equal(payload.operations_count,'1'); assert.equal(payload.items.length,1); assert.equal(payload.items[0].item_equipment_name,'Комбайн; Трактор')`, при fixture со стабильным порядком ID.
- [x] Запустить 3 затронутых теста, получить FAIL при array consumers/синхронном resolver.
- [x] Перевести consumers на DB context; текущие recommendation алгоритмы сохранить с planned overdue и actualDate для начатых работ, today Moscow, историческому сезону не выдавать «работы на завтра». Dashboard totalArea — площадь физических полей, cropDistribution — посевная площадь; остаток «Не засеяно»; activeFields — число полей с посевом. Выполненные/общие ops и новое поле `seasonHarvest` относятся к выбранному сезону. `areaTrend=null` вместо неподтверждённых 5%; `yieldByYear` — история до выбранного сезона включительно, label по году окончания сезона. Legacy `harvestForecast` остаётся последним известным историческим сбором в этой истории и подписывается в интерфейсе «Последний известный сбор»; это не новая прогнозная модель. `seasonHarvest=0` при отсутствии сборов сопровождается «Нет данных по урожаю», а зарегистрированный нулевой сбор — числом0.
- [x] Registry filters `seasonId+date range+field`; existing equipment token values — значения полного списка через `; `, без потери единиц и дублирования строк. Await цепочку resolver→template service→controller; тест existing enterprise fixture isolated. Get PASS; `rg` подтверждает отсутствие runtime imports 5 legacy массивов вне seed.
- [x] Типы dashboard (`seasonHarvest`, nullable areaTrend) обновляются вместе с frontend DTO в C07/C08. Commit Files задачи: `git commit -m "Подключить сезонные отчёты и DOCX к базе данных"`.

## C07: Версионированное demo-хранилище

**Files:** Create `src/shared/demo/storage.ts`, `src/shared/demo/seed.ts`, `src/shared/demo/seasonalData.ts`, `src/shared/demo/storage.test.ts`, `src/shared/demo/seasonalData.test.ts`, `src/entities/season/types.ts`, `src/entities/planting/types.ts`, `src/entities/crop/types.ts`; Modify `src/shared/demo/api.ts`, `src/shared/demo/documents.ts`, `src/entities/field/types.ts`, `src/entities/operation/types.ts`, `src/entities/harvest/types.ts`, `src/entities/equipment/types.ts`, `src/entities/document/types.ts`.

**Interfaces:** `readDemoSnapshot() -> {data: DemoSnapshot|null,error: DemoStorageError|null,legacyBackup: string|null}`, `mutateDemoSnapshot(fn)`, `exportLegacyBackup() -> Blob`. Snapshot `agro_demo_v2:database`, version2, stores all core editable entities; document-template keys remain v1. `demoRequest` produces DTO §2; `demoData` exports сезонные выборки для DOCX.

- [x] Tests: valid v1 fields/ops migrate independently of backend; v1 conflicting crop stops migration with untouched original backup; malformed JSON/storage quota errors visible; fields/seasons/harvest CRUD persists; backend h3 is never substituted for demo h3; user DOCX templates/hidden defaults preserved. Null currentCrop and weighted yields agree with contract.

Контрольный тест: `test('broken legacy JSON is retained for download')`; assertions при исходной строке `'broken{'`: `assert.equal(result.data,null); assert.equal(result.legacyBackup,'broken{'); expect(result.error).not.toBeNull(); expect(localStorage.getItem('agro_demo_v1:document_templates')).toBe(originalTemplates)`.
- [x] Запустить `CI=true npm test -- --watchAll=false --runTestsByPath src/shared/demo/storage.test.ts src/shared/demo/seasonalData.test.ts`, получить FAIL.
- [x] Разделить большой demo/api только по storage/seed/domain, оставив entrypoint. Compute defaults/seasons explicitly; JSON backup missing/null informs UI, no silent reset. Сначала backup, затем atomic single-key write нового snapshot; old data не удаляется. Equipment IDs строки; Harvest units исправить; новые DTO не меняют useFetch.
- [x] Получить PASS и `npm run type-check` с согласованными типами; места newnullable currentCrop временно исправить в существующих потребителях минимальными null guards, список этих файлов включить в коммит (полная refetch интеграция C08).
- [x] Дополнить `src/shared/api/operations.ts` alias `CalendarOperation=Operation` в этой задаче, чтобы demo и потребители не работали с двумя несовместимыми DTO до C08. Общие типы новых запросов вводятся совместимо с legacy CreateOperationInput. Commit Files задачи и затронутые null consumers: `git commit -m "Добавить сезонную модель и безопасный перенос demo-данных"`.

## C08: Общий сезон и обновление всех экранов

**Files:** Create `src/store/seasonStore.ts`, `src/shared/lib/useSeasonData.ts`, `src/components/SeasonSelector.tsx`, `src/shared/api/seasons.ts`, `src/shared/api/plantings.ts`, `src/shared/api/crops.ts`, `src/shared/api/equipment.ts`, `src/shared/api/harvests.ts`, `src/store/seasonStore.test.ts`, `src/shared/lib/useSeasonData.test.tsx`, `src/shared/api/seasonQueries.test.ts`; Modify `src/shared/api/client.ts`, fields/operations/dashboard/reports/recommendations/documents API, `src/store/mapStore.ts`, `src/store/mapStore.test.ts`, `src/app/layout.tsx`, all seasonal pages and consumers below.

**Interfaces:** Produces store/hook/API functions §2; removes single shared `fieldsCache` instead of adding another cache. `ApiError` содержит status/code/message/details; export `requestJson<T>(path, options):Promise<T>` и `requestBlob(path, options):Promise<Blob>` в client.ts, apiClient сохраняет текущие get/post/put/patch/delete. Они доступны X03 и documents, JSON endpoints preserve success shape. Blob download helper освобождает созданный object URL после скачивания.

- [x] Тесты: season cache absent/mutations invalidate revision; latest default and remembered valid season; missing remembered ID resets safely; late season-A response ignored after B; map selectedDetail reset/reload on season with existing request counter; no planting neutral map and disabled new work. Planned/actual nullable times display without mixed sets.

Контрольный тест: `test('late season response cannot replace current data')`; resolve B then A for hook/store fixture, assert `expect(result.current.data?.seasonId).toBe('seasonB'); expect(result.current.loading).toBe(false)`.
- [x] Запустить указанные frontend-тесты и existing mapStore tests, получить FAIL на current hooks/cache.
- [x] Реализовать store/hook/API и интегрировать `src/pages/{Map,Dashboard,Fields,FieldDetail,Calendar,Operations,Reports,Documents}/index.tsx`, `src/components/{RiskRecommendationsCenter,InteractiveMap,MapSidebar,FieldHeader,FieldMetrics,FieldSeasonSummary,FieldSeasonPlan,CalendarSidebar,NewTaskModal}.tsx`, `src/widgets/dashboard/{FieldsMiniMap,CropPieChart,WeatherWidget}.tsx`, `src/widgets/navbar/index.tsx`, `src/widgets/TaskToast.tsx`. Виджеты менять только для season/null/status contract, без отдельного рефакторинга. Weather остаётся текущим; FieldSeasonPlan больше не фильтрует по текущему календарному году.
- [x] FieldSeasonSummary uses summed mass/area, nullable yield; все frontend isDone/count filters проверяют calendarStatus, не legacy «Факт». Registry resets selected op if it vanished on season; API errors readable, form data retained. При demo migration conflict/error SeasonSelector показывает ошибку и кнопку скачивания legacy JSON-backup из C07, без автоматического сброса. Type-check, frontend tests и `npm run build:pages` PASS, изменения useFetch отсутствуют.
- [x] Commit перечисленных файлов и tests: `git commit -m "Добавить выбор сезона и согласованные запросы экранов"`.

## C09: CRUD-формы и рабочая приёмка основной части

**Files:** Create `src/pages/ReferenceData/index.tsx`, `src/components/SeasonForm.tsx`, `src/components/CropForm.tsx`, `src/components/EquipmentForm.tsx`, `src/components/PlantingForm.tsx`, `src/components/HarvestForm.tsx`, `src/components/HarvestList.tsx`, `src/components/OperationCompletionForm.tsx`, `src/components/OperationEditForm.tsx`, `src/components/EntityDeleteDialog.tsx`, `src/components/ProductionForms.test.tsx`, `playwright.config.ts`, `scripts/startPostgresqlE2e.js`, `scripts/serveDemoE2e.js`, `e2e/postgresql.spec.ts`, `e2e/demo.spec.ts`, `docs/coursework/database/core-acceptance.md`; Modify `src/app/router.tsx`, navbar, pages Fields/FieldDetail/Operations/Calendar, `src/components/FieldEditModal.tsx`, NewTaskModal/RescheduleModal/OperationsTable/CalendarDayPanel/FieldOperationsTimeline, document UI and request types, `DOCUMENTATION.md`, `AGENTS.md`.

**Interfaces:** `/reference-data` gives CRUD seasons/crops/equipment; Fields page creates physical field with valid Polygon, edit/delete; FieldDetail creates/edits/deletes planting and harvests. Actions invoke API C08, update dataRevision only after success. `data-testid` for season-select, planting-form, harvest-form, complete-operation, error-message. Existing agronomist editing/guest read-only UI retained.

- [x] Form tests: field→planting→operation→completion→harvest roundtrip; second crop same field/season409 displayed; invalid dates/area422 leaves input; completion supplies actualDate; multi-equipment list visible; reject referenced deletion; field creates valid closed GeoJSON rather than null geometry; display1st historical crop when season switched.

Контрольный тест: `test('failed completion preserves entered actual date')`; mock422 then submit, assertions `expect(screen.getByTestId('error-message')).toHaveTextContent('Дата вне сезона'); expect(actualDateInput).toHaveValue('2027-01-01')`.
- [x] Запустить `ProductionForms.test.tsx`, получить FAIL до forms.
- [x] Реализовать небольшие forms, role guards, operation update/delete и completion server-returned DTO вместо optimistic status-only mutation; map geometry editing as GeoJSON input with bounds/ring validation, без нового рисования участков. Add guest-safe navigation/reference fields. First no-season state offers season creation. DOCX equipment list uses presentation C06.
- [x] Playwright config: `AGRO_E2E_MODE=postgresql` starts test backend on3310 через `startPostgresqlE2e.js` (TEST_DATABASE_URL, reset/seed только `_test`) и CRA на3311 с `REACT_APP_API_URL=http://localhost:3310`; `AGRO_E2E_MODE=demo` serves `build` на3312 через Node static server `serveDemoE2e.js` с prefix `/agro-manager/`. Core fixture saves/restarts only test backend and confirms persisted record. Запуски последовательны, sessions/storage независимы. Получить PASS backend suite, type-check, frontend tests, normal/demo builds и оба E2E. При blocked runtime не объявлять core complete.
- [x] Обновить AGENTS/DOCUMENTATION текущей реализованной архитектурой/командами и limitations; Commit Files задачи: `git commit -m "Добавить формы сезонного учёта и проверить перенос на PostgreSQL"`.

## Выход этапа

После C09 основная часть работает с PostgreSQL и проходит отдельные серверные и demo-проверки. Можно выполнять XML и OLAP-планы через определённые здесь транзакции, сервисы и DTO. Исторический план подготовки исполнен; результаты C01–C09 повторно проверены в F02. Main004 применена в F02 без изменения core/audit; main refresh не выполнялся.

Отложенный minor C03: отдельный тест отказа миграции на уже существующих недопустимых строках не добавлен; действующие guards/rollback/concurrency проверены. Это пробел специальной регрессии, не обнаруженная ошибка целостности.
