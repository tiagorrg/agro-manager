# Серверная база данных Agro Manager: отчёт о выполнении

Дата среза: 18 октября 2026 года. Текущий этап: C06 — сезонные dashboard, отчёты, рекомендации и DOCX из PostgreSQL; полная миграция приложения ещё не завершена.

## Введение и границы работы

Объект автоматизации — учёт сельскохозяйственного производства КФХ «Тёплый Стан»
в веб-приложении Agro Manager. Цель работы — заменить оперативные
массивы backend постоянной реляционной БД и подготовить учебные SQL/XML/OLAP-артефакты.
Публичная статическая demo-сборка должна сохранить автономность.

Перечень восьми обязательных направлений взят из введения задания
«Лаб _ББД_2025.docx» и подтверждён пользователем; web-клиент CRUD допускается.
Наличие утверждённого плана не считается выполнением этих направлений.

| № | Требование | Фактическое состояние на C06 |
|---|---|---|
| 1 | ER-модель и переход к реляционной модели | Реализованы и проверены 10 нормализованных таблиц core; отдельный графический ER-артефакт ещё не подготовлен |
| 2 | Реализация БД в серверной СУБД | PostgreSQL 17.11: реестр миграций и предметная схема core применены в основной БД |
| 3 | Заполнение базы данных | Явный backend seed применён: 10 полей, 5 сезонов, 50 посевов, 50 операций, 40 сборов; отдельные SQL-тесты работают в _test |
| 4 | Не менее трёх SQL-запросов на операцию реляционной алгебры, кроме деления; запрос может покрывать несколько операций | Учебный SQL-каталог не выполнялся |
| 5 | Хранимые процедуры и триггеры | C03: процедура регистрации сбора, SQL guards и аудит; C05: HTTP-сервисы используют процедуру и те же ограничения |
| 6 | Клиент с CRUD | C04–C06: PostgreSQL HTTP CRUD и сезонные потребители, включая DOCX, проверены; сезонный frontend/demo UI и сквозная приёмка ещё не выполнялись |
| 7 | Экспорт и импорт XML | Не выполнялось |
| 8 | Хранилище данных и OLAP | Не выполнялось |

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

Frontend DTO/demo и подписи C07/C08, браузерная сквозная проверка C09, XML/OLAP,
учебный SQL-каталог и отдельная графическая ER-модель остаются невыполненными.
C06 не является подтверждением завершённой миграции, deploy или browser acceptance.
