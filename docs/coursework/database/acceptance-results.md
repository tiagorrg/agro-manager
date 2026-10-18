# PostgreSQL — результаты F02 и итогового исправления

Дата текущего среза: **19.10.2026** (исторические F02/native измерения —18.10). Ветка `feat/postgresql-coursework`, базовый commit F01
`396da51`. План утверждён18.10.2026. Реализация и техническая локальная проверка
F02 завершены. Полное ревью выявило I01–I03; ниже приведены новые результаты
исправления от37ea190. Отдельное независимое ревью I01–I03/M01–M02 завершено:
**Approved**, новых Critical/Important нет. D01 выполнила Docker runtime на том же
исходном commit `48b9531`; последующий коммит меняет только документацию/свидетельства.
[Сценарии](acceptance-cases.md) · [консолидированный отчёт](report.md) ·
[актуальный журнал исправлений](evidence/final-fix-checks.txt) ·
[исторический F02](evidence/f02-checks.txt).

## Native/frontend/demo после I01–I03 и M01–M02 (18.10.2026)

Все результаты ниже получены после последних релевантных изменений этой волны.

| Проверка / команда | Фактический результат |
|---|---|
| `DB_TRANSFER_MODE=native PG_BIN="$PG_BIN" npm --prefix backend test` | **173/173 PASS**,21.225с,0fail/skip/cancel; реальный native backup/restore и production lifecycle включены |
| `node --test scripts/startPostgresqlE2e.test.js` | **8/8 PASS**,45.7мс |
| `CI=true npm test -- --watchAll=false` | **17suites/109 PASS**,4.381с |
| `npm run type-check` | **PASS**,exit0 |
| `npm run build` | **PASS**,main.1782643a.js,263.5kB gzip |
| `npm run build:pages` | **PASS**,main.204fbc98.js,257.3kB gzip |
| PostgreSQL E2E | **7/7 PASS**,1.1мин; добавлены in-progress plan/actual, guest journal/calendar, null-clear и XML Polygon metadata |
| Demo E2E | **7/7 PASS**,19.6с; те же формы/гостевой просмотр, автономно без backend |
| `coursework:check` на canonical guarded_test после refresh | **PASS**,24запроса/11обязательных операций; grouping3/sorting6; oracle независим от SQL |
| Compose / registry | **Config PASS**; оба service закреплены на одном проверенном digest17.11. **Docker runtime был BLOCKED18.10; D01 PASS19.10 ниже** |

Новый SQL checker отклоняет отсутствие grouping/sorting или ложные структурные
метки. G01–G03 агрегируют посевы по сезону, полю и культуре; ручной вывод значений
приведён в [coverage](query-coverage.md). XML HTTP create/update с bbox/foreign
members, внутренним кольцом и null прошёл export→parse→пустой guarded_test→import→
re-export с глубоким равенством всего coordinates. Старые security/malformed
регрессии проходят. UI unit-тесты проверяют все3статуса/guest и completed без даты;
реальный браузер — начатую работу, неизменное сохранение и очистку обоих actual times
в PostgreSQL и demo. Календарная проекция не изменялась.

RED→GREEN: focused backend36PASS/4FAIL→40PASS, формы12PASS/5FAIL→17PASS.
Первый новый focused browser дал2FAIL из-за неверного ожидания HH:mm вместо
фактического PostgreSQL HH:mm:ss; исправлен только matcher, затем2PASS.
Новый full native transfer: target `agro_restore_9430eb3052f549788bfc15ee0888504d`,
17tables/100audit/40facts/4registry, полное равенство строк/структуры и HTTP CRUD.
Реальная ошибка архива в `agro_restore_8ca9a60be74744b4bfcc793e55ffc66f`
оставила0user tables; собственные цели очищены, итоговый список restoreTargets пуст.

M02: первоначальный `docker manifest inspect postgres:17.11` завершился таймаутом25с,
что не означало отсутствия образа. Затем `docker buildx imagetools inspect` ранее
записанного точного digest завершился exit0; [исходный manifest](evidence/final-fix-postgres-manifest.json)
подтверждает17.11/linux-arm64. В той волне18.10 runtime не запускался; D01 ниже подтверждает запуск19.10. Права/диск не менялись.
M01 уточняет, что C09 worker не доказывал production shutdown, а отдельный F02 его
проверил. M03 и остальные неблокирующие minor остаются отложенными.

В этой волне main не подключалась;001–004 неизменны. Ниже сохранены исторические
F02 измерения, снимки main и ручная gstack-проверка: они не выдаются за новые
прогоны после исправления. В частности, старый21-query checker проверял лишь9
операций и не доказывал весь минимум§7; текущий24-query каталог исправляет этот пробел.

## Docker D01: актуальная проверка 19.10.2026

| Проверка | Результат на runtime commit48b9531 |
|---|---|
| Пустой собственный Compose db/db-test | **PASS**, actual17.11/linux-arm64, закреплённый digest;55434/main volume и55433/test tmpfs |
| `DB_TRANSFER_MODE=docker DB_TRANSFER_SERVICE=db npm --prefix backend test` | **173/173 PASS**,20.712с,0fail/skip/cancel; реальные docker exec tools, constraints/concurrency/XML/OLAP/lifecycle |
| Реальный Docker backup/restore | **PASS**,17таблиц/100audit/40facts/4registry, все строки/структура/HTTP CRUD;22pg-tool exec в daemon events |
| Реальный truncated restore | **PASS** negative case: pg_restore exit1, новая owned цель0user tables; остальные restore exit0 |
| `npm run test:e2e:postgresql` | **7/7 PASS**,42.4с, собственная Docker_test; Chromium151/env override |
| Отдельный readonly `coursework:check` | **PASS**,24запроса/11операций≥3, grouping3/sorting6; canonical seed+refresh только guarded Docker_test |
| Native main / own main / cleanup | **PASS**, native before/after точно F02main-after, own main0tables, restoreTargets[], own containers/network/volume удалены |

Ресурсы созданы19.10 в00:00:06 MSK; project сохраняет суффикс дня авторизации18.10.
DATABASE_URL/TEST_DATABASE_URL и Compose env заданы только процессам, `.env.local`
не менялся. DB suite, PG browser и canonical подготовка выполнялись последовательно.
Native main читалась REPEATABLE READ READ ONLY; D01 не применяла миграции/seed/refresh
к ней. При cleanup native PostgreSQL PID2628/55432 остался прежним.
[Команды/результаты/cleanup](evidence/d01-docker-checks.txt),
[identity/storage](evidence/d01-docker-identity.json),
[daemon exec](evidence/d01-docker-exec-proof.json),
[backend173](evidence/d01-backend-full.log),
[native before](evidence/d01-native-main-before.json)/[after](evidence/d01-native-main-after.json).
D01 заменяет только прежний Docker BLOCKED: frontend/demo/types/build и ручные
проверки не повторялись и сохраняют собственные даты. Внешние провайдеры,
matching Chromium148 и отложенные minor этим не приняты.

## Среда и границы

Node22.15.0, native PostgreSQL17.11 на localhost:55432. Основная `agro_manager`,
тестовая `agro_manager_test`; connection URLs только в игнорируемом окружении.
Все fixture/reset/CRUD/refresh выполнялись в проверенной test DB. Restore-тесты
создавали свои свежие цели. Backend DB suite и PostgreSQL E2E не пересекались.

Playwright1.60.0 запускался с Chromium151.0.7922.34/rev1234 через
`AGRO_E2E_CHROMIUM_PATH` (стандартный Chromium148/rev1223 не установлен).
Абсолютный пользовательский путь не хранится в проекте. Ручной gstack/browse
использовал отдельный HeadlessChrome145.0.7632.6; это отдельное свидетельство.

## Исторический F02: итог по слоям на37ea190

| Слой | Статус | Фактический результат |
|---|---|---|
| Native PostgreSQL / backend | **PASS** | 170/170,0fail/skip/cancel; constraints, concurrency, аудит, XML, OLAP, API, DOCX и реальный backup/restore |
| Основная БД, разрешённая004 | **PASS** | До001–003, после001–004; hashes/counts10core-таблиц и старый registry неизменны; audit0; facts0/refreshRuns0/snapshot=null |
| HTTP/API | **PASS** | CRUD/422/409/404/503/пersistence и JSON contract в backend suite; browser583.2/120.5 после restart независимо от текста UI |
| Production process lifecycle | **PASS** | Настоящий owned index child:3/3; незавершённые заголовки закрываются≈2007мс, health/DB-health≈3–6мс; port rebind и exit0 |
| Test supervisor | **PASS** | Отдельный `node --test scripts/startPostgresqlE2e.test.js`:8/8 |
| Frontend | **PASS** | 17Jest suites,103/103 после последнего изменения отображения; TypeScript PASS |
| Production сборки | **PASS** | Обычная и Pages после последнего изменения; только локальная сборка, без публикации |
| PostgreSQL browser | **PASS** | 7/7 в59.2с: core/DOCX/restart, guest, XML roundtrip/repeat/rollback, navigation/mobile, OLAP stale/refresh, initial guest, exact583,2 |
| Автономное demo browser | **PASS** | 7/7 в19.0с: core/DOCX/map/reload, guest, corrupted storage, no-season, mobile, XML/OLAP server-only; без backend запросов |
| gstack ручная localhost | **PASS** | Карта/сезон, форма и422с сохранением ввода, XML repeat skip, OLAP refresh/pivot/consolidation/drilldown, mobile375;5PNG просмотрены |
| Учебные SQL | **PASS старого checker; неполный минимум§7** | 21SELECT проверял9операций; grouping/sorting отсутствовали в coverage. Исправлено новой24-query проверкой выше |
| Native перенос | **PASS** | Реальный pg_dump/pg_restore;17таблиц/100audit/40facts/4registry, структура/все строки/CRUD совпадают; повреждённый архив реально откатился |
| Docker runtime | **BLOCKED** | Существующий root-owned Docker.raw; только Compose config PASS и native fallback, без ремонта диска/прав |
| OSM/Open-Meteo | **BLOCKED** | ERR_NO_SUPPORTED_PROXIES во внешних запросах; полигоны/выбор/локальный UI работают, подложка и внешний прогноз не приняты |
| Внешнее развёртывание / преподаватель / формальный Word | **НЕ ВЫПОЛНЯЛОСЬ** | Не входит в локальную техническую приёмку; push/merge/publication отсутствуют |

## Исторический F02: команды и точные результаты

Команды запускались из worktree под Node22. `PG_BIN` — локальный абсолютный
путь к PostgreSQL17; `AGRO_E2E_CHROMIUM_PATH` — локальный env override.

| Команда | Результат после релевантных изменений |
|---|---|
| `DB_TRANSFER_MODE=native PG_BIN="$PG_BIN" npm --prefix backend test` | 170PASS,18.95с, включая реальный F01backup/restore; после display-only правки повтор не нужен |
| `node --test scripts/startPostgresqlE2e.test.js` | 8PASS,53.7мс |
| `npm run type-check` | exit0 |
| `CI=true npm test -- --watchAll=false` | 17suites/103PASS,6.749с |
| `npm run build` | Compiled successfully; `main.23915807.js`,263.45kB gzip |
| `npm run build:pages` | Compiled successfully; `main.81dd25f4.js`,257.24kB gzip |
| `AGRO_E2E_MODE=postgresql npx playwright test e2e/postgresql.spec.ts` | 7PASS,59.2с |
| `AGRO_E2E_MODE=demo npx playwright test e2e/demo.spec.ts` | 7PASS,19.0с |
| `npm --prefix backend run coursework:check` с отдельным COURSEWORK_DATABASE_URL | ok=true,21queries; URL задан из проверенного TEST_DATABASE_URL без вывода значения |
| `npm --prefix backend run db:migrate` на main | Применена только pending004; hash proof ниже |
| `docker compose -f compose.db.yml config --quiet` | exit0; это не Docker runtime |

## Найденные FAIL и подтверждённые исправления

1. **Production shutdown RED:** partial inbound headers удерживали child дольше4500мс;
   completed keepalive controls уже проходили. Добавлен2с drain и
   closeAllConnections, затем штатный pool.end. GREEN3/3, без тестовых hooks
   в production. Обычный idle keepalive не считается доказанной причиной.
2. **Русский вывод RED:** первый полный PG E2E6PASS/1FAIL на ожидаемом `583,2`,
   фактически `583.2`. Дополнительный presentation Jest2FAIL подтвердил проблему.
   Narrow HarvestList ru-RU formatter до4знаков: focused2PASS, затем полный
   frontend/types/обе сборки/PG7иdemo7PASS. Числа API/ввод/DTO не менялись.

Открытого FAIL по выполненным кейсам нет. На момент F02 BLOCKED оставались
Docker и внешние провайдеры; только Docker получил последующий D01 PASS19.10.

## Контроль основной БД и переноса

[main-before](evidence/f02-main-before.json) и
[main-after](evidence/f02-main-after.json) содержат counts и SHA-256 всех
упорядоченных JSON-строк core. Совпали все10таблиц, включая operation_audit;
старые checksum/applied_at не изменились. Проверка повторена read-only после
браузерных сценариев. Main0audit объясняется seed до audit-триггеров,
без backfill. Analytics остаётся0facts/0refresh_runs/null timestamp.

В полном backend suite успешная fresh цель:
`agro_restore_ac09b764c1844db6adfaabc5183287ec`.
TRANSFER_PROOF:17tables,100audit,40facts,4migrations,fullRowsEqual=true,httpCrud=true.
Суммы40сборов/13986.7т/3686.8га, constraints/indexes/triggers/routines,
все строки и metadata сопоставлены; source не изменялся от target CRUD.
Реальный truncated-archive target
`agro_restore_15111d06f0f44060bbe747f8f3225d17`: targetCreated=true,userTables=0.
Cleanup удалил только owned targets; последующий список agro_restore_* пуст.

## Исторические ручные свидетельства gstack (F02)

- [Карта и сезон2025](evidence/f02-map-season.png):10полигонов,921,7га, выбранное поле1. Серая внешняя подложка отражает proxy blockage.
- [Ошибка формы](evidence/f02-form-error.png): попытка121га при поле120.5га, HTTP422, значения сохранены. В существующем сборе583,2т/120,5га/48,3983ц/га.
- [XML repeat](evidence/f02-xml-repeat.png): добавлено0во всех9коллекциях; пропущено10/2/5/4/7/50/50/40/50. Полный export→empty→import и rollback отдельно подтверждены E2E.
- [OLAP desktop](evidence/f02-analytics-desktop.png): snapshot40facts; все сезоны13986.7т/3686.8га/37.9372ц/га, детализация40строк. Общий season2025 не изменён; refresh только test DB.
- [OLAP375px](evidence/f02-analytics-mobile.png): documentWidth375, таблицы прокручиваются локально. После reload analytics console без ошибок.

Owned manual backend/CRA и браузер остановлены. На3310/3311/3312 нет listener;
основная БД и оригинальный checkout не использовались для тестовых записей.

## Сохранённый триаж и ограничения

- C03: отсутствует отдельный rejection-test для старых неверных строк до migration;
  SQL guards/concurrency/rollback покрыты. Minor пробел проверки, не доказанная ошибка.
- A03: pending-refresh тест проверяет disabled и один запрос, но не отдельную
  вторую попытку клика. Production guard сохранён; расширение не требуется F02.
- F01: generic CLI failure безопасен, но краток; phase/reason/exitcode диагностику
  можно расширить отдельно без raw stderr/credentials.
- C09: неправильный cropID в тесте исправлен ранее; не открытый дефект.
- M03: прежняя очистка времени в RescheduleModal через undefined отложена; полная
  форма редактирования отправляет null. M01/M02 устранены этой волной.
- Существуют warnings caniuse-lite, CRA devserver deprecations и
  NO_COLOR/FORCE_COLOR. Зависимости массово не обновлялись.

Независимое ревью исправлений завершено Approved, Docker runtime D01 PASS.
Техническая приёмка не подтверждает внешних провайдеров, развёртывание, security audit,
формальный Word или утверждение курсовой преподавателем.
