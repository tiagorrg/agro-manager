# База данных Agro Manager — учебный комплект F01–F02

Предметная область: одно сельскохозяйственное предприятие; поля, культуры, явно
заданные сезоны, посевы, работы с техникой и сборы урожая. Клиент — существующее
React/Express приложение. Сотрудники, склад, финансы и новая авторизация в модель
не входят. Это технические материалы курсовой, не подтверждение её принятия
преподавателем и не готовый оформленный Word-отчёт.

## Навигация и воспроизводимость

- [ER и реляционная модель](er-model.md): диаграммы, ключи и связи.
- [Словарь данных](data-dictionary.md): типы, единицы, обязательность и ограничения.
- [Нормализация](normalization.md): зависимости и обоснование 3НФ.
- [Покрытие запросов](query-coverage.md): 24 исполняемых запроса (включая группировку и сортировку), независимые контрольные значения.
- [Накопительный отчёт](report.md): восемь требований методических указаний и границы доказательств.
- [Итоговые сценарии](acceptance-cases.md) и [результаты F02](acceptance-results.md): native DB/API/browser/demo отдельно, D01 Docker PASS19.10 и ограничения внешних сервисов.
- [Приёмка основного приложения](core-acceptance.md): локальные browser-сценарии предыдущих этапов.

Исходники: `backend/db/migrations/001_core.sql`…`004_analytics.sql`,
`backend/db/seeds/legacy-manifest.json`, `backend/src/db/legacySeed.js`.
Миграции неизменяемы; реестр `public.schema_migrations` хранит SHA-256, имя и дату.
Canonical seed: 10 полей, 2 культуры, 5 сезонов, 50 посевов, 4 типа работ,
7 единиц техники, 50 работ, 50 назначений, 40 сборов. В новой canonical test fixture вставка работ и назначений
создаёт100событий аудита. В основной БД исторический seed был загружен до audit-триггеров,
поэтому audit=0; обратное заполнение истории не выполнялось. Исторические площади/сезоны реконструированы явно в
манифесте; это учебные данные, не подтверждённые производственные измерения.

Требуются Node.js22, PostgreSQL17 и установленные backend dependencies.
Проверка **только читает** выбранную БД, не применяет миграции и не загружает seed:

```bash
npm --prefix backend run coursework:check
```

По умолчанию используется `DATABASE_URL`; для другого источника задать
`COURSEWORK_DATABASE_URL` через локальное окружение. SQL исполняется в единой
REPEATABLE READ READ ONLY транзакции. Файл `expected-results.json` не переписывается.
На отличающихся пользовательских данных несовпадение ожидаемо и не требует reset.
Для воспроизведения подготовка fixture встроена в интеграционный тест:

```bash
DB_TRANSFER_MODE=native PG_BIN=/absolute/path/to/postgresql17/bin \
  npm --prefix backend test -- test/courseworkQueries.test.js
```

Этот тест разрешает source fixture **только** `agro_manager_test`; helper перед
сбросом схем сверяет URL и `current_database()`. Основную `agro_manager` не сбрасывать.
Native mode необходимо выбрать явно. В Docker-окружении использовать
`DB_TRANSFER_MODE=docker DB_TRANSFER_SERVICE=db-test`; тестовый PostgreSQL должен
быть доступен из Node и контейнера по одному опубликованному адресу/порту.

## Процедура и триггеры

`CALL core.register_harvest(id, planting_id, date, mass_t, area_ha, quality)`
вставляет один сбор. Например для посева field1/season2026:

```sql
CALL core.register_harvest('lesson-h1', 'planting-field1-2026',
                          DATE '2026-08-01', 2, 1, NULL);
```

Это иллюстрация сигнатуры: фактический ID посева берётся из
`SELECT id FROM core.plantings WHERE field_id='field1' AND season_id='season2026'`,
а запись допускается только в собственной учебной fixture с доступной площадью.
Интеграционный тест вызывает процедуру с реально прочитанным ID после restore.

Миграция002 устанавливает guards поля, сезона, посева, работы и сбора:
площадь посева ≤ площади поля; сумма убранных площадей ≤ площади посева;
даты работ/сборов внутри явно выбранного сезона. Родительские version writes
сериализуют конкурирующие проверки; приложение повторяет всю транзакцию при
40001/40P01. Миграция003 хранит INSERT/UPDATE/DELETE операции и изменения назначений
в `operation_audit`. BEFORE DELETE фиксирует состояние до каскада назначений.
Аудит сохраняет снимки JSONB даже после удаления исходной работы, но не доказывает
личность пользователя. Тесты: `coreRules.test.js`, `operationAudit.test.js`, F01
проверяет действующие guards, процедуру и новый audit event после восстановления.

## XML-обмен

UI `/data-exchange`: экспорт, выбор XML-файла и результат импорта.
HTTP `GET /data-exchange/export` выдаёт XML v1; `POST /data-exchange/import`
принимает XML согласно существующему контракту X01–X03. XML содержит предметные
справочники и связи, но не аудит, аналитический снимок, реестр миграций или
DOCX-файлы. Ошибка любого элемента откатывает весь файл; повторный импорт одинаковых
записей пропускает их (skip), отличающиеся значения существующего ID дают конфликт. DTD и небезопасный ввод отклоняются.
Готовый XML-пример — `backend/test/fixtures/xml/valid-v1.xml`.
Проверяемые сценарии находятся в `backend/test/xmlFormat.test.js`,
`xmlDatabase.test.js` и `e2e/postgresql.spec.ts`; точные результаты X03 — в отчёте.
XML — обмен данными, для переноса серверного экземпляра используется dump ниже.

## Аналитика и OLAP

`POST /analytics/refresh` явно формирует согласованный снимок; UI `/analytics`
показывает его время. Гранулярность факта — один сбор; измерения — поле, культура,
сезон, дата. Площадь посева и план не копируются в каждый факт. Базовый срез:

```sql
SELECT season_id,crop_id,SUM(gross_t) AS mass_t,
       SUM(harvested_area) AS area_ha,
       SUM(gross_t)*10/NULLIF(SUM(harvested_area),0) AS yield_c_ha
FROM analytics.fact_harvests
WHERE season_id='season2025'
GROUP BY season_id,crop_id ORDER BY season_id,crop_id;
```

Свёртка — убрать crop_id из SELECT/GROUP BY; поворот — поменять порядок
измерений; детализация — выбрать отдельные harvest_id данного среза. Сезон
не вычисляется по году даты. Не усреднять урожайности клеток: сначала суммировать
массу/площадь. Canonical snapshot: 40 фактов, 13986.7 т, 3686.8 га, около
37.9372355430 ц/га. A02/A03 подтверждают срез, поворот, свёртку, детализацию,
сохранение старого снимка до явного refresh; это не планировщик обновления.

## Резервная копия и восстановление

Команды принимают **только** перечисленные параметры. URL/пароли передаются
через окружение, не аргументы команд. Источник `BACKUP_DATABASE_URL`, иначе
`DATABASE_URL`. URL должен явно содержать host, user, database, без query/hash
переопределений; этот локальный workflow не настраивает remote SSL/сервисные профили.
Пользователь БД должен читать весь источник и иметь CREATEDB для восстановления.
Архивы доверенные: PostgreSQL dump содержит исполняемые определения SQL.

Плановый путь — инструменты внутри Compose-сервиса `db` (или `db-test` через
`DB_TRANSFER_SERVICE`). Используется тот же адрес сервера, что при Node preflight;
на Docker Desktop loopback заменяется на `host.docker.internal`, порт сохраняется.
Контейнер должен иметь доступ к этому опубликованному порту. Файл передаётся по
stdin/stdout, поэтому volume для архива не требуется:

```bash
npm --prefix backend run db:backup -- --file /absolute/new-backup.dump --mode docker
npm --prefix backend run db:restore -- --file /absolute/new-backup.dump --target agro_restore_lesson --mode docker
```

Разрешённый локальный fallback с установленными PostgreSQL17 tools:

```bash
PG_BIN=/absolute/path/to/postgresql17/bin npm --prefix backend run db:backup -- --file /absolute/new-backup.dump --mode native
PG_BIN=/absolute/path/to/postgresql17/bin npm --prefix backend run db:restore -- --file /absolute/new-backup.dump --target agro_restore_lesson --mode native
```

- `pg_dump --format=custom` читает всю БД, включая core, operation_audit,
  analytics и schema_migrations; файл создаётся эксклюзивно с правами0600.
  Существующий архив не перезаписывается. Роли/ACL и внешние DOCX-файлы в перенос
  не входят; восстановленные объекты принадлежат создающей роли.
- Restore проверяет source identity/major17, версии обоих tools, архив и имя
  `agro_restore_*`. Active/source/system names запрещены. **Любая существующая
  цель, даже пустая, отклоняется.** Команда сама создаёт новую БД из template0:
  это доказательство принадлежности данной попытке. Затем сверяет фактическое имя,
  владельца и отсутствие пользовательских объектов.
- `pg_restore --single-transaction --exit-on-error --no-owner --no-privileges`
  атомарно загружает новую БД. Нет `--clean`, overwrite, отключения триггеров,
  shell-интерполяции или переключения приложения на восстановленный экземпляр.
- При ошибке после CREATE новая БД остаётся для осмотра; журнал указывает только
  её имя и `targetCreated`. Успешное создание БД не равно успешному restore.
  SQL-ошибка откатывает восстановление. Команда сама не удаляет базы и не
  завершает чужие подключения. Тесты удаляют исключительно созданные ими цели,
  зарегистрированные после успешного CREATE, без FORCE.
- Полный dump не копирует кластерные роли/tablespaces и папку uploads/templates;
  перенос DOCX-файлов и смена подключения приложения — отдельные действия.

F01 проверен native PostgreSQL17.11 на18.10. Docker тогда оставался BLOCKED.
D01 **19.10.2026 PASS** на том же runtime commit48b9531: собственный pinned17.11
Compose, full backend173/173 с реальным Docker dump/restore и atomic rollback,
PostgreSQL browser7/7, readonly SQL24. db использовал volume, db-test — tmpfs.
Собственный project/containers/network/volume после проверки удалены; native main
до/после точно совпадает с F02 hashes/counts, main seed/refresh не выполнялся.
Независимое ревью исправлений завершено Approved. Права/диск Docker и `.env.local`
не менялись. [Доказательства/команды](evidence/d01-docker-checks.txt).
Основная БД не обновлялась/не переинициализировалась в F01.
GitHub Pages хранит свои данные локально и не подтверждает серверный backup/restore.

Опции custom archive, no-owner/no-privileges и single-transaction сверены с
официальным локальным HTML-manual PostgreSQL17 (`app-pgdump.html`,
`app-pgrestore.html`) установленного пакета. Это локальный source fallback,
не утверждение об успешном онлайн-доступе к документации.
