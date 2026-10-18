# C09 — приёмка основного сезонного учёта

> Историческая приёмка C09. Последующие XML/OLAP/SQL этапы и исправление production shutdown выполнены; актуальный итог — [F02 acceptance-results](acceptance-results.md). Ограничения ниже относятся к моменту C09.

Срез: 18.10.2026. **PASS: локальное основное приложение с PostgreSQL и автономное demo.**
Это веха C09 общего плана из 17 задач, а не завершение XML/SQL/OLAP и всей курсовой.

## Среда и границы доказательства

- Node.js 22.15.0, PostgreSQL 17.11 (Homebrew), `pg` 8.23.1; native PostgreSQL на127.0.0.1:55432. Docker не менялся.
- Reset/migrate/seed и CRUD при приёмке выполнялись только в проверенной отдельной `_test` БД. Основная БД не очищалась и не засевалась повторно.
- Backend104/104 — реальная PostgreSQL; frontend73/73 — Jest; ProductionForms11/11.
- Playwright1.60.0; фактический browser Chromium151.0.7922.34 (cache revision1234) через временную переменную `AGRO_E2E_CHROMIUM_PATH`. Штатно Playwright ожидает148.0.7778.96/revision1223, которого в cache не было. Config не содержит абсолютного пути и по умолчанию использует штатный установленный browser. PASS относится к указанному фактически запущенному Chromium.
- PostgreSQL E2E: API3310 и CRA3311, явный TEST_DATABASE_URL, PUBLIC_URL=/ и REACT_APP_API_URL=http://localhost:3310.
- Demo E2E: static build3312 под `/agro-manager/`, HashRouter, Express/БД не вызываются. Режимы шли последовательно, каждый тест с новым независимым context/storage, без пользовательского профиля/cookies.

## Матрица пользовательских проверок

| Сценарий | PostgreSQL browser | Demo browser |
|---|---|---|
| CRUD сезонов, культур, техники; удаление выбранного пустого сезона снимает его выбор | PASS | PASS |
| Создание/изменение/удаление физического поля, валидная автоматически замкнутая граница | PASS | PASS |
| Явный посев поля/сезона, изменение площади и удаление | PASS | PASS |
| Завышенная площадь даёт ошибку, введённое999 остаётся; исправление позволяет сохранение | PASS | PASS |
| Новая операция по plantingId, изменение, перенос, удаление | PASS | PASS |
| Две назначенные машины видимы полным списком | PASS | PASS |
| Завершение из календаря: фактическая дата пустая, ввод вне сезона отвергается и сохраняется, корректный ввод подтверждён DTO | PASS | PASS |
| Регистрация, изменение и удаление сбора; вычисление25т ×10 /10га =25ц/га | PASS | PASS |
| Удаление используемого поля/культуры оставляет диалог с ошибкой | PASS | PASS |
| При переключении2031/2032 у того же поля показаны Пшеница озимая/Гречиха и соответствующие сборы | PASS | PASS |
| Карта и собственные векторные контуры отображаются | PASS | PASS |
| Реестр DOCX: две машины, одна строка операции; одиночный DOCX с полным списком | PASS | PASS |
| Guest читает навигацию/справочники/карточку/журнал, не получает действия изменения | PASS | PASS |
| Полный DTO поля/посева/операции/сбора совпадает до и после restart owned test backend; повторная карточка видима | PASS | Не применяется; PASS сохранение localStorage после reload |
| Повреждённый v2: download точного saved legacy backup, retry не сбрасывает повреждённый источник и пользовательский шаблон | Не применяется | PASS |
| Первый сезон создаётся из пустого состояния | Не применяется к заселённой PG fixture | PASS |
| Ширина375px: форма поля и season selector помещаются, scrollWidth≤innerWidth | Общий UI; отдельный gstack просмотр desktop | PASS Playwright + gstack |

Дополнительно ProductionForms проверяет второй crop для того же field+season (409),
контрольный `failed completion preserves entered actual date` с ApiError422,
недопустимые дату/площадь, null-границу и внутренние контуры при обычном edit,
исправление фактической даты завершённой работы через PUT и историческую культуру.
Инвариант одного посева проверяется PostgreSQL suite и demo domain suite.

## Выполненные команды

Из корня worktree, с Node22 в PATH:

```bash
npm --prefix backend test
npm run type-check
CI=true npm test -- --watch=false --runInBand
CI=true npm test -- --watch=false --runInBand --runTestsByPath src/components/ProductionForms.test.tsx
npm run build
npm run test:e2e:postgresql
npm run build:pages
npm run test:e2e:demo
```

Итог: backend104/104 без skip; frontend73/73; type-checkPASS; обе сборки
`Compiled successfully`; PostgreSQL2/2 (15.9с), demo5/5 (12.9с).
Browser override экспортировался только в окружение вызовов. Новые зависимости не добавлялись.
Обычная подготовка matching browser (в этом запуске не исполнялась):

```bash
npx playwright install chromium
npm run test:e2e:postgresql
```

Форма использованной локальной override-команды (путь выбирается на конкретной машине):

```bash
AGRO_E2E_CHROMIUM_PATH="/absolute/path/to/Chromium" npm run test:e2e:postgresql
AGRO_E2E_CHROMIUM_PATH="/absolute/path/to/Chromium" npm run test:e2e:demo
```

`startPostgresqlE2e.js` использует существующий guarded resetTestDatabase, seedLegacy
в caller-owned SERIALIZABLE transaction и тот же createApp. До reset проверяются
собственный IPC socket/его stale-владелец и свободный3310. Test worker повторно
проверяет requested/actual `_test` и получает явный TEST_DATABASE_URL. Restart через
private IPC закрывает только его spawned child, сохраняет БД и не выполняет seed.
Производственное Express-приложение не получило тестовых control routes.

## Дополнительный ручной browser просмотр через gstack/browse

Подтверждены localhost3311: вход агрономом, переход к справочникам и карточке
незасеянного поля; localhost3312: статический HashRouter, создание поля на375px,
понятный ввод границы, отсутствие горизонтального переполнения после исправления.
Профиль/куки пользователя не импортировались.

![Справочники PostgreSQL, gstack](evidence/c09-postgresql-reference-data.png)

![Форма поля demo на375px, gstack](evidence/c09-demo-field-form-mobile.png)

## Известные ограничения и следующий этап

1. **Production lifecycle не объявляется PASS.** В первом restart опыте штатный
   `backend/src/index.js` после SIGTERM не завершился за10с при browser-нагрузке;
   точная причина не классифицирована. Финальная проверка персистентности использует
   test-only worker с тем же createApp/db и `closeAllConnections`. F02 должен
   воспроизвести/классифицировать production index shutdown на own `_test`, при
   подтверждённом дефекте добавить отдельное исправление с регрессией. Main не использовать.
2. Существующие роль/сессия — демонстрационный frontend guard, не backend auth.
   Межвкладочная сериализация localStorage не добавлялась; при конкурентной записи
   двух вкладок сохраняется ограничение C07.
3. Старые предупреждения caniuse-lite, CRA dev-server deprecation и NO_COLOR/FORCE_COLOR
   не мешали сборкам/тестам; обновление зависимостей в C09 не выполнялось.
4. В gstack удалённые погодные/картографические запросы могли получать
   ERR_NO_SUPPORTED_PROXIES. Проверены локальные данные и векторные контуры, а не
   доступность внешних погодных сервисов/тайлов. Факты погоды не подменялись.
5. XML import/export, учебный SQL-каталог, ER-артефакт и OLAP ещё не реализованы C09.
   Следующая задача — по утверждённому плану. Эта приёмка не означает deployment
   или production acceptance.

## После ревью C09: round1

R1: редакторы и подтверждения FieldDetail принадлежат отдельному keyed view
(fieldId, seasonId). Смена поля/сезона размонтирует старые диалоги; поздние callbacks
не меняют новые диалоги. Позднее удаление физического поля не навигирует из уже
сменённого view. Проверены отложенные save посева/сбора, discard delete target,
поздние delete callbacks и смена маршрута поля.

R2: test-only supervisor теперь координирует start/restart/shutdown. SIGTERM/SIGINT
синхронно запрещают будущий spawn и прерывают readiness; cleanup ждёт pending
preparation/stop и закрывает own controller/identity после них. Startup failure
проходит тот же cleanup. Детерминированные Node-тесты вызывают настоящую lifecycle
координацию с управляемыми внешними I/O, без PostgreSQL и без main DB.

R3: referenced-delete form case использует существующий crp1, требует именно409
и проверяет неизменность сохранённой культуры. Ошибочный404 больше не считается PASS.

| Повторная проверка | Результат |
|---|---|
| Focused frontend: seasonDialogs + ProductionForms | 18/18 PASS (7 новых lifecycle/dialog cases +11forms) |
| `node --test scripts/startPostgresqlE2e.test.js` | 8/8 PASS: pending reset/seed, restart stop/readiness, startup/readiness failure, unexpected exit, repeated shutdown |
| `npm run type-check` | PASS |
| `npm run build:pages` | Compiled successfully |
| PostgreSQL E2E на обновлённом supervisor | 2/2 PASS,15.4с |
| Demo E2E на свежем static build | 5/5 PASS,12.9с |

Режимы выполнены последовательно с тем же Chromium151 env override. Все прежние
границы доказательства, включая F02 production index shutdown, сохраняются.
ProductionForm/useSeasonData/backend services не менялись; полный frontend/backend
suite повторно не запускался. Приведённые выше73/73 и104/104 относятся к полному
исходному C09 срезу; исправленные области подтверждены focused и browser-проверками.
