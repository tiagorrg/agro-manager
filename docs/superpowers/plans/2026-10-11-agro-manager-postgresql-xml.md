# XML-обмен agro-manager Implementation Plan

**Статус на 19.10.2026:** план утверждён пользователем 18.10.2026; X01–X03 реализованы и прошли поэтапное ревью. Итоговые измерения и ограничения — [F02 acceptance-results](../../coursework/database/acceptance-results.md). На19.10 общее независимое ревью и ревью исправлений I01–I03/M01–M02 завершены Approved без новых Critical/Important.

Чекбоксы отмечают фактически выполненные шаги; исходные команды/намерения сохранены. Историческое отклонение18.10: согласованный native PostgreSQL17.11 вместо недоступного Docker. Исторический Docker BLOCKED18.10 заменён D01 PASS19.10 на runtime48b9531: backend173/PGbrowser7/SQL24, реальные Docker dump/restore/rollback. Собственные ресурсы удалены, native main сохранена; [evidence](../../coursework/database/evidence/d01-docker-checks.txt).

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Добавить экспорт предметных данных и атомарный идемпотентный XML-импорт через интерфейс agro-manager.

**Architecture:** Отдельный XML parser/validator создаёт обменный набор; экспорт читает один снимок `core`, импорт вызывает общие core-services в одной транзакции. Клиент загружает файл и показывает результат; DOCX остаётся самостоятельным сценарием.

**Tech Stack:** Node.js 22/CommonJS, `saxes@5.0.1`, `ajv@8`, PostgreSQL 17/pg, Express 5, React/TypeScript, node:test и Playwright.

**Spec:** [Утверждённая спецификация](../specs/2026-10-06-agro-manager-database-design.md); prerequisite [C01–C09 основной части](2026-10-11-agro-manager-postgresql-core.md).

## Global Constraints

- «Все изменения одного файла выполняются в одной транзакции: либо принимается весь файл, либо не принимается ничего.»
- «Режим импорта первой версии — добавление новых записей.»
- «Уже существующая запись с тем же идентификатором и теми же значениями считается пропущенной.»
- «Аудит и аналитические таблицы в обмен не включаются.»
- «Внешние сущности XML и загрузка внешних ресурсов отключены.»
- Все Global Constraints общего плана обязательны; новые модули не меняют единицы, ID, сезонные правила и формы core DTO.

## Review Focus

- DTD, неизвестная версия/единицы, битый UTF-8/XML: отказ до записи — X01.
- Неполный файл с одной ошибочной ссылкой: ни одной новой записи — X02.
- Повторный импорт и разные записи с одинаковым ID: skip идентичной, конфликт отличающейся — X02.
- Одновременный импорт и CRUD: единые ограничения, rollback и ограниченный retry — X02.
- Сохранение состояния формы при ошибке и поля с `&`, кавычками, кириллицей: понятный результат, roundtrip — X01/X03.

## 1. Формат и интерфейсы

Create `backend/src/services/xml/xmlFormat.js`, `backend/src/services/xml/xmlValidation.js`, `backend/src/services/xml/xmlImportService.js`, `backend/src/services/xml/xmlExportService.js`, `backend/src/services/xml/v1.schema.json`. New routes/controller ниже; frontend page/API ниже. Одна ответственность на файл: parser/serializer, validation, import, export.

Корень `<agro-data version="1" areaUnit="ha" massUnit="t" yieldUnit="c/ha">`. Обязательные коллекции: `fields`, `crops`, `seasons`, `plantings`, `operationTypes`, `equipment`, `operations`, `operationEquipment`, `harvests`; пустая коллекция допустима. Каждый entity — именованный singular элемент (`field`, `crop`, `season`, `planting`, `operationType`, `equipmentItem`, `operation`, `assignment`, `harvest`), идентификаторы — атрибуты, остальные атрибуты — дочерние именованные элементы; nullable значение — `<value null="true"/>`.

Для `operationEquipment` используется пара `operationId/equipmentId`, собственного ID нет. Обмен содержит хранимые значения, без enriched field/crop, вычисляемых currentCrop/yield, scalar equipment projections или API `status=План/Факт`. Поле `coordinates` содержит экранированный JSON GeoJSON; schema валидирует разобранный объект. `massTonnes` и `harvestedArea` урожая, `area` полей/посевов, `plannedYield` — канонические decimal-строки с четырьмя знаками, DATE `YYYY-MM-DD`, TIME `HH:mm:ss`. `calendarStatus` и planned/actual даты операции передаются в явном виде. Неизвестные элементы/атрибуты и missing collections — ошибка.

Обменный набор `ExchangeDataset` определён `v1.schema.json`: каждый массив содержит поля соответствующего stored-record core (camelCase). Explicit alias `massTonnes` соответствует API `grossHarvest`; DB numeric при экспорте не преобразуется в floating-point. Типы работ — четыре code/name записи; новых кодов импорт не добавляет.

`parseExchangeXml(xml: string) -> ExchangeDataset`; `serializeExchangeXml(dataset) -> string`; `validateExchangeDataset(dataset) -> ImportIssue[]`; issue `{collection,index,id?,code,message}`. Duplicate IDs в коллекции, ссылки между file+DB, площади и даты валидируются явно; Ajv отвечает за shape/types. Лимит15 MiB UTF-8, глубина≤32, суммарно≤100000 записей; unknown entities/DOCTYPE отклоняются. Saxes parser не получает обработчиков загрузки URL/DTD.

`exportDataset(db) -> Promise<string>`: `withTransaction(REPEATABLE READ READ ONLY)`, все коллекции из одного снимка, сортировка по ID (assignment по паре). `importDataset(db,dataset) -> Promise<{ added: Record<string,number>,skipped: Record<string,number> }>`: одна SERIALIZABLE транзакция C01; validate dependency+conflict повторяется внутри неё; общий путь записи C04/C05.

## X01: Parser, формат и проверка XML

**Files:** Create format/validation/schema из §1, `backend/test/xmlFormat.test.js`, `backend/test/fixtures/xml/valid-v1.xml`; Modify `backend/package.json`, `backend/package-lock.json`.

**Interfaces:** Produces `ExchangeDataset`, parse/serialize/validate и ImportIssue. X02 не реализует альтернативный parser или schema.

- [x] Написать `xmlFormat.test.js`: `parse(serialize(dataset))` deepEqual dataset с `name='Пшеница & "озимая"'`, null quality, multiple equipment, межгодовым season. Malformed closing tag, DOCTYPE, неизвестная версия/единицы, duplicate ID и неполный TIME →ошибка, без запросов к БД/сети.

Контрольный тест: `test('XML roundtrip preserves Cyrillic and reserved characters')`; assertion `assert.deepEqual(parseExchangeXml(serializeExchangeXml(dataset)),dataset)` для fixture с указанными значениями.
- [x] Запустить `npm --prefix backend test -- test/xmlFormat.test.js`, получить FAIL до parser.
- [x] Добавить прямые backend-зависимости, parser по XML-event stack и явной whitelist schema; serializer с корректным escaping. Лимиты проверяются до и во время parsing; DOCTYPE event отклоняется; ошибки формата400, semantic XML dataset422. Все цифры и даты нормализуются одним validator.
- [x] Получить PASS на roundtrip и отказах; отсутствие DTD fetch подтвердить тестовым локальным HTTP listener, который не получает ни одного запроса.
- [x] Commit Files задачи: `git commit -m "Определить XML-формат и проверку обмена данными"`.

## X02: Snapshot-экспорт и транзакционный импорт

**Files:** Create import/export services из §1, `backend/src/repositories/exchangeRepository.js`, `backend/src/controllers/dataExchangeController.js`, `backend/src/routes/dataExchange.js`, `backend/test/xmlDatabase.test.js`; Modify `backend/src/app.js`.

**Interfaces:** Produces GET `/data-exchange/export` →`application/xml; charset=utf-8`, attachment `agro-manager-v1.xml`; POST `/data-exchange/import` принимает `application/xml`, возвращает JSON counts. Route uses `express.raw` с15MiB и `TextDecoder('utf-8',{fatal:true})`, а не silent replacement invalid bytes. Error body общий C01; details `ImportIssue[]`. Missing/неподдерживаемый Content-Type →415; body>15MiB →413.

- [x] Test `xmlDatabase.test.js`: export from source/import into empty test DB yields equal stored-record counts/references and weighted totals; второй import yields added=0. Отличающиеся значения same ID409, duplicate business-key409, missing FK422; файл с первой valid записью и последней bad не оставляет первую запись или её audit. Обязательные ошибки перечислены с collection/index/id.

Контрольный тест: `test('failed import leaves database unchanged')`; assertion `assert.deepEqual(await exportDataset(db),beforeXml)` после отклонённого import; `assert.equal(auditCountAfter,auditCountBefore)`.
- [x] Запустить тест и получить FAIL до services/routes.
- [x] Реализовать normalized stored-record equality (порядок JSON keys не важен, decimal/time/null каноничны); те же ID+values →skip, иные values/business-key →409. Порядок новых записей: field/crop/season/type/equipment →planting →operation/harvest →assignment. Import uses `createInTransaction/getStoredInTransaction` C04/C05, регистрация урожая через procedure; audit создаётся триггерами БД, не загружается из файла. Existing seed type rows сравниваются/skip.
- [x] Test atomicity и concurrent import/harvest area; попытка обновить existing запись через XML не проходит. Экспорт при одновременном изменении источника остаётся согласованным. Все проверки PASS; при ошибке writes/audit roll back. Retry повторяет весь блок без повторных HTTP-ответов.
- [x] Commit Files задачи: `git commit -m "Добавить атомарный XML-импорт и экспорт базы данных"`.

## X03: Клиент обмена и приёмка

**Files:** Create `src/pages/DataExchange/index.tsx`, `src/shared/api/dataExchange.ts`, `src/components/XmlImportPanel.tsx`, `src/components/XmlImportPanel.test.tsx`; Modify `src/app/router.tsx`, `src/widgets/navbar/index.tsx`, `e2e/postgresql.spec.ts`, `e2e/demo.spec.ts`, `DOCUMENTATION.md`, `AGENTS.md`.

**Interfaces:** `exportDataXml() -> Promise<Blob>` uses requestBlob C08; `importDataXml(file: File) -> Promise<ImportCounts>` sends File as raw body с XML Content-Type (не перекодирует `.text()` до проверки UTF-8 сервером), reads structured error. `/data-exchange`, agronomist import, guest read-only/export. Successful import invalidates dataRevision and reloads seasons with validation of current selected ID.

- [x] Form test: valid upload shows per-collection added/skipped; failure shows record and reason, preserves selected file; no invalidation on failure; success refreshes current season. Export produces downloaded Blob and filename. Demo blocks server-only exchange visibly, без сетевых запросов; локальный backup demo остаётся доступным в core-интерфейсе.

Контрольный тест: `test('import failure keeps selected file and current data')`; assertions `expect(fileInput.files?.[0]).toBe(file); expect(invalidateData).not.toHaveBeenCalled(); expect(errorElement).toHaveTextContent('harvests')` после mock422.
- [x] Запустить `CI=true npm test -- --watchAll=false --runTestsByPath src/components/XmlImportPanel.test.tsx`, получить FAIL до page.
- [x] Реализовать page/panel/API через общие JSON/Blob helpers без копирования documents request layer. В demo объяснить доступность XML при подключённом сервере; не выдавать JSON-backup за выполненный XML-раздел.
- [x] Run backend XML tests, frontend test, type-check, normal/demo builds и отдельный browser E2E export→import в пустую test DB. Приёмка добавляется в results F02; проверяется сохранение DOCX-генерации.
- [x] Commit Files задачи: `git commit -m "Добавить интерфейс XML-обмена agro-manager"`.

## Выход этапа

Серверный XML-обмен работает на PostgreSQL и подтверждён roundtrip/rollback/idempotency тестами. Клиент показывает точные результаты; сохранение документов и статической demo не зависит от XML-сервиса.
