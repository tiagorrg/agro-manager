# Серверная база данных Agro Manager: консолидированный отчёт

Дата среза: **19 октября 2026 года**, F02, исправления итогового ревью и Docker-проверка D01. План утверждён пользователем
18.10.2026; C01–C09, X01–X03, A01–A03 и F01 реализованы и прошли поэтапное ревью.
Этот документ сводит накопительные результаты этапов в актуальный технический
комплект. Итоговые команды, PASS/FAIL/BLOCKED и доступные свидетельства вынесены в
[результаты F02](acceptance-results.md), воспроизведение — в [кейсы](acceptance-cases.md).
Общее независимое ревью выявило I01–I03; исправления I01–I03/M01–M02 прошли
отдельное независимое ревью с вердиктом **Approved**, без новых Critical/Important.
Последующая D01 проверила тот же runtime-код на commit `48b9531` в Docker.

## Цель и границы

Объект автоматизации — учёт сельскохозяйственного производства КФХ «Тёплый Стан»
в веб-приложении Agro Manager. Цель — заменить изменяемые массивы backend
постоянной PostgreSQL и подготовить SQL/XML/OLAP-материалы практикума.
Одно хозяйство, без склада, затрат, персонала, новой авторизации и развёртывания.
Статическое GitHub Pages demo сохраняет отдельное автономное хранилище.

Восемь направлений взяты из введения «Лаб _ББД_2025.docx» и подтверждены
пользователем; web-клиент CRUD допускается. Это технические результаты,
не утверждение текста преподавателем и не оформленный формальный Word-отчёт.

| № | Требование | Реализация и фактическая проверка |
|---|---|---|
| 1 | ER и реляционная модель | [ER](er-model.md), [словарь](data-dictionary.md), [нормализация](normalization.md) соответствуют001–004; диаграммы Mermaid |
| 2 | Серверная СУБД | PostgreSQL17.11, registry/checksum, core и analytics; native проверено; Docker runtime D01 PASS19.10.2026 |
| 3 | Заполнение | Явный seed:10полей,2культуры,5сезонов,50посевов,50работ,40сборов; main сохранена без reseed |
| 4 |≥3запросов на операцию алгебры кроме деления | 24SELECT, включая grouping/sorting, независимый expected-results, [coverage](query-coverage.md); CROSS/условное/NATURAL отдельно, readonly checker проверен на canonical source и restore |
| 5 | Процедуры и триггеры | register_harvest, межстрочные guards, аудит INSERT/UPDATE/DELETE/assignments; rollback и настоящая конкуренция |
| 6 | Клиент CRUD | Формы сезонов/культур/техники/полей/посевов/работ/сборов; зависимости, ошибки, история, фактическое завершение, сохранение после restart |
| 7 | XML export/import | Форматv1, серверная snapshot-выгрузка и атомарный импорт, repeat skip, conflict/reject/rollback; клиент и guest-сценарии |
| 8 | Хранилище и OLAP | Звезда с фактом одного сбора, атомарный refresh, slice/pivot/consolidation/drilldown, stale до refresh; main оставлена snapshot=null |

## Реализация по этапам

Работа выполнена в отдельной ветке `feat/postgresql-coursework` от20c4a43;
оригинальный checkout не менялся. Поэтапный TDD/review и исправления отражены в
истории коммитов. Устаревшие промежуточные количества тестов не выдаются за
итоговые: актуальные измерения находятся в результатах финальной волны после F02.

| Этап | Что добавлено | Контрольная граница |
|---|---|---|
| C01 | createApp/db pool, транзакции, runner/checksum/advisory lock, health, test helper | Неверная test DB отклоняется; idle pool errors без credentials; Docker заменён согласованным native fallback |
| C02 | 10core-таблиц, FK/UNIQUE, canonical legacy manifest/seed | Строковые ID сохранены, даты без TZ-сдвигов; повторный seed непустой БД запрещён |
| C03 | Процедура/межстрочные guards/operation_audit | Два concurrent сбора и сбор+shrink сохраняют ограничения; audit rollback, snapshot после DELETE |
| C04–C05 | SQL repositories/services/presenters и HTTP CRUD | Привязка к посеву, конечные numeric DTO, 400/404/409/422/503, список техники и фактическая дата |
| C06 | Сезонные dashboard/reports/recommendations, async DOCX | Историческая культура, корректные единицы, одна строка на работу с несколькими машинами |
| C07 | Независимый demo seed/v2 snapshot/migration | Backup старого JSON до atomic write; conflict/quota не сбрасывают данные/шаблоны; безопасные новые ID |
| C08 | Общий season store/refetch/invalidation | Поздний ответ старого сезона игнорируется; map selection очищается/перезагружается; useFetch не менялся |
| C09 | CRUD UI, role-visible navigation, E2E supervisor | PostgreSQL и demo отдельно; диалоги не сохраняют старый сезон; supervisor владеет child/IPC и cleanup |
| X01–X03 | XMLv1 schema/parser, import/export, UI | DTD/entity/лимиты/escaped UTF-8, одна транзакция, repeat skip, ошибочный файл и данные сохраняются |
| A01–A03 | analytics schema/refresh, SQL/API, клиент | Снимок согласован с metadata; все сезоны локальны; explicit refresh; demo не имитирует OLAP |
| F01 | SQL комплект, модели, backup/restore | Реальный native dump/restore17таблиц, полная структура/строки/metadata/CRUD; отказ существующей цели и atomic rollback |
| F02 | Общая регрессия, pending004 на main, bounded HTTP shutdown, русский вывод сборов | Два подтверждённых RED→GREEN, неизменные core/audit, итоговые раздельные результаты |

## Модель, данные и единицы

Поле является физическим участком; его культура определяется посевом в явно
выбранном сезоне. Для `(field_id,season_id)` максимум один посев и одна культура.
Сезон может пересекать календарный год; принадлежность не угадывается по году даты.
Работы и сборы ссылаются на посев, техника связана через operation_equipment.

Площадь — гектары, масса — тонны, урожайность — ц/га = `масса ×10 / площадь`.
Итоговая урожайность вычисляется после суммирования массы и площади.
Нет урожая, записанный0т и отсутствующий analytics snapshot различаются.
Исторические площади/даты в seed реконструированы явно, не считаются измерениями
реального производства; legacy массы сохранены без ошибочного множителя10.

Backend — Express5/CommonJS и pg, без ORM. SQL NUMERIC сохраняет точность до DTO;
DATE возвращается календарной строкой. Транзакции используют один client;
SERIALIZABLE writes повторяются целиком при40001/40P01 с ограничением попыток.
XML экспорт и SQL checker читают согласованную REPEATABLE READ READ ONLY выборку.

## Основная БД: применена только pending004

Перед F02 в `agro_manager` были001–003. Прочитан registry; существующий runner
применил только004_analytics.sql. Числа и SHA-256 упорядоченных JSON-строк всех
10core-таблиц до/после совпали: [до](evidence/f02-main-before.json),
[после](evidence/f02-main-after.json). Уже применённые checksum/applied_at сохранены.
Доменной записи, reseed/reset, восстановления или refresh основной БД не было.

В main10полей,2культуры,7машин,4типа работ,5сезонов,50посевов,50работ,
50назначений и40сборов. Audit=0: основной seed выполнен до создания audit-триггеров;
вымышленная история не добавлялась. Analytics содержит0фактов/0refresh_runs,
`refreshedAt=null` — честное начальное состояние.

В fresh canonical **test** fixture, напротив, seed исполняется после всех
миграций и создаёт100audit-событий. Её40facts после явного refresh используются
для SQL/restore-проверки; это не содержимое основного хранилища.

## Подтверждённые исправления F02

Настоящий production index child зависал при SIGTERM с незавершёнными входящими
HTTP-заголовками. До исправления тест превысил4500мс; completed keepalive
`/health` и `/health/db` проходили. Теперь2с HTTP grace, затем closeAllConnections,
а pool.end выполняется штатным close callback ровно в прежнем месте. GREEN3/3,
частичный запрос закрыт примерно за2007мс. Точная причина старого C09 browser
соединения не доказана; обычный idle keepalive причиной не объявляется.

Новый точный E2E сохранил583.2т/120.5га, но выявил вывод `583.2` вместо `583,2`.
После RED согласовано минимальное форматирование HarvestList: ru-RU до4знаков,
без изменения DTO/парсинга/вычислений. Focused Jest RED2/2→GREEN2/2;
E2E проверяет русский вывод и отдельно числа API после owned backend restart.

## SQL-комплект и реальный перенос

24запроса имеют независимые ожидаемые результаты. Projection/rename покрыты24IDs,
selection22, grouping3, sorting6, UNION/INTERSECT/EXCEPT/CROSS/условный/NATURAL JOIN — каждый3IDs.
Три новых GROUP BY используют ручную арифметику площадей/числа посевов по сезону,
полю и культуре; [вывод oracle](query-coverage.md) не использует результаты SQL.
Исторические F01/F02 21запрос и неполные9операций не доказывали весь минимум§7;
старые raw logs не изменялись, актуальная приёмка ниже учитывает исправление.
NATURAL соединяет только явно спроецированные подзапросы с одним общим FK.
Checker не создаёт fixture и не переписывает oracle.

В полном F02 backend suite реально исполнены native pg_dump/pg_restore17.11:
свежая цель `agro_restore_ac09b764c1844db6adfaabc5183287ec`,17таблиц,
100audit,40facts,4migration records. Сравнены все строки, типы/NOT NULL,
constraints/indexes/triggers/routines, суммы40сборов/13986.7т/3686.8га,
полный audit и snapshot metadata. HTTP CRUD, процедура и trigger после restore
проверены; source неизменен. Архив0600 не перезаписывает существующий файл.

Повреждённый архив дошёл до реального pg_restore; новая owned цель
`agro_restore_15111d06f0f44060bbe747f8f3225d17` сохранила0user tables после
rollback. Существующая даже пустая БД отклоняется до изменений. Cleanup удалил
только цели текущего теста, read-only проверка затем вернула0agro_restore_*.
SQL checker отдельно выполнен после guarded canonical seed+refresh, без повторной
полной backup suite. Краткий журнал: [f02-checks.txt](evidence/f02-checks.txt).

## Исправления итогового ревью

I01 закрыл пропущенные требования SQL-группировки и учёта сортировки. Старые21-query
логи сохраняются как исторические; новые24query проверены также после настоящего
restore. I02 разрешает дополнительные JSON-члены Polygon в XML, как уже делает CRUD:
HTTP create/update с bbox/foreign members, внутренним кольцом и null проходит
export→parse→пустой guarded_test→import→re-export с глубоким равенством coordinates.
Прежние лимиты XML, запрет DTD/внешних сущностей и геометрические проверки сохранены.
I03 показывает план/факт date/start/end в редакторе и read-only журнале/календарной
карточке независимо от статуса. Guest видит оба набора без кнопок изменения;
незаполненные значения отмечены явно. Actual можно исправить/очистить через null;
только выполненная работа требует actualDate, проекция календаря не менялась.

M01 уточнил исторический C09 shutdown gap: настоящее production-поведение отдельно
проверено F02. M02 закрепил оба Compose service на одном повторно проверенном digest
PostgreSQL17.11: [исходный manifest](evidence/final-fix-postgres-manifest.json).
Таймаут первоначального tag inspect не означал отсутствия образа; отдельный buildx
inspect конкретного ранее записанного digest завершился exit0. На18.10 Docker
runtime оставался BLOCKED; фактический D01 PASS19.10 приведён ниже.

Финальные измерения после исправлений: [результаты](acceptance-results.md) и
[журнал](evidence/final-fix-checks.txt). Они заменяют прежние количества тестов как
актуальный срез; старые F02 raw logs/снимки main и ручные PNG не переписывались.
В этой волне main не подключалась и миграции001–004 не менялись.

## Docker D01: фактическая проверка 19.10.2026

На том же runtime-коде `48b9531` запущен отдельный Compose project с PostgreSQL17.11
linux/arm64 на закреплённом digest: собственные localhost55434/main и55433/test,
постоянный volume у db, tmpfs у db-test. Существующие ресурсы не использовались.
Полный backend **173/173 PASS** (20.712с) включил настоящие Docker pg_dump/pg_restore,
сравнение17таблиц/100audit/40facts/4migration records и HTTP CRUD. Повреждённый архив
дошёл до pg_restore, получил exit1 и оставил0user tables: atomic rollback подтверждён.
Daemon-события фиксируют22реальных pg-tool exec. PostgreSQL browser **7/7 PASS**
(42.4с), отдельный readonly SQL checker — **24запроса/11операций PASS**.

Native main прочитана в REPEATABLE READ READ ONLY до/после и после cleanup:
все10counts/SHA256, registry и пустой analytics точно равны F02 main-after.
Основная Docker DB осталась пустой; все restore-цели удалены владельцами тестов.
Собственный проект, оба контейнера, сеть и volume затем удалены; native PID2628/55432
сохранён. `backend/.env.local` не менялся: выбор БД/Compose/браузера — process env.
[Команды, версии и cleanup](evidence/d01-docker-checks.txt),
[identity](evidence/d01-docker-identity.json), [exec](evidence/d01-docker-exec-proof.json),
[полный backend log](evidence/d01-backend-full.log),
[native до](evidence/d01-native-main-before.json)/[после](evidence/d01-native-main-after.json).
Frontend/demo/build не повторялись: код после их отдельных PASS не менялся.

## Ограничения и передача

Docker BLOCKED18.10 заменён фактическим D01 PASS19.10:173backend/7browser/24SQL.
Права/диск Docker не менялись; native/config/manifest остаются отдельными свидетельствами.
Внешние OSM/Open-Meteo ограничены proxy; локальные формы/слои карты проверяются
отдельно. Реальный браузер151.0.7922.34 использован через env override при
Playwright1.60.0; ожидаемый по умолчанию Chromium148/rev1223 отсутствовал.

Отложенные minor: отдельная C03 регрессия отказа migration на старых неверных
строках; A03 pending-refresh тест проверяет disabled/один запрос, но не вторую
попытку клика; F01 CLI сохраняет безопасную, но краткую диагностику отказа
(targetCreated без phase/reason/exitcode). Исторический npm audit C01 также отмечал body-parser(low), qs(moderate),
path-to-regexp(high) и proxy-addr(critical); F02 не выполнял новый security audit
и не доказывает устранение или достижимость этих предупреждений.
Существующие CRA/caniuse-lite и
NO_COLOR/FORCE_COLOR предупреждения сохранены. Широкое обновление зависимостей
не выполнялось; ошибочный cropID тест C09 ранее исправлен. M03 (старое окно
переноса с undefined вместо null при очистке времени) отложено по решению
контроллера; полная форма редактирования поддерживает явную очистку.

Нет нового auth/security слоя, внешнего deploy, push/merge/publication,
утверждения преподавателем или готового Word. Общая независимая проверка ветки
выполнена, исправления получили Approved. Этот отчёт фиксирует реализацию и
проверенные технические результаты.
