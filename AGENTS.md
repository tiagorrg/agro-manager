# Agro Manager — AGENTS.md

Короткий роутер для Codex в `/Users/semen/Documents/Универ/Diplom/agro-manager`.

## Базовые правила

- Отвечай пользователю по-русски, если он не попросил другой язык.
- Сначала определяй, какой слой затронут: `frontend`, `backend` или оба.
- Не редактируй `.agents/`, `.cursor/` и чужие project-config директории без явной просьбы.
- Для нетривиальных задач предпочитай локальные skills из `.codex/skills/`, а не раздувай логику в ответе.

## Локальные skills проекта

- `agro-subagent-handoff`
  Используй, когда задача не trivial: есть несколько слоёв, discovery, review, QA, риск регрессии или смысл разложить работу на bounded streams.

- `agro-frontend-guard`
  Используй, когда меняется frontend-архитектура, page/component/store/data-flow, маршруты, карта, auth или общие frontend-контракты.

- `agro-backend-contracts`
  Используй, когда меняется backend data/model/controller/route, API-контракты или связка `backend -> shared/api -> frontend`.

- `agro-app-audit`
  Используй, когда пользователь просит аудит, QA, поиск багов, UX-проблем, архитектурных рисков или ручное тестирование приложения.

- `agro-feature-ideation`
  Используй, когда пользователь просит придумать, сравнить, выбрать или обосновать новую фичу для дипломного agro-manager.

## Контекст проекта

- Frontend: React 19, TypeScript 5, React Router 7, Zustand 5, Tailwind CSS 3, Leaflet
- Backend: Node.js + Express 5, CommonJS
- Данные: PostgreSQL для полей, культур, сезонов, посевов, техники, операций и сборов урожая; dashboard/reports/recommendations и данные DOCX также читаются из PostgreSQL (C06). Пять legacy-массивов — только источник явного seed.
- PostgreSQL 17: инфраструктура `backend/src/db`, миграции `backend/db/migrations`; C02 создаёт десять таблиц `core` и явный legacy seed, C03 добавляет SQL-правила и аудит; C04 подключает SQL CRUD справочников/полей/посевов; C05 — CRUD операций/сборов и назначения техники; C06 — сезонные dashboard/reports/recommendations и async DOCX. C07 переводит demo-хранилище и общие DTO; C08 подключает общий сезон и обновление экранов. C09 реализует CRUD-формы справочников/полей/посевов/операций/сборов и фактическую дату завершения. X01 добавляет чистый XML v1 parser/serializer/validator; X02 подключает HTTP snapshot-экспорт и атомарный импорт PostgreSQL. X03 добавляет клиент XML на `/data-exchange`.
- Backend запускается на Node.js 22; `createApp({ db })` не открывает HTTP-порт, подключение доступно обработчикам через `app.locals.db`. `src/index.js` управляет сервером и закрытием pool.
- Сборка: Create React App
- Документы: MVP-модуль `/documents` с DOCX-шаблонами, генерацией через `docxtemplater` и хранением файлов в `uploads/templates`
- Публичная демо-сборка: GitHub Pages через `REACT_APP_DEMO=true`, данные и DOCX-шаблоны работают на frontend без Express API

## Что важно помнить

- `src/shared/lib/useFetch.ts` не перезапускается от изменения `fetcher`; не менять его поведение без прямой задачи.
- `backend/.env.local` хранит `DATABASE_URL` и отдельный `TEST_DATABASE_URL` и не коммитится. Пример — `backend/.env.example`; локальные БД — `compose.db.yml`.
- `npm --prefix backend test -- test/NAME.test.js` запускает выбранный backend-тест; без аргументов — весь backend последовательно. Тесты используют настоящую PostgreSQL, helper очищает только принадлежащие приложению `analytics`, `core`, `public` БД с суффиксом `_test` после проверки `current_database()`.
- `db:seed` требует пустые предметные таблицы (фиксированный `core.operation_types` не учитывается), сохраняет backend IDs/тонны и отказывает при повторе без удаления данных. Manifest — `backend/db/seeds/legacy-manifest.json`; demo-набор независим.
- `createDatabase` возвращает SQL `date` как `YYYY-MM-DD` через per-pool parser; `numeric` остаётся точной строкой `pg`.
- SQL runner `db:migrate` использует advisory lock, SHA-256 и `public.schema_migrations`; каждая новая миграция выполняется в своей транзакции. Выполненные SQL-файлы не изменять.
- C03: `core.register_harvest(text,text,date,numeric,numeric,text)` не делает COMMIT; guards защищают площади/даты/историю даже при прямом SQL. Дочерние записи создают MVCC-версии родителей в порядке сезон → поле → посев без изменения значений; новые технические столбцы не добавлены. Предметные записи сервисов — SERIALIZABLE; при прямых конкурирующих командах допустим безопасный отказ 40001/40P01.
- Аудит операций содержит SQL-события и полные снимки контекста/техники, включая assignment-only изменения. После C03 новый seed создаёт 100 событий, существующая история задним числом не создаётся. Не отключать triggers для seed/XML и не считать audit идентификацией пользователя.
- Транзакции используют один checked-out client. `db.withTransaction(fn, { isolation, retries })` повторяет весь callback только при `40001`/`40P01`, максимум три попытки; callback не должен иметь внешних side effects.
- C04: HTTP-контроллеры тонкие, предметные сервисы — `backend/src/services/core`, параметризованные репозитории — `backend/src/repositories`, DTO — `backend/src/presenters`. Новые HTTP ID — строковые UUID; legacy ID сохраняются.
- `/fields`, `/crops`, `/seasons`, `/plantings`, `/equipment`: GET list/detail, POST 201, partial PUT, DELETE 200 `{deleted:true}`. `/fields/catalog` — физический справочник без сезонной проекции; `/operation-types` — четыре фиксированных `{code,name}`.
- GET `/fields`, `/fields/:id`, `/plantings` принимает `seasonId`; по умолчанию максимум dateEnd, при равенстве id ASC. Нет сезонов — пустые сезонные списки; явный отсутствующий ID — 404. Поле без посева имеет `planting:null/currentCrop:null`; операции/сборы карточки выбираются из SQL только для этого посева в одном read-only snapshot.
- C05: `/operations` и `/harvests` используют SQL GET list/detail, POST, partial PUT и DELETE; существующие PATCH переноса/статуса операций сохранены. Списки принимают `seasonId` с тем же правилом выбора сезона. Legacy POST операции через fieldId/cropId допускается только при совпадении с посевом сезона по умолчанию; новый POST использует plantingId.
- Совместимые date/time операции выбирают целиком actual-набор для начатой/выполненной работы с actualDate, иначе planned-набор. Завершение — только calendarStatus «Выполнено». equipmentIds/equipmentList отсортированы по ID; scalar equipmentId/equipment заполнены только при одном назначении. Тот же presenter используется карточкой поля.
- Замена назначений и операция выполняются одним SERIALIZABLE client с общим rollback/retry и SQL-аудитом. Создание сбора вызывает C03 procedure и перечитывает результат тем же client. PUT сбора не меняет plantingId: другой ID даёт 422. Пропуски partial PUT сохраняют значения, явный null очищает nullable-поля.
- X01: `backend/src/services/xml/xmlFormat.js` предоставляет `parseExchangeXml`/`serializeExchangeXml`, `xmlValidation.js` — `validateExchangeDataset`, `v1.schema.json` — whitelist ExchangeDataset. Корень `agro-data` version=1, ha/t/c/ha; все девять коллекций обязательны (пустые разрешены). Идентификаторы `id/*Id` — XML-атрибуты, у operationType идентификатор `code` из четырёх core-кодов; имя передаётся как хранимое значение. Operations без enriched DTO/equipmentIds, назначения — отдельные operationEquipment; harvest.massTonnes соответствует grossHarvest. Decimal — точная строка с четырьмя знаками; локальная арифметика BigInt.
- X01: XML ≤15 MiB UTF-8, глубина ≤32, всего ≤100000 записей; DTD/неизвестные entities запрещены. Синтаксис/DTD — 400 INVALID_XML, лимиты — 400 XML_LIMIT_EXCEEDED, schema/значения/дубли — 422 INVALID_XML_DATASET с ImportIssue `{collection,index,id?,code,message}` (index=-1 для набора/коллекции). Проверка X01 чистая: отсутствующие в файле FK не означают ошибку. X02 проверяет объединённые file+DB ссылки, площади/даты и конфликты внутри SERIALIZABLE транзакции.
- X02: GET `/data-exchange/export` отдаёт `application/xml; charset=utf-8`, attachment `agro-manager-v1.xml`; все девять коллекций читаются в одном REPEATABLE READ READ ONLY snapshot и сортируются по ID/code/паре. Аудит/analytics в файл не входят.
- X02: POST `/data-exchange/import` принимает raw `application/xml`, fatal UTF-8, тело ≤15 MiB. Guard стоит до глобального `express.json`: отсутствующий/неподдерживаемый Content-Type →415, тело >15 MiB →413, битый UTF-8/XML →400. Успех 200 `{added,skipped}` с числом по каждой коллекции; ошибки C01 с details ImportIssue[].
- X02: импорт только добавляет. Same ID/code+physical values →skip, другой набор значений или natural key →409; missing FK/площади/даты →422. Порядок JSON keys несущественен, stored decimal/date/time/null/text сохраняются точно. Каждый retry заново читает и проверяет данные; HTTP-ответ только после COMMIT.
- X02: операции создаются без назначений, затем новые пары добавляются через `operationsService.createAssignmentInTransaction`; существующие пары не удаляются. Fixed catalog использует `createTypeInTransaction/getTypeStoredInTransaction` с четырьмя кодами и хранимым name. Все writes идут через общие core hooks, harvest — через procedure, audit — только SQL triggers. При отказе откатываются и записи, и audit.
- X03: XML импорт доступен в UI агроному, экспорт — всем вошедшим ролям. Это UI-ограничение существующего учебного auth, не серверная авторизация. `shared/api/dataExchange.ts` отправляет исходный File raw application/xml через requestJson (единственная success invalidation); requestBlob скачивает agro-manager-v1.xml. После COMMIT UI перезагружает сезоны с проверкой выбранного ID. Ошибка reload показывается отдельно от результата импорта; повторяет только загрузку. При ошибке импорта файл остаётся в форме, details показывают коллекцию, запись, ID и причину. В demo страница и API явно блокируют XML без сети; JSON recovery остаётся отдельным сценарием.
- HTTP NUMERIC представляется конечным number, даты — ISO без TZ. XML-методы сервисов `createInTransaction(client,inputWithId)`/`getStoredInTransaction(client,id)` не создают транзакций: camelCase физические записи, NUMERIC как точные строки с четырьмя знаками, DATE как ISO, без enriched/seasonal projection. Внутренний create принимает decimal-строки; HTTP требует number. SQL-правила и triggers сохраняются.
- Новые ошибки: `{ok:false,error:{code,message,details?}}`; DTO/JSON и numeric overflow 22003 — 400, missing 404, UNIQUE/FK 409, предметные SQL rules 422, БД недоступна 503, неизвестная ошибка 500 без внутренних деталей. Исчерпанные 40001/40P01 — 409 `CONCURRENT_CHANGE`. Успешные legacy JSON не оборачиваются; документы сохраняют существующий envelope.
- C06: `loadSeasonContext(client,seasonId)` использует переданный client; транзакцию `REPEATABLE READ READ ONLY` открывает consumer-service. Dashboard history и выбранный сезон читаются в том же snapshot. Культура берётся из посева, завершение — только calendarStatus «Выполнено».
- Dashboard: totalArea физических полей; activeFields — с посевом; cropsDistribution — посевная площадь плюс «Не засеяно»; areaTrend=null; seasonHarvest + hasSeasonHarvestData отличают отсутствие сборов от записанного нуля. Legacy harvestForecast — последний известный сбор истории до выбранного сезона, без прогнозной модели. Общие frontend DTO обновлены C07; C08 отображает «Последний известный сбор» и «Нет данных по урожаю» и обновляет экраны по общему сезону.
- DOCX: async `resolveDocumentData({db,...})` → awaited `generateDocument(payload,{db})` → controller с app.locals.db. Registry фильтруется по сезону/датам/полю и завершению; одна строка на операцию, техника всех назначений через `; ` в порядке ID. Single operationId доступен по ID; явный seasonId дополнительно ограничивает его. Tokens, headers и template storage сохраняются.
- C07: `src/shared/demo/storage.ts` хранит весь редактируемый набор (поля, культуры, сезоны, посевы, техника, операции, сборы) одним JSON `agro_demo_v2:database`, version=2. Перед переносом v1 сохраняется `agro_demo_v2:legacy_backup`; старые ключи не удаляются/не меняются. Ошибки чтения, конфликты и quota возвращаются явно, автоматического сброса нет. `exportLegacyBackup()` даёт Blob; C08 SeasonSelector отображает storage error, различает отсутствие backup и позволяет скачать исходник/повторить загрузку без сброса.
- `seed.ts` содержит самостоятельные browser fixtures и явное восстановление legacy-сезонов 2024–2026: currentCrop и операции принадлежат известному сезону 2026 (2025-09-01..2026-12-31), даты вне него блокируют перенос; backend manifest не импортируется, demo h3 остаётся сбором подсолнечника field2=261.8 т. Неоднозначная культура/история останавливает перенос, исходные строки доступны.
- `seasonalData.ts` проверяет формы DTO, связи, уникальность, площади, даты, неизменность исторических связей; `api.ts` маршрутизирует CRUD/сезонные потребители. Каждая мутация валидирует целый кандидат перед единственной записью. Проверка исходной строки ловит наблюдаемые stale/reentrant-конфликты; localStorage не обеспечивает сериализацию одновременных вкладок (возможна потеря последней конкурентной правки).
- Новые v2 demo-записи получают UUID v4 через Web Crypto; существующие/legacy ID не меняются. Удалённый ID не переиспользуется при создании новой записи.
- `CalendarOperation` — alias общего обязательного `Operation`; совместимый legacy input сохранён. `currentCrop`, `planting`, `coordinates`, `cadastralNumber` nullable; потребители карты пропускают отсутствующую геометрию. Equipment ID — string. Масса — т, площадь — га, yield = масса × 10 / площадь. `useFetch` не изменён.
- Demo DOCX: `seasonId` поддержан, async resolver читает согласованную сезонную выборку; single by ID доступен без сезона, explicit mismatch →404. Техника через `; ` в порядке ID, одна строка на операцию. Ключи `agro_demo_v1:document_templates` / `agro_demo_v1:hidden_default_document_templates` неизменны. C07 не подтверждает браузерную приёмку C09.
- C08: `useSeasonStore` хранит seasons/selectedSeasonId/loading/error/dataRevision. Выбор сохраняется отдельно в `agro:selectedSeasonId`, проверяется по свежему каталогу; default — dateEnd DESC/id ASC. После удаления сезона каталог перечитывается, удалённый ID перестаёт быть активным.
- `useSeasonData(fetcher, seasonId, dataRevision, requestKey?)` и `useSelectedSeasonData` очищают данные при смене явных зависимостей уже на первом render и игнорируют поздний ответ/ошибку. requestKey нужен для local filters/field ID; изменение identity fetcher само по себе запрос не запускает. null season не вызывает default API. `fieldsCache` удалён; `useFetch` неизменён.
- `apiClient` сохраняет get/post/put/patch/delete; общие `requestJson`/`requestBlob` и `ApiError(status,code,message,details)` используются документами. Только успешные JSON mutations увеличивают dataRevision, формы сохраняются при ошибках. Blob download освобождает object URL.
- Карта синхронно очищает selectedDetail на смене сезона/revision и перечитывает выбранное поле с прежним request counter. Не засеяно — нейтральный цвет; NewTaskModal разрешает только plantingId выбранного сезона. Погода получает физический `/fields/catalog` и остаётся текущей.
- Завершение определяется только calendarStatus; дата/время показываются согласованным DTO-набором. Перенос редактирует plannedDate/plannedTime, фактические значения не выдумываются. C09 OperationCompletionForm требует введённую actualDate; общие OperationActions используются журналом, карточкой поля и календарём. Новая дата не копируется из плана.

- C09: `/reference-data` — CRUD сезонов, культур и техники; `/fields` создаёт физическое поле; карточка поля редактирует/удаляет поле, посев и сборы. Операции создаются по явно выбранному plantingId, поддерживают PUT/DELETE/перенос/завершение и несколько единиц техники. Каталоги доступны всем вошедшим; существующая роль agronomist изменяет данные, guest/manager читают. Это UI-ограничение, не серверная авторизация.
- `ProductionForm` держит локальные значения при 409/422 и закрывается только после успеха. Общий `apiClient` повышает dataRevision только после успешного ответа; статус-only optimistic mutation не используется. Техника отображается полным equipmentList, DOCX сохраняет одну строку на операцию.
- Граница поля в UI — широта/долгота по строкам, пустая строка разделяет контуры; форма проверяет числа/диапазоны/минимум три разные вершины и собирает замкнутый GeoJSON Polygon. CREATE требует границу, обычный EDIT сохраняет нетронутые nullable coordinates/внутренние кольца. `UpdateFieldInput` допускает coordinates и nullable cadastralNumber.
- FieldDetail: локальное состояние диалогов принадлежит keyed паре fieldId+seasonId. При смене поля/сезона старый view размонтируется; поздний результат удаления не должен навигировать из нового view. Регрессии — `src/pages/FieldDetail/seasonDialogs.test.tsx`.
- Test supervisor: SIGTERM/SIGINT синхронно запрещают новые spawn, прерывают readiness и ждут текущую подготовку/перезапуск до удаления IPC identity. Startup failure также закрывает own child/controller; lifecycle Node-регрессии — `node --test scripts/startPostgresqlE2e.test.js`, без БД.
- C09 browser: `npm run test:e2e:postgresql` запускает owned test backend3310 и CRA3311 (PUBLIC_URL=/, API3310), `npm run build:pages` + `npm run test:e2e:demo` — static build3312 под `/agro-manager/`. Режимы запускать последовательно; backend suite не запускать параллельно PG E2E, поскольку оба чистят один `_test`.
- E2E supervisor читает и проверяет только TEST_DATABASE_URL через существующий testDatabase helper, seed выполняет caller-owned transaction. Main DATABASE_URL не применяется для тестовых запросов/reset/seed. Worker проверяет actual `_test` и запускает тот же createApp. Private IPC перезапускает только его owned child с closeAllConnections; production HTTP не содержит test-control endpoints. Историческая проверка C09 worker не подтверждала production index SIGTERM lifecycle; теперь он отдельно проверен и исправлен на F02 (см. ниже «Итоговая проверка F02» и `docs/coursework/database/evidence/f02-checks.txt`).
- Playwright по умолчанию использует свой установленный Chromium. `AGRO_E2E_CHROMIUM_PATH` — необязательный локальный override бинарника, абсолютные пути в config не хранить. Каждый тест/режим получает новый browser context, без пользовательского профиля/cookies. Подробные результаты и runtime-ограничения — `docs/coursework/database/core-acceptance.md`.
- GitHub Pages workflow ставит зависимости через `npm ci --legacy-peer-deps`, потому что CRA `react-scripts@5` имеет peer-конфликт с TypeScript 5.
- В `src/store/mapStore.ts` `selectedDetail === null` может означать и "ничего не выбрано", и "идёт загрузка"; сначала проверяй `selectedFieldId`.
- `widgets/` и `shared/ui-kit/` не трогай без явной причины.
- Контракт документов проходит по цепочке `backend/src/services/documents -> backend/src/controllers/documentsController.js -> src/shared/api/documents.ts -> src/pages/Documents`.
- Backend документов принимает DOCX-шаблоны как `templateContentBase64` в JSON; лимит `express.json` на сервере уже повышен под этот сценарий.
- В demo-режиме `/documents` использует клиентский `docxtemplater`, стартовые шаблоны из `public/demo-document-templates/` и пользовательские шаблоны из `localStorage`; backend-режим оставлен без изменений.
- Если меняешь архитектурные правила, маршруты, API-контракты или ограничения проекта, обнови `AGENTS.md` и при необходимости `DOCUMENTATION.md`.

## Аналитическое хранилище A01

- Миграция `004_analytics.sql` создаёт шесть таблиц `analytics`: четыре измерения, `fact_harvests` и `refresh_runs`; миграции 001–003 неизменяемы.
- `refreshAnalytics(db)` из `backend/src/services/analytics/refreshService.js` возвращает `{ id, completedAt, factsCount, grossHarvest }` после COMMIT. Все SQL используют один transaction client, REPEATABLE READ и `pg_try_advisory_xact_lock`; занятый refresh →409 `ANALYTICS_REFRESH_RUNNING`.
- Снимок заменяется через DELETE фактов, затем измерений и INSERT; TRUNCATE запрещён ради MVCC readers. `refresh_runs` пополняется в той же транзакции с `clock_timestamp()` после загрузки; ошибка откатывает данные и метаданные.
- Один факт — один сбор: `harvest_id`, `planting_id`, `field_id`, `crop_id`, `season_id`, `harvest_date`, `gross_t`, `harvested_area`. Явный сезон независим от года календарной даты. План и площадь посева не дублируются в фактах; внешних ключей из analytics в core нет.
- A02: GET `/analytics/status` → последний RefreshResult/null; POST `/analytics/refresh` → RefreshResult; GET `/analytics/cube` → `{snapshot,rows}`; GET `/analytics/facts` → `{snapshot,facts}`. Параметры cube: `groupBy=field,crop,season,date,month` (подмножество без повторов; отсутствие — farm total), `fieldId/cropId/seasonId/dateFrom/dateTo`; facts принимает только фильтры. Все чтения metadata/dimensions/facts выполняются одной REPEATABLE READ READ ONLY транзакцией без core joins. Месяц — YYYY-MM, сезон — явный ID.
- CubeRow содержит только выбранные `fieldId/fieldName`, `cropId/cropName`, `seasonId/seasonName`, `date`, `month` плюс `grossHarvest/harvestedArea/yield`; yield = SUM(mass)*10/SUM(area). Пустая выборка — rows=[], нулевой записанный урожай при положительной площади — yield=0. snapshot=null до первого refresh, после пустого успешного refresh metadata ненулевые с totals=0.
- Строгие параметры analytics: неизвестные/повторные/пустые grouping/filters, неверные ISO-даты и обратный интервал →400 INVALID_REQUEST. ID отсутствует в каталоге непустого snapshot →404 NOT_FOUND; существующий ID без фактов →пустой результат. Refresh занят →409 ANALYTICS_REFRESH_RUNNING, недоступная БД →503 DATABASE_UNAVAILABLE. Контракт DTO и кодирование параметров подробно описаны в DOCUMENTATION.md. Основная миграция, UI и сквозная OLAP-приёмка проверяются отдельными этапами.

## После изменений

В финале всегда давай команды:

```bash
git add <измененные файлы>
git commit -m "Короткое описание изменений по-русски"
```

## OLAP-аналитика

- Навигация в `Navbar` сгруппирована в 5 разделов (`Поля`, `Работы`, `Отчёты`, `Документы`, `Данные`; логотип AgroScope ведёт на `/dashboard`). На десктопе (`lg+`) переключение подразделов (`Список`/`Карта`, `Календарь`/`Журнал`, `Оперативный отчёт`/`Анализ урожайности OLAP`, `Справочники`/`XML-обмен`) открывается плавным выпадающим меню по клику на вкладку со скользящим hover-индикатором; на мобильных (`< lg`) сохраняются контекстная подпанель под шапкой и drawer.
- Анализ урожайности интегрирован во вкладку `/reports?tab=yield` («Отчёты → Анализ урожайности»); `/analytics` перенаправляет на `/reports?tab=yield`. Витрина читает последний успешный PostgreSQL snapshot через `/analytics/cube` и `/analytics/facts`; обновление только явной кнопкой агронома (UI-роль не является серверной авторизацией).
- Метаданные принадлежат тому же ответу, что строки; отдельный `/analytics/status` не заменяет snapshot куба/детализации. Разные версии отдельных запросов обозначаются явно.
- Фильтры полей/культур/исторических сезонов берутся из unfiltered facts snapshot, без live-подмены названий. Общий текущий сезон может ещё отсутствовать в snapshot (404).
- Все сезоны — локальный режим страницы; смена общего сезона читает куб, не запускает refresh. Принятые данные привязаны к контексту фильтров/осей, поздние ответы отбрасываются.
- Итоги pivot = сумма массы × 10 / сумма убранной площади; отсутствие записей не равно записанному нулю. Demo показывает server-only пояснение без аналитических запросов.

## Учебный SQL и перенос БД F01

- `backend/db/coursework/queries.sql` содержит24 SELECT с метаданными операций; группировка и сортировка входят в обязательные ≥3 IDs; эталон `expected-results.json` задан независимо от исполнения. `coursework:check` выполняет только REPEATABLE READ READ ONLY, не seed/reset; источник `COURSEWORK_DATABASE_URL` либо `DATABASE_URL`.
- `db:backup` делает полный custom dump, включая core/audit/analytics/schema_migrations. По умолчанию Docker tools; native17 разрешается только явным `--mode native`/`DB_TRANSFER_MODE=native` и абсолютным `PG_BIN`. Существующий архив не перезаписывать.
- `db:restore` создаёт новую отдельно названную `agro_restore_*` БД из template0, затем сверяет фактическое имя, владельца и пустоту. Active/source и любая существующая цель (даже пустая) запрещены. `pg_restore --single-transaction`, без clean/overwrite/disable-triggers. Ошибка оставляет собственную новую цель для осмотра; приложение автоматически не переключается.
- Source URL в `BACKUP_DATABASE_URL` либо `DATABASE_URL`, credentials только в окружении; никаких shell-строк с входными данными. F01 integration reset разрешён только для guarded `agro_manager_test`, cleanup — только созданные текущим тестом цели без FORCE. Основную БД не reset/reseed/restore.
- Учебные материалы и ограничения: `docs/coursework/database/README.md`. Native PASS не подтверждает Docker execution. В F02 применена004 к основной БД с неизменными core/audit; основной snapshot=null (refresh не запускался). Итоговые результаты: `docs/coursework/database/acceptance-results.md`.


## Итоговая проверка F02

- Production HTTP shutdown: SIGINT/SIGTERM → stop accepting →2с grace → closeAllConnections → pool.end в close callback. Реальный owned-child regression находится в `backend/test/serverLifecycle.test.js`; незавершённые заголовки не должны держать процесс бесконечно.
- Полный native backend suite требует `DB_TRANSFER_MODE=native PG_BIN=/absolute/path/to/postgresql17/bin`; он включает реальный backup/restore. Supervisor отдельно: `node --test scripts/startPostgresqlE2e.test.js`.
- `HarvestList` показывает количества в ru-RU до4знаков; API остаётся числовым. Тест сохранения583.2т/120.5га после restart проверяет API и UI независимо.
- Основную БД не reseed/reset/refresh для проверки учебных oracle. Main004 применена; точные counts/SHA-256 до/после — в `docs/coursework/database/evidence/f02-main-*.json`.
- Независимое общее/повторное ревью завершено Approved; это не утверждение преподавателем, формальный Word, security audit или внешнее развёртывание.

- Итоговые уточнения: XML сохраняет весь принятый CRUD Polygon JSON, включая bbox и foreign members, без изменения проверки колец/диапазонов и общих лимитов. Редактор, журнал и карточка календаря показывают оба набора plan/actual для любого статуса; очистка actual в редакторе отправляет null, actualDate обязателен только для выполненной работы. Календарная проекция не меняется.
- Compose db/db-test закреплены на одном проверенном image-index digest PostgreSQL17.11. D01 19.10.2026 на runtime48b9531: actual Docker17.11/linux-arm64, backend173/173 (docker exec dump/restore/atomic rollback), PG browser7/7, SQL24 PASS. db volume/db-test tmpfs подтверждены. Собственные ресурсы удалены; native main before/after = F02 hashes/counts. Env только process-local; `.env.local` не менять для приёмки. Evidence: `docs/coursework/database/evidence/d01-docker-checks.txt`. Внешние провайдеры/matching Chromium/minor ограничения сохранены.
