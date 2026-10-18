# Итоговые сценарии PostgreSQL и сезонного учёта — F02

Основание: §11 [утверждённой спецификации](../../superpowers/specs/2026-10-06-agro-manager-database-design.md).
Дата выполнения, результаты и ограничения: [acceptance-results.md](acceptance-results.md).

## Предусловия и безопасность

Node.js22, PostgreSQL17, зависимости frontend/backend установлены. В игнорируемом
`backend/.env.local` настроены `DATABASE_URL` и отдельный `TEST_DATABASE_URL`.
Сброс/fixture допустимы только в `agro_manager_test` после проверки URL **и**
`current_database()` существующим helper. Backend suite и PostgreSQL E2E запускать
последовательно: они меняют одну test DB. Данные test DB расходные.

Основная `agro_manager` не используется для CRUD-тестов, reset, reseed, restore
или refresh. Разрешённое применение pending004 выполняется существующим runner
после чтения registry; до/после сравниваются SHA-256 упорядоченных JSON-строк и
количества всех core-таблиц, включая аудит. Уже применённые SQL-файлы неизменяемы.
Restore создаёт собственные новые `agro_restore_*` базы; удаление при cleanup
допустимо только для целей, созданных самим текущим тестом.

## Кейсы

| № | Предусловия → шаги | Ожидаемый результат и слой доказательства |
|---|---|---|
| 01 | Guarded test DB → применить миграции дважды; проверить checksum и ошибочную migration | Повтор безопасен, изменённый checksum отклоняется, ошибка не оставляет частичную схему; native DB |
| 02 | Поле/сезон/культура → создать посев, попытаться создать второй для той же пары; вставить отсутствующие FK | UNIQUE/FK отклоняют запись; API409/404 по контракту; DB/API |
| 03 | Явный сезон сентябрь→август → осенний посев/летняя уборка; даты в UTC/Moscow | DATE остаётся календарной датой; дата вне сезона отклоняется; DB/API |
| 04 | Посев100га → двумя реальными клиентами записать два сбора60га; отдельно сбор одновременно с уменьшением посева | Не обе транзакции успешны; суммарная площадь не превышает посев; DB concurrency |
| 05 | Форма сбора для поля120,5га → сохранить583,2т → перезапустить owned test backend → перечитать | UI содержит583,2 и120,5; отдельный HTTP JSON содержит числа583.2/120.5, yield≈48.39834; browser/API |
| 06 | Создать/изменить/удалить сезон, культуру, технику, поле, посев, работу, сбор; удалить используемый справочник | CRUD сохраняется, зависимости отклоняются; введённые значения и ошибка остаются в форме; API/browser |
| 07 | Два сезона с разными культурами → переключать сезон на карте/карточке/календаре; поле без посева | Прошлая культура и сборы сохранены; пустой сезон не показывает старые данные, поздний ответ не заменяет новый; DB/frontend/browser |
| 08 | Операция с двумя машинами → завершить без actualDate, затем с датой; изменить назначения | Первый запрос422 без изменения; второй завершает работу; все машины в UI и DOCX, одна строка реестра; API/browser |
| 09 | Вызвать register_harvest для допустимых и недопустимых площади/массы/дат, в т.ч.0т | Корректная запись сохраняется; неправильная откатывается; нулевой сбор отличается от отсутствия; DB/API |
| 10 | INSERT/UPDATE/DELETE операции и assignments; откат транзакции | Аудит содержит snapshots, удалённая операция остаётся в истории; rollback не оставляет событие; DB |
| 11 | XML export→пустая guarded test DB→import→повтор; затем файл с отсутствующим planting | Связи/escaped UTF-8 сохранены; повтор skip; плохой файл не меняет экспорт/БД, файл и ошибка остаются в UI; DB/API/browser |
| 12 | Canonical seed плюс refresh только в test DB → выполнить coursework:check | 24 SELECT равны независимому expected-results;≥3 query IDs на каждый из11 обязательных видов, включая grouping/sorting; JOIN виды отдельно; SQL |
| 13 | Snapshot=null → создать снимок; срез/поворот/хозяйство/детализация; поменять сезон | Суммы/взвешенная урожайность совпадают с фактами; смена фильтра не делает refresh; guest не имеет UI refresh; DB/API/browser |
| 14 | Изменить/удалить core-сбор → читать OLAP → refresh; вызвать ошибку/параллельный refresh | Старый снимок виден до явного refresh; новый учитывает изменение/удаление; ошибка сохраняет старый; конкурентный refresh409; DB/API/browser |
| 15 | Canonical seed с100audit/40facts → custom backup → новая owned restore DB → проверить схему/строки/CRUD; повреждённый архив | Совпадают17таблиц/ограничения/функции/registry/суммы; CRUD/procedure/trigger работают; ошибка реального pg_restore откатывает user tables; native tools |
| 16 | Отдельная static Pages сборка без Express → coreFlow, reload, DOCX, карта, сезон, mobile375; повредить localStorage | CRUD/числа сохранены локально, исходный JSON/шаблоны не сбрасываются; XML/OLAP объясняют необходимость сервера, backend-запросов нет; demo browser |
| 17 | Настоящий production index child на свободном порту → completed keepalive /health и /health/db; отдельно незавершённые заголовки → SIGTERM | Child завершает HTTP и pool; частичный запрос принудительно закрывается после2с grace, порт снова доступен, exit0; Node/native DB |
| 18 | gstack/browse на localhost с guarded fixture → карта, выбор сезона, форма/ошибка, XML и OLAP | UI проверен вручную со снимками; доступность внешних OSM/Open-Meteo отмечается отдельно, без подмены локального PASS |
| 19 | HTTP создать/изменить Polygon с bbox, дополнительными JSON-членами и внутренним кольцом; второе поле с null → XML export→parse→пустая guarded test DB→import→export | Весь coordinates глубоко равен исходному JSON; кольца/null/дополнительные данные сохранены. Неверная геометрия, DTD/XXE/лимиты по-прежнему отклоняются; API/DB/XML |
| 20 | Начатая работа с различными plan/actual date/start/end → открыть редактор, сохранить без изменений, изменить, очистить actual; проверить все статусы под guest | Оба набора полностью читаются в форме/журнале/карточке; значения сохраняются, очистка передаёт null, completed без actualDate отклоняется. Guest не получает кнопок записи; frontend/PG+demo browser |

## Основные команды

```bash
# Native fallback: PG_BIN задаётся локально абсолютным путём к PostgreSQL17.
DB_TRANSFER_MODE=native PG_BIN="$PG_BIN" npm --prefix backend test
node --test scripts/startPostgresqlE2e.test.js
npm run type-check
CI=true npm test -- --watchAll=false
npm run build
npm run build:pages
# Путь Chromium при необходимости задаётся через AGRO_E2E_CHROMIUM_PATH.
AGRO_E2E_MODE=postgresql npx playwright test e2e/postgresql.spec.ts
AGRO_E2E_MODE=demo npx playwright test e2e/demo.spec.ts
```

`coursework:check` только читает: установить `COURSEWORK_DATABASE_URL` равным
проверенному тестовому URL после canonical fixture и refresh; значения URL не
выводить. Не подгонять основную БД под ожидаемые учебные результаты.

Инструментальные проверки не заменяют согласование курсовой преподавателем,
оформление Word-отчёта, Docker runtime или внешнее развёртывание.
