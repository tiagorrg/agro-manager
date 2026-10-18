# Аналитическое хранилище agro-manager Implementation Plan

**Статус на 19.10.2026:** план утверждён пользователем 18.10.2026; A01–A03 реализованы и прошли поэтапное ревью. Итоговые измерения и ограничения — [F02 acceptance-results](../../coursework/database/acceptance-results.md). На19.10 общее независимое ревью и ревью исправлений I01–I03/M01–M02 завершены Approved без новых Critical/Important.

Чекбоксы отмечают фактически выполненные шаги; исходные команды/намерения сохранены. Историческое отклонение18.10: согласованный native PostgreSQL17.11 вместо недоступного Docker. Исторический Docker BLOCKED18.10 заменён D01 PASS19.10 на runtime48b9531: backend173/PGbrowser7/SQL24, реальные Docker dump/restore/rollback. Собственные ресурсы удалены, native main сохранена; [evidence](../../coursework/database/evidence/d01-docker-checks.txt).

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Реализовать OLAP-раздел курсовой с обновляемой схемой «звезда» и многомерными отчётами по урожаю.

**Architecture:** В той же PostgreSQL схема analytics получает полный согласованный снимок core. Одна запись сбора — один факт, измерения поля/культуры/сезона/даты. Экран аналитики читает snapshot; повседневные отчёты основной БД продолжают работать независимо.

**Tech Stack:** PostgreSQL 17, pg/Node.js 22/CommonJS, Express 5, React/TypeScript, node:test, Testing Library, Playwright.

**Spec:** [Утверждённая спецификация](../specs/2026-10-06-agro-manager-database-design.md); prerequisite [C01–C09 основной части](2026-10-11-agro-manager-postgresql-core.md).

## Global Constraints

- «Гранулярность факта — одна запись сбора урожая.»
- «Обновление хранилища запускается явно пользователем.»
- «При ошибке прежнее хранилище сохраняется.»
- «Посевная площадь и план посева не дублируются как суммируемые показатели в каждом сборе.»
- «Урожайность вычисляется из суммы массы и площади в выбранном срезе.»
- Global Constraints общего плана обязательны. Analytics не заменяет core/dashboard; отдельный BI-сервер и ETL-планировщик не добавляются.

## Review Focus

- Несколько сборов одного посева: одна строка на сбор и корректные суммы, план не размножается — A01/A02.
- Конкурирующие refresh и чтение: один refresh, читатель видит целый старый или новый снимок — A01/A02.
- Исправления и удаления источника: отражаются после refresh, повтор не создаёт дублей — A01.
- Отсутствие фактов и нулевой урожай: yield=null без площади, yield=0 при recorded mass0/positive area — A02/A03.
- Озимые и фильтры исторического сезона: календарная дата измерения не подменяет season — A02.

## 1. Файлы и интерфейсы

Create `backend/db/migrations/004_analytics.sql`, `backend/src/repositories/analyticsRepository.js`, `backend/src/services/analytics/refreshService.js`, `backend/src/services/analytics/queryService.js`, `backend/src/controllers/analyticsController.js`, `backend/src/routes/analytics.js`. В frontend page/API/pivot ниже.

Модель: `dim_fields`, `dim_crops`, `dim_seasons`, `dim_dates`, `fact_harvests`, `refresh_runs`. У первых трёх dimension PK — stable source text ID; date PK — DATE. Fact содержит PK `harvest_id`, `planting_id` как контекст, FK измерений, `gross_t numeric(16,4)`, `harvested_area numeric(16,4)`. Нет копий plannedYield/planting.area как суммируемых facts.

`refresh_runs`: id, completed_at timestamptz, facts_count, gross_t; append только после успешного refresh, в той же transaction. Содержимое измерений — значения на момент последнего обновления; отдельного исторического SCD-хранилища нет.

`refreshAnalytics(db) -> Promise<RefreshResult>`: `{ id,completedAt,factsCount,grossHarvest }`. Через `withTransaction(REPEATABLE READ)` сначала `pg_try_advisory_xact_lock` фиксированного ключа refresh; если занят →409 `ANALYTICS_REFRESH_RUNNING`. DELETE facts, затем dims, INSERT полного нового snapshot и refresh_run; не TRUNCATE, чтобы readers могли читать старые MVCC rows. Вся замена одним COMMIT; при ошибке старые data/run остаются.

`queryCube(db,{groupBy,filters}) -> Promise<CubeResult>`: допустимые groupBy `field,crop,season,date,month`; filters `fieldId,cropId,seasonId,dateFrom,dateTo`. SQL identifiers выбираются только whitelist, значения parameterized. `CubeResult={ snapshot:RefreshResult|null, rows:CubeRow[] }`; CubeRow содержит ключи/названия groupBy, grossHarvest, harvestedArea, yield:number|null. Для сводной урожайности `SUM(gross_t)*10/NULLIF(SUM(harvested_area),0)`.

`queryFacts(db,filters) -> Promise<{snapshot,facts:HarvestFactDto[]}>`, fact содержит source IDs, названия измерений на snapshot и исходные массы/площади. Все queryCube/queryFacts и snapshot metadata читаются в одной read transaction; пустое хранилище →snapshot=null/empty rows, после пустого успешного refresh →snapshot задан/empty rows.

## A01: Схема и атомарное обновление

**Files:** Create migration/repository/refreshService из §1, `backend/test/analyticsRefresh.test.js`.

**Interfaces:** Produces analytics tables, refreshAnalytics и RefreshResult; A02 использует только этот snapshot.

- [x] Test `analyticsRefresh.test.js`: canonical seed→40 facts, correct FK dims; два сбора одного посева→два факта; повтор refresh сохраняет40; correction/delete source приводит к новому count/total. Artificial exception after DELETE leaves old snapshot and no new run. Concurrent refresh calls yield exactly one success and one409. Reader transaction started before refresh sees old count/total until its completion.

Контрольный тест: `test('failed refresh keeps old facts and metadata')`; assertions `assert.deepEqual(afterFailure,beforeSnapshot); assert.equal(refreshRunCountAfter,refreshRunCountBefore)` после внедрённой ошибки записи нового snapshot.
- [x] Запустить `npm --prefix backend test -- test/analyticsRefresh.test.js`, получить FAIL до migrations/service.
- [x] Реализовать migration и refresh по §1. Date dimension uses real harvest DATE; season dimension preserves explicit ID/interval/name. Индексы fact FK/date и filters, constraints finite/nonnegative consistent with core. No fire-and-forget background refresh, no publication of partial progress as completion.
- [x] Получить PASS; test source mutation while load proves coherent snapshot, and old snapshot accessible after failed refresh. Metadata completedAt фиксируется при завершении загрузки, не при старте запроса.
- [x] Commit Files задачи: `git commit -m "Создать аналитическое хранилище и обновление снимка"`.

## A02: OLAP-запросы и HTTP

**Files:** Create queryService/controller/route из §1, `backend/test/analyticsQueries.test.js`; Modify `backend/src/app.js`.

**Interfaces:** GET `/analytics/status` →last snapshot/null; POST `/analytics/refresh` →RefreshResult; GET `/analytics/cube?groupBy=season,crop&…filters`; GET `/analytics/facts?…filters`. 400 unknown grouping/filter format,404 unknown explicitly selected dimension in nonempty snapshot,409 refresh running,503 unavailable DB.

- [x] Tests: срез crop/season, group consolidation field→crop→farm; drilldown факты суммируются до своего итога; pivot groupBy season,crop и crop,season имеет одинаковые клетки. Урожай 10т/2га+20т/8га →30 ц/га; zero-mass positive-area→0; no-facts yield=null. Winter field belongs explicit season independent of date-year. Injected groupBy not executable, invalid intervals400.

Контрольный тест: `test('cube yield is weighted by harvested area')`; assertions на fixture10т/2га+20т/8га: `assert.equal(result.rows[0].grossHarvest,30); assert.equal(result.rows[0].harvestedArea,10); assert.equal(result.rows[0].yield,30)`.
- [x] Запустить `npm --prefix backend test -- test/analyticsQueries.test.js`, получить FAIL до query layer.
- [x] Реализовать whitelist dimensions and read snapshot service, filters parameterized. Единичная сводка при пустом snapshot: rows=[]; никаких synthetic zero facts. Сравнение plan/fact остаётся в core reports C06 и не присоединяется к каждой fact row. Сезонный фильтр всегда по dim_seasons ID.
- [x] Получить PASS: суммы cube и facts совпадают с core на момент refresh; после source change до следующего refresh analytics intentionally unchanged, snapshot timestamp тот же. Ответы содержат metadata из того же снимка, что rows.
- [x] Commit Files задачи: `git commit -m "Добавить многомерные запросы урожая и API аналитики"`.

## A03: Клиент OLAP и приёмка раздела

**Files:** Create `src/pages/Analytics/index.tsx`, `src/shared/api/analytics.ts`, `src/components/AnalyticsFilters.tsx`, `src/components/HarvestPivotTable.tsx`, `src/components/HarvestPivotTable.test.tsx`, `src/pages/Analytics/Analytics.test.tsx`; Modify router/navbar, `e2e/postgresql.spec.ts`, `e2e/demo.spec.ts`, `DOCUMENTATION.md`, `AGENTS.md`.

**Interfaces:** API `fetchAnalyticsStatus`, `refreshAnalytics`, `fetchCube`, `fetchAnalyticsFacts` returning DTO §1. `/analytics`: timestamp and facts_count, filters, row/column selectors, summary/pivot/drilldown, explicit refresh button only in agronomist UI. Data source is last successful snapshot, not current source requests.

- [x] Tests: changing row/column orientation preserves totals; filters clear incompatible drilldown; no facts shows empty state, recorded0 renders0; refresh pending disables duplicate click, failure preserves old data; season selection refetches cube but does not call refresh. Page always labels last updated timestamp; before first refresh shows action to initialise snapshot.

Контрольный тест: `test('changing season does not silently refresh warehouse')`; assertions `expect(fetchCube).toHaveBeenLastCalledWith(expect.objectContaining({filters:expect.objectContaining({seasonId:'season2025'})})); expect(refreshAnalytics).not.toHaveBeenCalled()` после выбора сезона.
- [x] Запустить обе frontend-сuites, получить FAIL до компонентов.
- [x] Реализовать таблицы на существующем UI без нового chart/BI dependency; shared season selector feeds filter but analytics also permits all seasons for сравнение. Режим all-seasons локален этой странице и не сбрасывает общий выбранный сезон. Demo показывает объяснение серверной аналитики без network requests и не считает текущие demo-графики OLAP.
- [x] Получить PASS: backend analytics suites, frontend suites/type-check, normal/demo builds, E2E срез→вращение→консолидация→детализация и refresh после correction/delete. Cases/results входят F02, SQL примеры — F01.
- [x] Commit Files задачи: `git commit -m "Добавить интерфейс OLAP-анализа урожая"`.

## Выход этапа

Работают схема «звезда», управляемое обновление, многомерные SQL-запросы и клиентская демонстрация четырёх OLAP-операций. Их проверка отделена от обычных графиков и demo. Дальше — учебный комплект и итоговая приёмка F01/F02 общего плана.
