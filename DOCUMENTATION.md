# AgroScope — Документация проекта

> Дипломный проект. Веб-система управления сельскохозяйственными угодьями.
> Итоговая проверка PostgreSQL/XML/OLAP/учебного SQL и автономного demo — F02, **18 октября 2026**; [результаты и ограничения](docs/coursework/database/acceptance-results.md). Базовое описание — май 2026; PostgreSQL-инфраструктура и запуск обновлены **18 октября 2026**. Схема `core` и учебный seed выполнены на C02, SQL-правила и аудит — на C03; C04 подключает SQL CRUD справочников, полей и посевов; C05 — операции, назначения техники и сборы урожая. C06 подключает сезонные dashboard/reports/recommendations и асинхронный DOCX к PostgreSQL. C07 переводит автономное demo-хранилище и общие frontend DTO. C08 подключает общий сезон и согласованные запросы экранов. C09 добавляет полный CRUD UI, форму завершения с фактической датой и локальную браузерную приёмку двух режимов.

---

## Содержание

1. [Обзор проекта](#1-обзор-проекта)
2. [Технологический стек](#2-технологический-стек)
3. [Архитектура и структура файлов](#3-архитектура-и-структура-файлов)
4. [Аутентификация и роли](#4-аутентификация-и-роли)
5. [Фронтенд](#5-фронтенд)
   - 5.1 [Слой app](#51-слой-app)
   - 5.2 [Страница Login](#52-страница-login)
   - 5.3 [Страница Dashboard](#53-страница-dashboard)
   - 5.4 [Страница Map](#54-страница-map)
   - 5.5 [Страница Calendar (заглушка)](#55-страница-calendar-заглушка)
   - 5.6 [Виджеты](#56-виджеты)
   - 5.7 [Shared-слой](#57-shared-слой)
   - 5.8 [Entities — типы данных](#58-entities--типы-данных)
6. [Бэкенд](#6-бэкенд)
   - 6.1 [Точка входа и middleware](#61-точка-входа-и-middleware)
   - 6.2 [Маршруты (routes)](#62-маршруты-routes)
   - 6.3 [Контроллеры](#63-контроллеры)
   - 6.4 [Слой данных (data)](#64-слой-данных-data)
7. [API — справочник эндпоинтов](#7-api--справочник-эндпоинтов)
8. [Внешние API](#8-внешние-api)
9. [Цветовая схема культур](#9-цветовая-схема-культур)
10. [Запуск проекта](#10-запуск-проекта)
11. [Что реализовано / Что предстоит](#11-что-реализовано--что-предстоит)

---

## 1. Обзор проекта

**AgroScope** — веб-приложение для агрономов и руководителей хозяйств. Позволяет:

- Просматривать поля на интерактивной карте с реальными координатами (Leaflet + OpenStreetMap)
- Отслеживать ключевые метрики хозяйства (площадь, урожай, выполненность работ)
- Смотреть прогноз погоды на 7 дней для координат полей (Open-Meteo, без ключа)
- Анализировать распределение культур (donut-диаграмма на чистом SVG)
- Загружать DOCX-шаблоны документов и автоматически формировать одиночные документы или реестры по операциям
- Разграничивать доступ: гость (только просмотр) vs агроном (редактирование)

Проект состоит из двух независимых частей:
- `agro-manager/` — React-приложение (фронтенд)
- `agro-manager/backend/` — Express.js REST API (бэкенд)

Для защиты диплома добавлен статический demo-режим. При сборке с
`REACT_APP_DEMO=true` frontend не обращается к `localhost:3001`, а использует
локальный слой `src/shared/demo/`: поля, операции, отчеты, dashboard и
рекомендации формируются в браузере, а изменяемые данные сохраняются в
`localStorage`. Это позволяет разместить рабочую демонстрационную версию на
GitHub Pages без БД и отдельного Node.js-хостинга.

---

## 2. Технологический стек

### Фронтенд

| Технология | Версия | Назначение |
|---|---|---|
| React | 19.2.1 | UI-фреймворк |
| TypeScript | 5.9.3 | Типизация (shared, entities) |
| React Router DOM | 7.13.1 | Клиентский роутинг |
| Tailwind CSS | 3.4.17 | Утилитарные стили |
| Leaflet | 1.9.4 | Картографическая библиотека |
| react-leaflet | 5.0.0 | React-обёртка над Leaflet |
| Open-Meteo API | — | Погода (бесплатно, без ключа) |

### Бэкенд

| Технология | Версия | Назначение |
|---|---|---|
| Node.js | LTS | Среда выполнения |
| Express | 5.2.1 | HTTP-сервер и роутинг |
| cors | 2.8.6 | CORS для запросов с фронта |

### Инструментарий

- **Create React App** — сборщик (webpack 5 под капотом)
- **PostCSS + autoprefixer** — обработка CSS
- **ESLint** — линтинг
- **sessionStorage** — хранение сессии пользователя
- **GitHub Pages** — публичный статический demo-деплой без отдельного backend
- **Git hook `post-commit`** — напоминание об обновлении `AGENTS.md` и `DOCUMENTATION.md` после каждого коммита

---

## 3. Архитектура и структура файлов

Фронтенд следует методологии **FSD (Feature-Sliced Design)**:

```
agro-manager/
├── AGENTS.md                     # правила архитектуры и работы для Codex
├── DOCUMENTATION.md              # этот файл
├── package.json
├── tailwind.config.js
├── tsconfig.json
├── scripts/
│   └── git-hooks/
│       └── post-commit           # проверка обновления документации после коммита
│
├── backend/                      # Express.js API
│   ├── package.json
│   └── src/
│       ├── index.js              # точка входа, порт 3001
│       ├── routes/
│       │   ├── dashboard.js
│       │   ├── fields.js
│       │   ├── operations.js
│       │   └── harvests.js
│       ├── controllers/
│       │   ├── dashboardController.js
│       │   ├── fieldsController.js
│       │   ├── operationsController.js
│       │   └── harvestsController.js
│       └── data/                 # legacy seed, предприятие и DOCX-метаданные
│           ├── fields.js
│           ├── crops.js
│           ├── operations.js
│           ├── harvests.js
│           └── equipment.js
│
└── src/                          # React-приложение
    ├── index.js                  # ReactDOM.createRoot
    ├── App.js                    # BrowserRouter → Providers → Router
    │
    ├── app/                      # инициализация приложения
    │   ├── layout.jsx            # глобальная обёртка (Navbar + main)
    │   ├── providers.jsx         # AuthProvider
    │   └── router.jsx            # Routes + ProtectedRoute
    │
    ├── pages/
    │   ├── Login/index.jsx
    │   ├── Dashboard/index.jsx
    │   └── Map/index.jsx
    │
    ├── widgets/
    │   ├── navbar/index.jsx
    │   └── dashboard/
    │       ├── MetricCard.jsx
    │       ├── FieldsMiniMap.jsx
    │       ├── WeatherWidget.jsx
    │       └── CropPieChart.jsx
    │
    ├── features/
    │   └── auth/index.tsx        # AuthContext, useAuth, AuthProvider
    │
    ├── entities/                 # TypeScript-типы доменных объектов
    │   ├── field/types.ts
    │   ├── equipment/types.ts
    │   ├── harvest/types.ts
    │   └── operation/types.ts
    │
    └── shared/
        ├── api/
        │   ├── client.ts         # fetch-обёртка
        │   ├── dashboard.ts
        │   ├── fields.ts
        │   └── weather.ts        # Open-Meteo
        ├── config/
        │   ├── index.ts          # API_URL
        │   └── crops.ts          # CROP_COLORS, getCropColor()
        ├── lib/
        │   ├── useFetch.ts       # хук с отменой
        │   └── weatherCodes.ts   # WMO-коды → текст + иконка
        └── ui-kit/
            ├── button/index.tsx
            ├── checkbox/index.tsx
            ├── select/index.tsx
            └── input/index.tsx
```

---

## 4. Аутентификация и роли

### Реализация

Файл: `src/features/auth/index.tsx`

Контекст `AuthContext` оборачивает всё приложение через `AuthProvider`. Состояние пользователя хранится в **sessionStorage** под ключом `agro_user` и восстанавливается при перезагрузке страницы.

### Пользователи (захардкожены)

| Логин | Пароль | Роль | Имя |
|---|---|---|---|
| `guest` | `guest` | `guest` | Гость |
| `agronomist` | `agronomist` | `agronomist` | Агроном |

### Тип User

```ts
type UserRole = "guest" | "agronomist";

interface User {
  login: string;
  role: UserRole;
  name: string;
}
```

### Хук useAuth

```ts
const { user, login, logout } = useAuth();
// login(loginVal, password): boolean — возвращает false если не найден
// logout(): void — очищает sessionStorage, редирект на /login
```

### Защищённые маршруты

`ProtectedRoute` в `src/app/router.jsx` проверяет `user !== null`. Если пользователь не авторизован — `<Navigate to="/login" replace />`.

---

## 5. Фронтенд

### 5.1 Слой app

#### `src/App.js`

Корневой компонент. Структура:
```
BrowserRouter или HashRouter в demo-сборке
  └── Providers (AuthProvider)
        └── Router (Routes)
```

В обычном режиме используется `BrowserRouter`. В demo-сборке для GitHub Pages
используется `HashRouter`, чтобы маршруты не ломались при обновлении страницы
на статическом хостинге.

#### `src/app/router.jsx`

Определяет все маршруты приложения:

| Путь | Компонент | Доступ |
|---|---|---|
| `/login` | `<LoginPage>` | Публичный |
| `/dashboard` | `<DashboardPage>` | Защищённый |
| `/map` | `<MapPage>` | Защищённый |
| `/documents` | `<DocumentsPage>` | Защищённый |
| `/calendar` | `<CalendarPage>` | Защищённый |
| `/fields` / `/fields/:id` | `<FieldsPage>` / `<FieldDetailPage>` | Защищённый |
| `/operations` | `<OperationsPage>` | Защищённый |
| `/reports` | `<ReportsPage>` (вкладки «Оперативный отчёт» и «Анализ урожайности» через `?tab=yield`) | Защищённый |
| `/analytics` | `<Navigate to="/reports?tab=yield" replace />` | Редирект на вкладку анализа |
| `/reference-data` | `<ReferenceDataPage>` | Защищённый; изменения только agronomist |
| `*` | `<Navigate>` | → `/dashboard` или `/login` |

#### `src/app/layout.jsx`

Глобальная обёртка: `Navbar` (5 верхних разделов `Поля`, `Работы`, `Отчёты`, `Документы`, `Данные`, выпадающее меню подразделов на десктопе `lg+`, контекстная подпанель подразделов на мобильных устройствах `< lg`, а также встроенный компактный переключатель сезона `SeasonSelector`) + `SeasonStatusBanner` (показывается только при ошибках/пустом списке сезонов) + `<main>`.

Поддерживает два варианта:
- `variant="default"` — контейнер `max-w-7xl` с горизонтальными отступами (Dashboard)
- `variant="fullBleed"` — `flex-1 flex overflow-hidden` без ограничения ширины (Map)

---

### 5.2 Страница Login

**Файл:** `src/pages/Login/index.jsx`

#### Функциональные блоки

**Форма входа**
- Контролируемые инпуты: логин + пароль
- `noValidate` на форме — кастомная валидация
- `htmlFor`/`id` на каждом поле
- Имитация задержки сети 400 мс перед `login()`
- `role="alert"` на блоке ошибки (семантика)
- После успешного входа — `navigate("/dashboard")`

**Подсказка с тестовыми учётными данными**
- Блок `<aside>` с перечнем логин/пароль
- Рендерится только в development-режиме нет (всегда виден — для диплома)

---

### 5.3 Страница Dashboard

**Файл:** `src/pages/Dashboard/index.jsx`

Данные загружаются через `useSelectedSeasonData(fetchDashboard)` с выбранным seasonId и общей dataRevision.

#### Макет

```
┌──────────────────────────┬──────────────┐
│  Левая колонка (flex-1)  │  Правая      │
│                          │  колонка     │
│  FieldsMiniMap           │  (320px)     │
│  WeatherWidget           │              │
│  [last ops placeholder]  │  MetricCard  │
│                          │  MetricCard  │
│                          │  MetricCard  │
│                          │  MetricCard  │
│                          │              │
│                          │  CropPieChart│
└──────────────────────────┴──────────────┘
```

#### Метрики (правая колонка)

| Карточка | API-поле | Единица | Тренд |
|---|---|---|---|
| Общая площадь | `totalArea` | га | `areaTrend` % |
| Активных полей | `activeFields` | поля | — |
| Последний известный сбор | `harvestForecast` | т | `harvestTrend` % |
| Выполнено работ | `completedOpsPercent` | % | — |

Все числовые значения защищены от `undefined`: `(data.totalArea ?? 0).toLocaleString("ru")`.

#### Состояния загрузки

- Пока `loading === true` — рендерится `MetricsSkeleton` (4 анимированных плашки)
- Пока `error !== null` — рендерится блок с текстом ошибки

---

### 5.4 Страница Map

**Файл:** `src/pages/Map/index.jsx`

#### Макет

```
┌──────────────┬────────────────────────────┐
│   Сайдбар    │                            │
│   (288px)    │   Leaflet MapContainer     │
│              │   (flex-1, fullBleed)      │
│  [поиск]     │                            │
│              │   Полигоны полей           │
│  Поле №1     │   Тултипы с названием      │
│  Поле №2     │   Легенда (bottom-left)    │
│  Поле №3     │                            │
│              │                            │
│  Итого: N га │                            │
└──────────────┴────────────────────────────┘
```

#### Функциональные блоки

**Список полей (сайдбар)**
- Данные из `fetchFields(seasonId)` через `useSelectedSeasonData`; общий promise cache удалён
- Карточка поля: название, культура (цветная бейджа), площадь га
- Поиск по названию (фильтр на клиенте)
- Клик на карточку → выделяет поле, вызывает `FlyToField`

**Интерактивная карта**
- `MapContainer` с `scrollWheelZoom`, `zoomControl`, `dragging` (полная интерактивность)
- `TileLayer` — OpenStreetMap
- `Polygon` на каждое поле, цвет из `getCropColor(field.currentCrop.name)`
- `Tooltip` с именем поля (sticky)
- `FitBounds` — при первой загрузке подгоняет viewport под все поля

**FlyToField**
- `useMap()` hook
- `map.flyToBounds(bounds, { padding: [40,40], maxZoom: 15, duration: 1 })`
- Срабатывает при изменении `selectedFieldId`

**getPolygonMeta(coordinates)**
- Вычисляет centroid (среднее lat/lng) и bounds (min/max)
- Используется для fly-to и для передачи координат в WeatherWidget

**Легенда культур**
- Позиционирована `absolute bottom-6 left-[304px]`
- Цветные квадраты + название культуры
- Строится из уникальных культур загруженных полей

---

### 5.5 Страница Calendar (заглушка)

Маршрут `/calendar` пока возвращает `<div>Календарь — в разработке</div>`. Предназначена для планирования агротехнических операций по датам.

---

### 5.6 Виджеты

#### `widgets/navbar/index.jsx`

Sticky-шапка (`sticky top-0 z-50 bg-white shadow-sm`).

- **Логотип** — SVG-иконка + текст "AgroScope"
- **Навигация** — `NavLink` с активным состоянием (зелёный фон)
- **Пользователь** — имя + бейдж роли (Агроном / Гость) + кнопка выхода

Ссылки:

| Метка | Путь |
|---|---|
| Дашборд | `/dashboard` |
| Карта | `/map` |
| Документы | `/documents` |
| Календарь | `/calendar` |

---

#### `widgets/dashboard/MetricCard.jsx`

**Props:**

| Prop | Тип | Описание |
|---|---|---|
| `label` | string | Подпись карточки |
| `value` | string | Основное значение |
| `unit` | string | Единица измерения |
| `trend` | number \| null | % изменение (+ зелёный, - красный) |
| `icon` | ReactNode | SVG-иконка |

Тренд рендерится как `↑X% к прошлому году` (emerald) или `↓X%` (red). При `trend === null` блок тренда скрыт.

---

#### `widgets/dashboard/FieldsMiniMap.jsx`

Встроенная карта-превью на дашборде.

- Неинтерактивна: `scrollWheelZoom={false}`, `zoomControl={false}`, `dragging={false}`
- Высота 256px, скруглённые углы
- `FitBounds` подгоняет viewport под все поля при монтировании
- Полигон каждого поля залит цветом культуры (`fillOpacity: 0.4`)
- Легенда культур внутри карточки
- Кнопка "Открыть детальную карту" → `navigate("/map")`

**Важно — конвертация координат:**
GeoJSON хранит координаты как `[lng, lat]`, Leaflet ожидает `[lat, lng]`:
```js
coordinates[0].map(([lng, lat]) => [lat, lng])
```

---

#### `widgets/dashboard/WeatherWidget.jsx`

Блок текущей погоды и прогноза на 7 дней.

**Источник данных:** Open-Meteo API (бесплатно, без ключа).
**Координаты:** вычисляются как centroid из координат всех полей.

**Двухэтапная загрузка:**
1. Сначала загружаются поля (`fetchFields`) → вычисляется centroid
2. Затем по centroid запрашивается погода (`fetchWeather`)

**Отображаемые данные:**

*Текущая погода:*
- Температура (°C)
- Иконка + описание (WMO-код → текст)
- Скорость ветра (км/ч)
- Влажность (%)
- Осадки (мм)

*Прогноз (7 дней):*
- День недели + дата
- Иконка погоды
- Макс./мин. температура
- Полоска осадков (высота пропорциональна сумме мм, max 16px)

**Часовой пояс:** `Europe/Moscow`

---

#### `widgets/dashboard/CropPieChart.jsx`

Donut-диаграмма распределения культур. Реализована на **чистом SVG** (без сторонних библиотек).

**Props:**

| Prop | Тип | Описание |
|---|---|---|
| `data` | `{ crop, area, percentage }[]` | Данные из `/dashboard` |

**Техническая реализация:**

Каждый сегмент — `<circle>` с `strokeDasharray` + `strokeDashoffset`:
```
strokeDasharray  = "segLen circumference"
strokeDashoffset = -(cumulativeLen)
```
Группа повёрнута на `-90deg` чтобы первый сегмент начинался сверху.

**Интерактивность:**
- `onMouseEnter` / `onMouseLeave` на каждом `<circle>`
- В центре donut отображается: при ховере — процент культуры, иначе — общая площадь
- Цвета из `getCropColor(cropName)`

**Легенда под диаграммой:**
- Цветной квадрат + название культуры + площадь га + процент

---

### 5.7 Shared-слой

#### `shared/api/client.ts`

Универсальный HTTP-клиент на основе `fetch`:

```ts
apiClient.get<T>(path): Promise<T>
apiClient.post<T>(path, body): Promise<T>
apiClient.put<T>(path, body): Promise<T>
apiClient.delete<T>(path): Promise<T>
```

Базовый URL берётся из `shared/config/index.ts` → `API_URL`.
При статусе не-2xx выбрасывает `ApiError` с status/code/message/details. `requestJson<T>(path, options)` сохраняет форму успешного JSON, `requestBlob(path, options)` возвращает Blob. Только успешные JSON mutations увеличивают общую dataRevision; ошибки её не меняют. Документы используют те же HTTP helpers и свой demo-сервис.

В demo-режиме (`REACT_APP_DEMO=true`) клиент не выполняет HTTP-запросы к
Express API. Вместо этого `shared/api/client.ts` передает JSON-запросы в
`src/shared/demo/api.ts`, который повторяет контракты `/fields`, `/operations`,
`/dashboard`, `/reports` и `/recommendations`. Создание операций, перенос задач,
смена статуса и редактирование полей сохраняются в `localStorage`.

Погода в demo-режиме также формируется локально в `shared/api/weather.ts`, чтобы
публичная защита не зависела от доступности внешнего Open-Meteo API.

Для `/documents` используется отдельный demo-сервис
`src/shared/demo/documents.ts`: три стартовых DOCX-шаблона подгружаются из
`public/demo-document-templates/`, пользовательские шаблоны валидируются и
сохраняются в `localStorage`, а генерация выполняется в браузере через
`docxtemplater` и `pizzip`.

---

#### `shared/api/dashboard.ts`

```ts
interface DashboardData {
  totalArea: number;
  areaTrend: number | null; // backend C06 и общий frontend DTO C07
  seasonHarvest: number;
  hasSeasonHarvestData: boolean;
  activeFields: number;
  harvestForecast: number;
  harvestTrend: number | null;
  completedOpsPercent: number;
  completedOps: number;
  totalOps: number;
  cropsDistribution: { crop: string; area: number; percentage: number }[];
  recentOperations: { id, fieldId, fieldName, date, type, status }[];
  yieldByYear: { year: number; totalGross: number }[];
}

fetchDashboard(seasonId?: string): Promise<DashboardData>
```

---

#### `shared/api/fields.ts`

```ts
fetchFields(seasonId?: string): Promise<Field[]>
```

---

#### `shared/api/weather.ts`

Запрашивает Open-Meteo API. Параметры: `lat`, `lng`, `days = 7`.

```ts
interface CurrentWeather {
  temperature: number;      // °C
  weatherCode: number;      // WMO
  windSpeed: number;        // км/ч
  humidity: number;         // %
  precipitation: number;    // мм
}

interface DailyForecast {
  date: string;             // "2026-03-13"
  weatherCode: number;
  tempMax: number;
  tempMin: number;
  precipitationSum: number;
  windSpeedMax: number;
}

interface WeatherData {
  current: CurrentWeather;
  daily: DailyForecast[];
}

fetchWeather(lat, lng, days?): Promise<WeatherData>
```

---

#### `shared/config/crops.ts`

Единый источник правды для цветов культур. Используется на карте, в мини-карте и в диаграмме.

```ts
getCropColor(cropName: string): string
```

---

#### `shared/lib/useFetch.ts`

```ts
interface FetchState<T> {
  data: T | null;
  loading: boolean;
  error: string | null;
}

function useFetch<T>(fetcher: () => Promise<T>): FetchState<T>
```

Внутри использует флаг `cancelled` для предотвращения обновления состояния после размонтирования компонента.

---

#### `shared/lib/weatherCodes.ts`

Маппинг WMO-кодов погоды → `{ label: string, icon: string }`.

```ts
getWeatherInfo(code: number): { label: string; icon: string }
formatWeekday(dateStr: string): string   // "2026-03-13" → "Чт"
formatShortDate(dateStr: string): string // "2026-03-13" → "13 мар"
```

---

#### `shared/ui-kit`

**Button** (`button/index.tsx`):

| Prop | Варианты |
|---|---|
| `variant` | `primary` (зелёный фон, белый текст), `secondary` |
| `size` | `md` (h-8 px-4) |

**Input** (`input/index.tsx`):
- `variant: "primary"` — border-gray-300, focus ring-2 зелёный
- Принимает все стандартные HTMLInputElement props

**Select** (`select/index.tsx`):
- Кастомный listbox на button/popover вместо нативных `<select>/<option>`
- Единый стиль: rounded-lg, серый border, зелёный focus/selected state
- Принимает `value`, `options: { value, label, disabled? }[]`, `onChange`

**Checkbox** (`checkbox/index.tsx`):
- Визуально кастомный чекбокс с сохранением скрытого нативного `input type="checkbox"` для доступности
- Использует зелёный checked state и общий focus ring приложения

---

### 5.8 Entities — типы данных

#### `entities/field/types.ts`

```ts
export interface FieldCoordinates {
  type: "Polygon";
  coordinates: [number, number][][];
}

export interface CurrentCrop {
  id: string;
  name: string;
}

export interface Field {
  id: string;
  name: string;
  area: number;          // га
  cadastralNumber: string | null;
  seasonId: string | null;
  planting: import("../planting/types").Planting | null;
  currentCrop: CurrentCrop | null;
  coordinates: FieldCoordinates | null;
}

export interface FieldDetail extends Field {
  operations: import("../operation/types").Operation[];
  harvests: import("../harvest/types").Harvest[];
}
```

#### `entities/season/types.ts`

```ts
export interface Season {
  id: string;
  name: string;
  dateStart: string;
  dateEnd: string;
}
```

#### `entities/planting/types.ts`

```ts
export interface Planting {
  id: string;
  fieldId: string;
  seasonId: string;
  cropId: string;
  area: number;
  plannedYield: number | null;
}
```

#### `entities/crop/types.ts`

```ts
export interface Crop {
  id: string;
  name: string;
  code: string;
  vegetationPeriod: number;
  plannedYield: number | null;
}
```

#### `entities/operation/types.ts`

```ts
import type { Field } from "../field/types";
import type { Crop } from "../crop/types";
import type { Equipment } from "../equipment/types";
export type OperationType =
  | "Посев"
  | "Обработка"
  | "Уборка"
  | "ВнесениеУдобрений";
export type OperationStatus = "План" | "Факт";
export type CalendarStatus = "Запланировано" | "В процессе" | "Выполнено";
export interface Operation {
  id: string;
  plantingId: string;
  seasonId: string;
  fieldId: string;
  cropId: string;
  type: OperationType;
  status: OperationStatus;
  calendarStatus: CalendarStatus;
  plannedDate: string;
  date: string;
  plannedTimeStart: string | null;
  plannedTimeEnd: string | null;
  actualDate: string | null;
  actualTimeStart: string | null;
  actualTimeEnd: string | null;
  timeStart: string | null;
  timeEnd: string | null;
  description: string | null;
  equipmentIds: string[];
  equipmentList: Equipment[];
  equipmentId: string | null;
  equipment: Equipment | null;
  field: Field;
  crop: Crop;
}
```

#### `entities/harvest/types.ts`

```ts
export interface Harvest {
  id: string;
  plantingId: string;
  seasonId: string;
  harvestedArea: number; // га
  field: import("../field/types").Field;
  crop: import("../crop/types").Crop;
  fieldId: string;
  date: string;               // ISO date (дата уборки)
  cropId: string;
  grossHarvest: number;       // т (валовый сбор)
  yield: number;              // ц/га (урожайность)
  grainQuality: string | null;
}
```

#### `entities/equipment/types.ts`

```ts
export interface Equipment {
  id: string;
  name: string;
  type: string;
  model: string;
  regNumber: string | null;
}
```

`CalendarOperation` является alias `Operation`. Ответы содержат обязательные nullable-поля;
создание операции принимает совместимый legacy input (fieldId/date) либо новый (plantingId/plannedDate).
C07 добавляет обязательные DTO и null guards; C08 обновляет сезонные экраны и neutral/unplanted-состояния.

---

## 6. Бэкенд

### 6.1 Точка входа и middleware

**Файлы:** `backend/src/app.js`, `backend/src/index.js`

- **Порт:** `process.env.PORT ?? 3001`
- **App factory:** `createApp({ db })` собирает приложение без `listen`, сохраняет переданную БД в `app.locals.db` для обработчиков.
- **Middleware:** `cors()`, `express.json({ limit: '15mb' })`, общий JSON error handler.
- **Health check:** `GET /health` → `{ status: 'ok' }`
- **Database check:** `GET /health/db` выполняет `SELECT 1`; при недоступной БД возвращает 503 `{ ok:false, error:{ code:'DATABASE_UNAVAILABLE', message:'База данных недоступна' } }`.
- `index.js` создаёт pool и HTTP-сервер. `SIGINT`/`SIGTERM` закрывают сначала HTTP, затем pool.

```
Маршруты:
  /fields      → fieldsRouter
  /crops       → cropsRouter
  /seasons     → seasonsRouter
  /plantings   → plantingsRouter
  /equipment   → equipmentRouter
  /operation-types → operationTypesRouter
  /operations  → operationsRouter
  /harvests    → harvestsRouter
  /dashboard   → dashboardRouter
```

---

### 6.2 Маршруты (routes)

| Файл | Метод | Путь | Контроллер |
|---|---|---|---|
| `routes/fields.js` | GET | `/fields` | `fieldsController.getAll` |
| `routes/fields.js` | GET | `/fields/catalog` | `fieldsController.catalog` (до `/:id`) |
| `routes/fields.js` | GET | `/fields/:id` | `fieldsController.getById` |
| `routes/fields.js` | POST / PUT / DELETE | `/fields`, `/fields/:id` | `create/update/remove` |
| `routes/crops.js`, `seasons.js`, `plantings.js`, `equipment.js` | GET / POST / PUT / DELETE | `/crops`, `/seasons`, `/plantings`, `/equipment`; detail `/:id` | соответствующий CRUD controller |
| `routes/operationTypes.js` | GET | `/operation-types` | фиксированные `{code,name}` |
| `routes/operations.js` | GET | `/operations` | `operationsController.getAll` |
| `routes/operations.js` | GET | `/operations/:id` | `operationsController.getById` |
| `routes/operations.js` | POST / PUT / DELETE | `/operations`, `/operations/:id` | `create/update/remove` |
| `routes/operations.js` | PATCH | `/operations/:id/reschedule`, `/operations/:id/status` | `reschedule/patchStatus` |
| `routes/harvests.js` | GET | `/harvests`, `/harvests/:id` | `getAll/getById` |
| `routes/harvests.js` | POST / PUT / DELETE | `/harvests`, `/harvests/:id` | `create/update/remove` |
| `routes/dashboard.js` | GET | `/dashboard` | `dashboardController.getSummary` |

---

### 6.3 Контроллеры

#### `fieldsController.js`

Тонкий HTTP-адаптер вызывает `createFieldsService({db})`. Services открывают
предметные записи в SERIALIZABLE, включая возврат DTO, с максимум тремя попытками
полного callback. Репозитории получают тот же client первым аргументом; значения
передаются параметрами SQL. Предметные правила C03 не дублируются и не отключаются.

**getAll** — все физические поля с проекцией выбранного сезона. **getById** —
та же проекция плюс `operations` и `harvests` только выбранного посева, из одного
REPEATABLE READ READ ONLY snapshot. Операционные DTO сохраняют status «Факт» для
«В процессе», но завершение определяется только calendarStatus «Выполнено».
`grossHarvest` — тонны, `yield = gross_t × 10 / harvested_area`, числовой DTO.

`FieldDto` сохраняет id/name/area/cadastralNumber/coordinates и добавляет
`seasonId`, `planting`, `currentCrop`; последние два равны null без посева.
`/fields/catalog` возвращает только физические атрибуты, без сезонных связей.
POST создаёт новый строковый UUID; PUT остаётся partial patch.
Отсутствующая запись — стандартный JSON 404 `NOT_FOUND`.

`operationsPresenter`/`harvestsPresenter` используются карточкой поля и standalone
SQL endpoints операций/сборов: обе выборки возвращают одну каноническую проекцию.

---

#### `operationsController.js`

**getAll** — поддерживает query-параметры:
- `?fieldId=X` — фильтр по полю
- `?type=Посев` — фильтр по типу
- `?status=Факт` — фильтр по статусу

Контроллер вызывает `createOperationsService({db})`; данные и связанные
`field`, `crop`, `equipmentList` выбираются из PostgreSQL. Дополнительные фильтры:
`seasonId`, `plantingId`, `calendarStatus`; сезон по умолчанию — максимум dateEnd/id ASC.
`create/update/remove` и существующие PATCH используют SQL-сервис; операция и
замена назначений выполняются одним SERIALIZABLE client с rollback/retry.

**getById** — возвращает обогащённую операцию или `404`.

---

#### `harvestsController.js`

Контроллер вызывает `createHarvestsService({db})`. **getAll** принимает
`seasonId`, `fieldId`, `plantingId`; **getById** возвращает SQL DTO или 404.
POST вызывает `core.register_harvest` и перечитывает результат на том же client;
PUT — частичный, смена plantingId запрещена с 422; DELETE сохраняет SQL-правила C03.
Масса хранится в тоннах, урожайность вычисляется как `gross_t × 10 / harvested_area`.

---

#### `dashboardController.js`

**getSummary** — главный агрегирующий эндпоинт. Вычисляет:

| Поле | Логика |
|---|---|
| `totalArea` | Сумма `field.area` по всем полям |
| `areaTrend` | `null`: подтверждённого прироста площади нет |
| `activeFields` | Число физических полей с посевом выбранного сезона |
| `cropsDistribution` | Площадь посевов по культуре; остаток физических площадей — «Не засеяно» |
| `recentOperations` | Последние 5 по дате убыв., с `fieldName` |
| `yieldByYear` | История сборов до выбранного сезона включительно, year — год окончания сезона |
| `harvestForecast` | Последний известный сбор этой истории; legacy-ключ, без прогнозной модели |
| `seasonHarvest` / `hasSeasonHarvestData` | Сумма тонн выбранного сезона / наличие хотя бы одной записи сбора |
| `harvestTrend` | `(lastYear - prevYear) / prevYear * 100`; без предыдущего ненулевого сбора — null |
| `completedOps` | Только `calendarStatus === 'Выполнено'` выбранного сезона |
| `completedOpsPercent` | `(completedOps / totalOps) * 100`; без операций — 0 |

---

### 6.4 Слой данных (data)

C01 подготовил pool, транзакции и SQL runner; C02 — десять таблиц `core` и seed; C03 — межтабличные правила и аудит; C04 — SQL CRUD полей/культур/сезонов/посевов/техники; C05 — SQL CRUD операций, назначений техники и сборов. C06 переводит dashboard/reports/recommendations и данные DOCX на PostgreSQL, с одним REPEATABLE READ READ ONLY snapshot на запрос; только template metadata и статические реквизиты предприятия сохраняют прежнее хранение. Полная миграция приложения ещё не завершена. Массивы сохраняются как источник seed; отдельный frontend demo-набор в этот перенос не входит.

#### `data/fields.js` — Поля

| ID | Название | Площадь | Культура | Координаты |
|---|---|---|---|---|
| field1 | Поле №1 | 120.5 га | Пшеница озимая | 46.26°N, 39.51–39.54°E |
| field2 | Поле №2 | 85.0 га | Подсолнечник | 46.26–46.27°N, 39.52°E |
| field3 | Поле №3 | 95.0 га | Кукуруза | 46.24–46.26°N, 39.50–39.53°E |

Координаты — реальные, взяты с geojson.io / pkk.rosreestr.gov.ru.
Формат: GeoJSON Polygon `{ type: "Polygon", coordinates: [[[lng, lat], ...]] }`.

#### `data/crops.js` — Культуры

| ID | Название | Вегетация | Норм. урожай |
|---|---|---|---|
| crp1 | Пшеница озимая | 270 дн. | 48 ц/га |
| crp2 | Подсолнечник | 120 дн. | 28 ц/га |
| crp3 | Кукуруза | 150 дн. | 65 ц/га |
| crp4 | Ячмень яровой | 90 дн. | 38 ц/га |

#### `data/operations.js` — Операции (13 записей)

Охватывают 3 поля, типы: `Посев`, `Обработка`, `Уборка`, `ВнесениеУдобрений`.
Legacy status: `Факт` для начатых/выполненных и `План` для запланированных. Завершение определяется только `calendarStatus === "Выполнено"`.

#### `data/harvests.js` — Урожаи (10 записей, 2022–2025)

Исторические данные по полям 1–3. Содержат: год, культуру, `yieldPerHa` (ц/га), `totalGross` (т), класс (для зерновых).

#### `data/equipment.js` — Техника (5 единиц)

| ID | Наименование | Тип | Модель |
|---|---|---|---|
| eq1 | Кировец К-744 | Трактор | К-744Р3 |
| eq2 | Ростсельмаш Torum | Комбайн | Torum 785 |
| eq3 | Amazone UX | Опрыскиватель | UX 11200 |
| eq4 | Lemken Diamant | Плуг | Diamant 11 |
| eq5 | John Deere 8R | Трактор | 8R 410 |

---

## 7. API — справочник эндпоинтов

Базовый URL: `http://localhost:3001`

### GET /health
```json
{ "status": "ok" }
```

### GET /fields
Принимает `seasonId`; возвращает все физические поля с координатами и сезонными `planting/currentCrop` (nullable). Без ID выбирается сезон с максимальным dateEnd, tie — id ASC; при отсутствии сезонов список пуст. Явный отсутствующий сезон — 404.

### GET /fields/:id
Принимает `seasonId`; возвращает поле и только операции/урожаи выбранного посева. Без посева `currentCrop:null`, `planting:null`, пустые operations/harvests. `404` если поле или явно выбранный сезон отсутствует.

### CRUD `/fields`, `/crops`, `/seasons`, `/plantings`, `/equipment` (C04)

GET list/detail возвращает старый JSON без success-envelope. POST → 201, PUT `/:id`
частично меняет указанные атрибуты → 200, DELETE `/:id` → 200 `{deleted:true}`.
GET `/fields/catalog` возвращает физические поля независимо от `seasonId`.
GET `/plantings` принимает `seasonId` и необязательный `fieldId`.
GET `/operation-types` возвращает четыре существующих кода: Посев, Обработка,
Уборка, ВнесениеУдобрений; изменение каталога HTTP не предоставляется.

| POST entity | Входные поля (nullable/optional отмечены) |
|---|---|
| fields | name, area; cadastralNumber?, coordinates? (Polygon или null) |
| crops | name, code, vegetationPeriod; plannedYield? nullable |
| seasons | name, dateStart, dateEnd (YYYY-MM-DD, включая сезоны через Новый год) |
| plantings | fieldId, seasonId, cropId, area; plannedYield? nullable |
| equipment | name, type, model; regNumber? nullable |

HTTP требует конечные number для десятичных значений и integer для
vegetationPeriod; неизвестные ключи/неверный JSON → 400. PUT посева допускает
area/plannedYield/cropId; fieldId/seasonId можно повторить без изменения, смена →422.
SQL защищает историю/площади/диапазон сезона; исправление сезона не передвигает
связанные операции каскадом. FK защищают удаление используемых сущностей.

Ошибки: `{ok:false,error:{code,message,details?}}`.

| Ситуация | HTTP / code |
|---|---|
| DTO/JSON/фильтр или numeric overflow 22003 после округления | 400 INVALID_REQUEST |
| Запись или явный сезон отсутствует | 404 NOT_FOUND |
| UNIQUE 23505 / FK 23503 | 409 CONFLICT |
| CHECK/SQL domain 23514 | 422 VALIDATION_ERROR |
| 40001/40P01 после максимум трёх попыток | 409 CONCURRENT_CHANGE |
| Подключение к БД потеряно | 503 DATABASE_UNAVAILABLE |
| Непредвиденная ошибка | 500 INTERNAL_SERVER_ERROR, общее сообщение |

Документы сохраняют собственный существующий success/error-envelope.

Внутренний XML-контракт core-сервисов (X01 — формат, X02 — транзакционный обмен и HTTP ниже):
`createInTransaction(client,inputWithId)`/`getStoredInTransaction(client,id)`
возвращают camelCase physical stored-record без enriched DTO; NUMERIC остаётся
точной строкой PostgreSQL с четырьмя знаками, DATE — `YYYY-MM-DD`. Внутренний create
принимает decimal-строки и явный ID без float roundtrip; HTTP отдельно создаёт UUID
и DTO внутри той же SERIALIZABLE транзакции. XML-методы не открывают свою транзакцию.

### CRUD `/operations` (C05)

GET list/detail, POST 201, partial PUT и DELETE; PATCH `/:id/reschedule` принимает
`{date,timeStart?,timeEnd?}` и меняет только план; PATCH `/:id/status` принимает
`{calendarStatus,actualDate?,actualTimeStart?,actualTimeEnd?}`. Завершение без
фактической даты даёт 422. Списки фильтруются по `seasonId`, `fieldId`, `plantingId`,
`type`, `status`, `calendarStatus`; отсутствующий явный seasonId даёт 404.

Новый POST: `{plantingId,type,plannedDate,plannedTimeStart?,plannedTimeEnd?,calendarStatus?,actualDate?,actualTimeStart?,actualTimeEnd?,equipmentIds?,description?}`.
Legacy `{fieldId,cropId?,type,date,timeStart?,timeEnd?}` разрешён только для
совпадающего посева сезона по умолчанию; несовпадение даёт 422. Тип ограничен
четырьмя кодами, неизвестный тип/ключ/дубли equipmentIds — 400.

DTO хранит оба набора дат/времени. Совместимые `date/timeStart/timeEnd` показывают
целиком фактический набор для начатой/выполненной работы с actualDate, иначе план.
`status` вычисляется из calendarStatus; «Факт» не означает завершение. Полные
`equipmentIds/equipmentList` отсортированы по ID; scalar `equipmentId/equipment`
заполнены только при одном назначении, иначе null. SQL-аудит переживает DELETE.

### CRUD `/harvests` (C05)

GET list/detail, POST 201, partial PUT, DELETE. Фильтры списка: `seasonId`,
`fieldId`, `plantingId`; выбор сезона такой же, как у операций. POST принимает
`{plantingId,date,grossHarvest,harvestedArea,grainQuality?}`. DTO содержит посев,
сезон, поле, культуру и вычисленную `yield`; публичные числа — конечные number.
Смена plantingId существующей записи запрещена с 422, включая отсутствующий ID.
Пропущенные атрибуты PUT сохраняются, явный null очищает grainQuality.

Обе фабрики сервисов предоставляют `createInTransaction(client,inputWithId)` и
`getStoredInTransaction(client,id)` для последующего XML: caller ID и client,
без вложенной транзакции; физические camelCase данные, точные decimal-строки сбора
и ISO DATE. Недоступная БД даёт 503, перехода на массивы нет. C06 consumers также
читают PostgreSQL; C07 добавляет сезонный demo CRUD и DTO; C08 подключает общий сезон к существующим экранам.

### GET /dashboard
Принимает seasonId, по умолчанию — максимальный dateEnd/id ASC. Физическая площадь
не зависит от наличия посевов. При `hasSeasonHarvestData=false` интерфейс показывает «Нет данных по урожаю»; `true` и `seasonHarvest=0` — зарегистрированный ноль.
Подпись legacy `harvestForecast` в C08 — «Последний известный сбор».
Возвращает агрегированные метрики для дашборда:
```jsonc
{
  "totalArea": 300.5,
  "areaTrend": null,
  "activeFields": 3,
  "seasonHarvest": 0,
  "hasSeasonHarvestData": false,
  "harvestForecast": 201.9,    // т, последний известный исторический сбор
  "harvestTrend": -5.2,        // % к предыдущему году
  "completedOps": 9,
  "completedOpsPercent": 69.2,
  "totalOps": 13,
  "cropsDistribution": [
    { "crop": "Пшеница озимая", "area": 120.5, "percentage": 40.1 },
    ...
  ],
  "recentOperations": [...],   // последние 5
  "yieldByYear": [
    { "year": 2022, "totalGross": 168.2 },
    ...
  ]
}
```

### GET /reports и GET /recommendations (C06)

Оба принимают seasonId и читают SQL через переданный db; явный отсутствующий сезон
даёт 404, без сезонов возвращаются пустые сезонные данные. Отчёты сохраняют scope,
fieldId и dateFrom/dateTo, считают завершёнными только «Выполнено» и показывают
историческую культуру посева. Средняя урожайность поля взвешенная:
`SUM(gross_t) × 10 / SUM(harvested_area)`; отсутствие строк не подменяется нулём.
Рекомендации сохраняют прежние лимиты/приоритеты: плановая просрочка, начатые работы,
отсутствие плана, ближайшие работы. Сегодня определяется по Москве, возраст начатой
работы — по actualDate при наличии. Завершённому сезону не выдаются upcoming/no_plan;
погодный блок остаётся текущим.

### GET /documents/templates
Возвращает список загруженных DOCX-шаблонов и справочник типов:
```jsonc
{
  "ok": true,
  "data": {
    "templates": [
      {
        "id": "tpl1",
        "name": "Реестр выполненных работ",
        "type": "registry_document",
        "supportedModes": ["by_day", "by_period"],
        "availableTokens": [{ "token": "document_date", "description": "...", "section": "common" }],
        "detectedTokens": ["document_date", "items_start", "item_field_name", "items_end"],
        "unknownTokens": [],
        "validationErrors": [],
        "isValid": true,
        "hasItemsBlock": true
      }
    ],
    "templateTypes": ["single_document", "registry_document"],
    "tokenCatalogByType": {
      "single_document": [{ "token": "operation_id", "description": "...", "section": "singleOnly" }],
      "registry_document": [{ "token": "item_field_name", "description": "...", "section": "registryOnly" }]
    }
  }
}
```

### POST /documents/templates
Принимает JSON с base64-содержимым DOCX:
```jsonc
{
  "name": "Акт по операции",
  "type": "single_document",
  "templateFileName": "akt.docx",
  "templateContentBase64": "<base64>"
}
```
Сохраняет файл в `uploads/templates`, а метаданные держит в памяти процесса.

### DELETE /documents/templates/:templateId
Удаляет шаблон и его файл с диска.

### POST /documents/generate
Генерирует и сразу возвращает готовый `.docx`.

Режимы:
- `single_document` → `{ templateId, mode: "by_operation", operationId, seasonId? }`
- `registry_document` → `{ templateId, mode: "by_day", date, fieldId?, seasonId? }`
- `registry_document` → `{ templateId, mode: "by_period", dateFrom, dateTo, fieldId?, seasonId? }`

Данные разрешаются асинхронно в одной read-only транзакции: controller передаёт
`app.locals.db` в `generateDocument(payload,{db})`, тот ожидает
`resolveDocumentData({db,...})` до рендера. Registry использует явный/последний сезон,
дату/диапазон и поле совместно. Single остаётся доступным по operationId без
сезонного ограничения, если seasonId не передан; явный сезон проверяется.
Токены техники single/registry объединяют полный отсортированный по ID список через
`; `, сохраняя одну строку на операцию. Заголовки скачивания и хранение шаблонов прежние.

Важно:
- для реестров в первой итерации берутся только операции со статусом `calendarStatus === "Выполнено"`;
- шаблоны используют квадратные маркеры вида `[document_date]`;
- повторяемый блок реестра задаётся через `[items_start]...[items_end]`, а при рендере преобразуется в loop-формат `docxtemplater`.
- UI-шпаргалка по маркерам больше не хардкодится на фронтенде, а строится из backend-каталога `tokenCatalogByType`.

### Готовые шаблоны в репозитории

В папке `docs/document-templates/` лежат стартовые DOCX-шаблоны для КФХ:

- внутренний акт выполнения полевой операции;
- ежедневный реестр выполненных полевых работ;
- реестр выполненных работ за период.

Эти же файлы продублированы в `public/demo-document-templates/`, чтобы demo-сборка
для GitHub Pages сразу показывала три валидных шаблона в разделе `Документы`
без ручной загрузки. Пользовательские шаблоны в demo-режиме продолжают храниться
локально в браузере.

---

## 8. Внешние API

### Open-Meteo

Используется в `shared/api/weather.ts` и `widgets/dashboard/WeatherWidget.jsx`.

- **URL:** `https://api.open-meteo.com/v1/forecast`
- **Ключ API:** не требуется
- **Запрашиваемые параметры:**
  - `current`: temperature_2m, weather_code, wind_speed_10m, relative_humidity_2m, precipitation
  - `daily`: weather_code, temperature_2m_max, temperature_2m_min, precipitation_sum, wind_speed_10m_max
- **Часовой пояс:** `Europe/Moscow`
- **Горизонт прогноза:** 7 дней (после первого дня — сегодня пропускается)

---

## 9. Цветовая схема культур

Единый источник: `src/shared/config/crops.ts`

| Культура | HEX | Tailwind-аналог |
|---|---|---|
| Пшеница озимая | `#eab308` | yellow-500 |
| Подсолнечник | `#f97316` | orange-500 |
| Кукуруза | `#22c55e` | green-500 |
| Ячмень яровой | `#a78bfa` | violet-400 |
| (прочие) | `#94a3b8` | slate-400 |

Используется в: `FieldsMiniMap`, `MapPage`, `CropPieChart`.

---

## 10. Запуск проекта

### Бэкенд

Требуются Node.js 22 и PostgreSQL 17. Команды ниже выполняются из корня проекта:

```bash
npm --prefix backend ci
cp backend/.env.example backend/.env.local
docker compose -f compose.db.yml up -d --wait db db-test
npm --prefix backend run db:migrate
npm --prefix backend start
# Сервер запустится на http://localhost:3001
```

`backend/.env.local` не коммитится; Node читает его через `--env-file-if-exists`.
`DATABASE_URL` указывает на `agro_manager`, `TEST_DATABASE_URL` — исключительно на
отдельную `agro_manager_test`. Compose использует порты 5432/5433 на loopback;
`DB_PORT` и `TEST_DB_PORT` меняют их, а URL в `.env.local` нужно изменить соответственно.
`POSTGRES_PASSWORD` задаётся в окружении Compose; учебный пароль из примера
предназначен только для локального запуска. У `db` постоянный volume, у `db-test`
непостоянный `tmpfs`. При наличии нативной PostgreSQL 17 можно использовать её,
создав две отдельные БД и указав соответствующие URL.

Проверено 18.10.2026: нативная PostgreSQL **17.11** на `127.0.0.1:55432`,
реальные SQL/HTTP-тесты и `docker compose config --quiet`.
На18.10 запуск контейнеров был BLOCKED: Docker Desktop не смог открыть
существующий root-owned `Docker.raw`; права не менялись. Это исторический статус.
D01 19.10 подтвердила actual Docker runtime17.11: backend173/PG7/SQL24 PASS,
подробности и cleanup ниже.
Registry-проверка `docker buildx imagetools inspect postgres:17` без daemon
вернула PostgreSQL 17.11 и image-index digest
`sha256:2d2b8998d31037bf721cfdf764d76ba74171b4fab3431b7f72c27c56ddbdf9e3`.
Compose db/db-test закреплены на `postgres:17@sha256:2d2b8998d31037bf721cfdf764d76ba74171b4fab3431b7f72c27c56ddbdf9e3`. На финальном исправлении digest повторно проверен через buildx: manifest содержит аннотации17.11 и linux/arm64. Это выбор образа, а не доказательство Docker runtime.

### Учебное заполнение C02

После миграции в пустой основной БД выполните:

```bash
npm --prefix backend run db:seed
```

`backend/db/seeds/legacy-manifest.json` явно связывает каждую исходную операцию
и сбор с сезоном/посевом. Загружаются 10 полей, 2 культуры, 5 сезонов 2022–2026,
50 посевов, 7 единиц техники, 50 операций и назначений, 40 сборов. Четыре типа
работ созданы самой миграцией. Исторический план урожайности — `null`; для 2026
сохранена копия справочного плана. Убранная площадь реконструирована как полная
площадь legacy-поля. Масса сохраняется в тоннах без умножения; исходная урожайность
служит только сверкой, новое значение вычисляется из массы и убранной площади.
CLI печатает counts и 40 строк сверки. Повторный запуск отказывает с
`SEED_NOT_EMPTY`, не удаляя данные. Все предметные таблицы должны быть пустыми,
исключение — фиксированный `operation_types`.

`seedLegacy(client,manifest)` вызывается внутри `db.withTransaction` с
`SERIALIZABLE`; он проверяет manifest до записи, затем блокирует таблицы в
постоянном порядке, проверяет пустоту и вставляет параметры на одном client.
После C03 новый seed также создаёт 100 событий аудита: 50 INSERT операций и
50 UPDATE назначений. Применение C03 к уже заполненной БД не создаёт задним числом
историю. Отчёт: `docs/coursework/database/report.md`.

### Правила целостности и аудит C03

Миграции `002_core_rules.sql` и `003_operation_audit.sql` применены к локальной
основной PostgreSQL 17.11 без повторного seed: все исходные строки сохранены.
Правила действуют при прямом SQL и при вызове процедуры:

```sql
CALL core.register_harvest('harvest-id', 'planting-id', DATE '2026-06-01', 10, 2, NULL);
```

Процедура не открывает и не завершает транзакцию. Параметры: текстовые ID,
дата, масса в тоннах, убранная площадь в гектарах, качество. Площадь положительна,
масса неотрицательна; `NaN` запрещён. Сумма площадей сборов не превышает посев,
посев — поле. Даты сбора, плана и факта операции входят в явный сезон посева.
Уменьшение площади поля/посева и диапазона сезона проверяет существующую историю.
Поле/сезон посева неизменяемы; культура меняется только до операций и сборов.
Привязка существующего сбора к другому посеву запрещена. Сезоны могут пересекаться,
одно поле имеет отдельные посевы в разных сезонах. Занятость техники не ограничена.

Записи сервисов должны выполняться в `SERIALIZABLE` через `db.withTransaction`.
Дочерние записи обновляют версии родительских строк в порядке сезон → поле → посев,
не меняя значения столбцов; новые технические столбцы не добавлены. VOLATILE guards
проверяют агрегаты после блокировки. При прямом READ COMMITTED нарушение даёт
23514; старый снимок REPEATABLE READ/SERIALIZABLE может дать 40001. UPDATE/DELETE
уже блокируют собственную строку до row-trigger, поэтому конкурирующие прямые
команды могут получить 40P01; приложение повторяет весь callback до трёх попыток.
Отсутствующий родитель сохраняет 23503. Это консервативная сериализация записей
одного сезона; нагрузочная производительность пока не проверена.

`core.operation_audit` сохраняет INSERT/UPDATE/DELETE, контекст посева, поля,
сезона, культуры и полные снимки техники. Назначения и снятие техники создают
UPDATE; перенос назначения — события для обеих операций. DELETE снимает снимок
до каскада, затем каскад не создаёт ложный UPDATE. Пропущенный дубликат
`ON CONFLICT DO NOTHING` не создаёт событие. Откат удаляет и события аудита.
Один пользовательский шаг может дать несколько SQL-событий; личность автора
из demo-auth не выводится. HTTP-маршруты переведены на SQL в C04–C06; раздел C03 описывает слой ограничений.

### Миграции и backend-тесты

`npm --prefix backend run db:migrate` читает SQL из `backend/db/migrations`
в порядке имён (`001_core.sql`, ...). Реестр —
`public.schema_migrations(version,checksum,applied_at)`; `001_core.sql` создаёт
десять таблиц `core` и четыре фиксированных типа работ. Каждая новая миграция
и её запись реестра выполняются в одной транзакции; advisory lock сериализует
runner. SHA-256 предотвращает повторное выполнение изменённой миграции:
изменение уже выполненного файла требует новой миграции. SQL-файлы не должны
содержать собственные `BEGIN`/`COMMIT`.

```bash
npm --prefix backend test
npm --prefix backend test -- test/databaseInfrastructure.test.js
```

Runner исполняет файлы последовательно. Отсутствие тестовой БД даёт ошибку;
SQL-тесты не пропускаются. Helper `backend/test/helpers/testDatabase.js`
экспортирует `resetTestDatabase()`, `startTestApp({ db })`, `closeTestDatabase()`.
Reset проверяет `TEST_DATABASE_URL`, суффикс `_test`, запрет переопределения имени
БД и фактический `current_database()` до удаления принадлежащих приложению схем
`analytics`, `core`, `public`; затем создаёт `public` заново и применяет миграции. Он никогда не использует `DATABASE_URL`.
HTTP-helper возвращает `{url,close}`; закрытие pool выполняется отдельно в `after`.

`createDatabase(config)` из `backend/src/db/pool.js` возвращает
`{query,withTransaction,end,pool}`. SQL `date` возвращается строкой `YYYY-MM-DD`
через parser только этого pool (без глобального изменения `pg.types`); `numeric`
сохраняет стандартную точную строку. `pool.connect()` нужен для двух параллельных
клиентов в тестах и передачи одного client в `migrate(client,migrationDir)`.
`db.withTransaction(fn,{isolation,retries})` использует один client, гарантирует
rollback/release и повторяет весь callback только для `40001`/`40P01`.
`retries` — число повторов после первой попытки, по умолчанию 2; всего максимум
3 попытки. Допустимы `READ COMMITTED`, `REPEATABLE READ`, `SERIALIZABLE` и
`REPEATABLE READ READ ONLY`/`SERIALIZABLE READ ONLY`. Предметные записи последующих
этапов используют `SERIALIZABLE`, согласованные чтения — `REPEATABLE READ READ ONLY`.
В callback нельзя выполнять внешние побочные действия: при повторе они дублируются.

SQL-ошибки общего middleware: `23505`/`23503` →409, `23514` →422,
`40001`/`40P01` после повторов →409 `CONCURRENT_CHANGE`, потеря подключения →503,
непредвиденные ошибки →500 с общим сообщением. Existing success-ответы сохранены;
предметные старые контроллеры переходят на общую обработку в последующих этапах.

### Фронтенд

```bash
cd agro-manager
npm start
# Откроется http://localhost:3000
```

### Demo-сборка для GitHub Pages

```bash
cd agro-manager
npm run build:pages
```

Команда очищает папку `build` и собирает статическую версию с
`REACT_APP_DEMO=true`. В этом режиме сайт полностью работает без Express API:
API-ответы и DOCX-генерация выполняются на frontend-стороне, а стартовые
DOCX-шаблоны документов копируются из `public/demo-document-templates/`.

Публикация настроена через `.github/workflows/deploy-pages.yml`: при push в
`main` GitHub Actions выполняет `npm ci --legacy-peer-deps`, `npm run type-check`,
`npm run build:pages` и разворачивает папку `build` на GitHub Pages.

### Переменные окружения (опционально)

Создай `.env` в корне `agro-manager/`:
```
REACT_APP_API_URL=http://localhost:3001
```

По умолчанию это значение захардкожено в `shared/config/index.ts`.

---

### Сопровождение документации

После изменения архитектуры, правил разработки, запуска, структуры файлов или известных ограничений нужно обновлять оба файла:

- `AGENTS.md` — краткие правила для дальнейшей разработки и работы Codex
- `DOCUMENTATION.md` — подробная проектная документация

Для контроля добавлен версионируемый скрипт `scripts/git-hooks/post-commit`. Локальный hook `.git/hooks/post-commit` запускает этот скрипт после каждого коммита.

Hook проверяет список файлов в последнем коммите (`HEAD`). Если `AGENTS.md` или `DOCUMENTATION.md` не попали в коммит, он выводит предупреждение и команды:

```bash
git add AGENTS.md DOCUMENTATION.md
git commit --amend --no-edit
```

`post-commit` не отменяет уже созданный коммит, а сразу напоминает дополнить документацию и добавить изменения через `amend`.


## Автономное demo-хранилище C07

`src/shared/demo/storage.ts`: `readDemoSnapshot()` возвращает `{data,error,legacyBackup}`;
`mutateDemoSnapshot(fn)` выполняет синхронное изменение копии, проверяет весь набор
и сохраняет одним `localStorage.setItem("agro_demo_v2:database", ...)` (version 2).
В снимке сохраняются все семь редактируемых сущностей. При ошибке данные не сбрасываются.
Новые записи получают UUID v4 через Web Crypto (randomUUID либо getRandomValues);
старые ID сохраняются. Удаление и повторное создание не оживляет старый URL.

До переноса v1 сохраняется `agro_demo_v2:legacy_backup`. Одна исходная строка
скачивается через `exportLegacyBackup(): Blob` без изменений (включая `broken{`);
две строки сохраняются в JSON-объекте `{fields:<исходная строка>,operations:<исходная строка>}`.
Отсутствие legacy возвращает `legacyBackup:null`; JSON `null` является ошибкой данных.
Quota/повреждённый JSON/конфликт культур не подменяются seed и не стирают v1.
Пользовательские DOCX и скрытые стандартные шаблоны сохраняют прежние v1-ключи.

Seed demo независим от backend: 10 полей, 2 культуры, 4 единицы техники,
3 явных сезона (2024–2026), 30 посевов, 22 операции, 20 сборов.
Legacy currentCrop и операции относятся к известному сезону 2026 с интервалом
2025-09-01..2026-12-31: осенний посев 2025 относится к урожайному сезону 2026.
Дата пользовательской v1 операции вне этого интервала считается неоднозначной:
перенос останавливается с исходным backup, сезон по году даты не придумывается.
Исторические сборы привязаны отдельным явным demo-манифестом к сезонам 2024/2025.
Новые v2 сезоны пользователь задаёт явно. Историческая площадь сборов берётся из browser
fixtures; конфликт с уменьшенным полем останавливает перенос. demo h3 — field2,
подсолнечник, 261.8 т, 85 га; совпадающий backend ID не используется.

Domain-проверки повторяют предметные SQL-правила связей, уникальности, диапазонов
сезона, площади посева/сборов и неизменности истории. Уборочная масса хранится в
тоннах; yield вычисляется как масса × 10 / площадь, средняя урожайность — через
суммы массы и площади. Dashboard различает отсутствие сборов и зарегистрированный
ноль (`hasSeasonHarvestData`), учитывает только завершённые операции; reports
оставляет незасеянные поля с `crop:null`. Demo DOCX принимает seasonId, показывает
историческую культуру и все назначения техники через `; `, по одной строке на операцию.

Валидный снимок записывается атомарно. Проверка исходной строки/ревизии отвергает
наблюдаемые конкурентные изменения. Между вкладками у localStorage нет CAS/SQL
изоляции: при строго одновременных записях последняя запись может затереть другую.
Web Locks и асинхронная mutation API в C07 не добавлялись.

C08 подключает выбор сезона, явный refetch, сообщения об ошибках demo-storage и
скачивание исходного JSON без сброса. На границе C07/C08 полный CRUD UI и форма фактического завершения оставались C09; результаты реализации и браузерной проверки C09 приведены ниже.


## 14. Общий сезон и согласованные экраны (C08)

`SeasonSelector` находится в общем layout. `useSeasonStore` загружает каталог,
валидирует сохранённый `agro:selectedSeasonId`, иначе выбирает максимальный
`dateEnd` с `id ASC` при равенстве. Удаление сезона через API обновляет каталог;
удалённый ID не остаётся выбранным. При отсутствии сезонов сезонные запросы
не отправляются с неявным default.

`useSeasonData(fetcher, seasonId, dataRevision, requestKey?)` и обёртка
`useSelectedSeasonData` очищают старые данные немедленно на render при смене
сезона/revision/локального requestKey, отменяют применение поздних успехов и ошибок.
`reload()` обновляет тот же текущий запрос. Локальные фильтры отчёта и ID карточки
входят в requestKey. `useFetch` сохранён без изменения поведения.

Все сезонные экраны, уведомления, рекомендации и DOCX передают seasonId явно.
Общий fieldsCache удалён. Успешные mutations обновляют общую dataRevision,
после ошибки введённые значения и сообщение причины остаются в форме.
Карта тем же request counter защищена от смены поля, сезона и revision; detail
сбрасывается синхронно и загружается заново. Физическое поле без посева остаётся
на карте нейтральным, новая работа доступна только по plantingId выбранного сезона.
Погода использует физический каталог полей и текущий прогноз.

План поля охватывает явный сезон, включая переход года. Фактическая урожайность
равна суммарной массе × 10 / суммарной убранной площади, при отсутствии сборов
показывается «Нет данных». В dashboard отдельно показаны урожай выбранного сезона
(включая зарегистрированный ноль) и «Последний известный сбор». Reports допускают
crop=null. Завершение определяется calendarStatus, а отображаемые date/time
берутся целиком из согласованного DTO; перенос редактирует только planned-набор.

При storage error SeasonSelector показывает причину и доступную исходную копию;
отсутствие backup указано отдельно, автоматического reset нет. Скачивание
освобождает object URL. На границе C08 полные CRUD-формы, ввод actualDate и браузерная проверка оставались C09. Реализация описана ниже; проверки C08 сами по себе сквозной приёмкой не являются.


## 15. CRUD сезонного учёта и рабочая приёмка (C09)

Справочники `/reference-data` дают создание, просмотр, изменение и удаление сезонов,
культур и техники. Физическое поле создаётся на `/fields`; карточка поля изменяет
его реквизиты и границу, управляет единственным посевом выбранного сезона и сборами
урожая. Граница вводится понятными парами широты/долготы по строкам: контур
замыкается внутри формы, пустая строка разделяет внутренние контуры. Проверяются
числа, диапазоны и три разные вершины. При обычном изменении сохраняется исходная
геометрия (в том числе null и все внутренние кольца); создание требует Polygon.

Операция явно выбирает посев, плановую дату/время, описание и несколько единиц
техники. Журнал и карточка поля используют OperationsTable/OperationActions;
календарь использует те же действия. Перенос редактирует план. Завершение открывает
OperationCompletionForm с пустой фактической датой: её вводит пользователь,
подмена плановой датой отсутствует. Редактирование завершённой работы позволяет
исправить фактические дату/время. Отображение и повторная загрузка опираются на
серверный DTO; optimistic status-only изменения отсутствуют.

Узкие формы разделяют ProductionForm: role guard, ожидание записи, отображение
ошибки и сохранение введённых значений при отказе. Только agronomist видит действия
изменения; guest и manager читают справочники/карточки. Шаблоны DOCX изменяет
agronomist, чтение и генерация доступны вошедшим ролям. Существующая демонстрационная
сессия не является серверной системой авторизации. Серверные правила 409/422
сохраняют уникальность/ссылки/сезон/площадь и историческую культуру.

Несколько машин отображаются полным equipmentList в журнале, карточке, timeline,
календаре и выборе операции для DOCX. Одна операция остаётся одной строкой реестра.
При пустом каталоге сезонов предлагается создание первого сезона. Удалённый сезон
перестаёт быть выбранным. При повреждении v2 доступная сохранённая исходная копия
показывается даже при отсутствии старых v1-ключей; ошибка/повтор не сбрасывают данные
и пользовательские шаблоны.

### Локальные команды проверки

Нужны Node.js 22, зависимости из lockfile и доступный отдельный PostgreSQL `_test`.
Обычный runtime использует DATABASE_URL; тесты используют только TEST_DATABASE_URL.
`backend/.env.local` не коммитится. Native PostgreSQL 17 допускается вместо Docker;
права/диск Docker менять для этих проверок не требуется.

```bash
npm --prefix backend test
npm run type-check
CI=true npm test -- --watch=false --runInBand
npm run build
npm run test:e2e:postgresql
npm run build:pages
npm run test:e2e:demo
```

Playwright config принимает AGRO_E2E_MODE через два npm-скрипта. PostgreSQL-режим
запускает 3310 (test-only worker с тем же createApp и реальной БД) и CRA3311 с
REACT_APP_API_URL=http://localhost:3310, PUBLIC_URL=/. Supervisor использует существующий
resetTestDatabase с проверкой URL и current_database(), затем seedLegacy в собственной
SERIALIZABLE транзакции. Никогда не использует main DATABASE_URL для reset/seed.
Private local IPC с индивидуальным token перезапускает только его child, сохраняя БД.
Test worker закрывает HTTP connections при остановке. Контрольных HTTP routes
в production приложении нет. Исторический C09 worker-тест не подтверждал штатный
production index shutdown; F02 отдельно воспроизвёл и исправил ожидание незавершённых
HTTP-заголовков настоящим production child-тестом (см. итоговый раздел F02 и
[доказательства](docs/coursework/database/evidence/f02-checks.txt)).

Demo-режим раздаёт уже собранный `build` на3312 с префиксом `/agro-manager/` и HashRouter.
Express/БД не нужны. Тесты получают новые независимые browser contexts/storage,
не используют профиль/куки пользователя. Режимы, backend suite и PG E2E выполнять
последовательно: они используют один guarded `_test`. Сборку нельзя менять во время
demo E2E. По умолчанию используется Chromium Playwright; необязательный
AGRO_E2E_CHROMIUM_PATH задаёт локальный бинарник при отсутствии matching browser.

Результаты и явные ограничения текущего запуска: [core-acceptance](docs/coursework/database/core-acceptance.md).
C09 подтвердил основное сезонное приложение локально. XML, учебный SQL, ER-артефакт и OLAP реализованы последующими X/A/F-этапами; итоговая приёмка приведена в F02 ниже.


### Исправления после ревью C09

Карточка поля выделяет локальное состояние редакторов/подтверждений в keyed view
по fieldId+seasonId. Смена сезона/поля закрывает старый диалог вместо переназначения
на новый посев; отложенное сохранение старого view не закрывает новый диалог.
Результат позднего удаления физического поля также проверяет активность view перед
навигацией. Общие season store/useSeasonData/ProductionForm не менялись.

`createBackendSupervisor` сериализует подготовку/start/restart. SIGTERM/SIGINT
сразу выставляют stopping и прерывают readiness; остановка дожидается pending I/O,
разделяет один stop promise собственного child и только затем очищает controller,
его connections и token identity. После остановки continuation reset/seed/restart
не создаёт новый process. Startup/readiness failure выполняет тот же cleanup.
Детерминированные регрессии выполняются без подключения к БД:

```bash
node --test scripts/startPostgresqlE2e.test.js
```

Production index shutdown исправлен и проверен в F02 ниже; изменения C09 касались
только E2E supervisor и не означают исправление production lifecycle.


### XML v1: формат и чистая проверка (X01)

Реализованы `backend/src/services/xml/xmlFormat.js`, `xmlValidation.js` и
`v1.schema.json`; прямые backend-зависимости — `saxes@5.0.1`, `ajv@8.20.0`.
`parseExchangeXml(xml: string)` и `serializeExchangeXml(dataset)` возвращают
ExchangeDataset и XML соответственно; `validateExchangeDataset(dataset)`
возвращает массив ImportIssue без запросов к БД или сети. X02 использует эти модули
в HTTP-импорте/экспорте PostgreSQL; реализация UI X03 описана ниже.

Корень: `<agro-data version="1" areaUnit="ha" massUnit="t" yieldUnit="c/ha">`.
Обязательные коллекции / элементы:

| Коллекция | Элемент | Атрибуты-идентификаторы |
|---|---|---|
| fields | field | id |
| crops | crop | id |
| seasons | season | id |
| plantings | planting | id, fieldId, seasonId, cropId |
| operationTypes | operationType | code |
| equipment | equipmentItem | id |
| operations | operation | id, plantingId |
| operationEquipment | assignment | operationId, equipmentId |
| harvests | harvest | id, plantingId |

Пустые коллекции разрешены. Остальные свойства stored-record представлены
дочерними элементами; nullable — `<grainQuality null="true"/>` и аналогично.
`coordinates` — экранированный JSON Polygon с проверкой формы, диапазонов и
замыкания колец. NUMERIC area/harvestedArea/massTonnes — точные decimal-строки
numeric(16,4), plannedYield — numeric(12,4), все с четырьмя знаками; положительные
площади и суммы проверяются через BigInt. VegetationPeriod — положительный int32.
DATE — реальная дата YYYY-MM-DD, TIME — полное HH:mm:ss, null сохраняется явно.
Даты сезона могут пересекать год; работы и сборы проверяются по явному сезону.

`operationTypes` содержит `{code,name}`: code — реальный PK из четырёх кодов core,
name — хранимый текст. X02 сравнивает его с БД и возвращает 409 при отличии.
Операции содержат physical camelCase поля, без equipmentIds, enriched field/crop,
seasonId, status или совместимой date; техника — отдельные пары assignment.
X02 сопоставляет `harvest.massTonnes` с stored `grossHarvest` без Number. Новая
операция создаётся с пустым equipmentIds; отдельные пары добавляются в конце через
shared core hook, включая пары для уже существующей операции. Существующие
назначения не заменяются и не удаляются; счётчик отражает именно новые пары.

Вход ограничен 15 MiB UTF-8 до парсинга, глубиной 32 и суммой 100000 записей во время
парсинга. Размер выходного XML тоже ограничен 15 MiB. SAX event stack применяет
whitelist и отклоняет неизвестные атрибуты/элементы, повторные элементы/коллекции;
Ajv проверяет shape/types без coercion. DTD отклоняется событием doctype,
неизвестные сущности запрещены; внешние загрузчики отсутствуют. XML 1.0/UTF-8 —
единственная поддерживаемая декларация. X02 декодирует raw HTTP-байты через
`TextDecoder(utf-8, {fatal:true})`; X01 принимает уже декодированную строку.

Ошибки выбрасываются с status/code/details: синтаксис, DTD, неизвестная entity →
400 INVALID_XML; превышение лимита → 400 XML_LIMIT_EXCEEDED; семантика набора →
422 INVALID_XML_DATASET. Details — ImportIssue[] `{collection,index,id?,code,message}`;
index=-1 и collection=`$dataset` используются для ошибок уровня набора,
index — индекс записи с нуля. Число предметных диагностик ограничено 100.
Проверяются дубли ID/идентичности assignment, локальные площади/даты, пары времени и
фактическая дата завершения. Отсутствующие в файле FK допустимы: X02 проверяет
объединённые file+DB ссылки, конфликты и суммы в одной SERIALIZABLE транзакции.
Коллизии business keys (name/code/cadastralNumber/regNumber/fieldId+seasonId)
классифицируются X02 как 409, в том числе внутри одного файла.

Проверка формата: `npm --prefix backend test -- test/xmlFormat.test.js`.
Fixture `backend/test/fixtures/xml/valid-v1.xml` содержит озимый сезон, кириллицу,
XML-метасимволы, nullable качество и две единицы техники. Тест с локальным HTTP
listener подтверждает 0 запросов для внешнего DTD; отдельный процесс запрещает
загрузку DB/network клиентов при реальном parse/serialize.


### XML v1: обмен PostgreSQL и HTTP (X02)

`xmlExportService.exportDataset(db)` читает физические строки через
`exchangeRepository.readDataset(client)` в одной `REPEATABLE READ READ ONLY`
транзакции. Коллекции упорядочены по id, operationTypes по code, назначения по
operationId/equipmentId (SQL collation C). Аудит, технические версии родителей,
аналитические таблицы и enriched DTO не экспортируются.

`xmlImportService.importDataset(db,dataset)` использует один SERIALIZABLE client
и до трёх полных попыток C01. Внутри callback повторно проверяются schema,
существующие значения, natural keys, file+DB FK, даты сезона и суммарная площадь
сборов. Добавление идёт в порядке field/crop/season/type/equipment → planting →
operation/harvest → assignment через `createInTransaction`. Same ID/code с теми же
physical values пропускается, отличие →409. Сравнение JSON не зависит от порядка
ключей, decimal/date/time/null и хранимый текст сохраняются точно.

`operationsService` предоставляет внутренние hooks
`createAssignmentInTransaction(client,{operationId,equipmentId})` /
`getAssignmentStoredInTransaction(client,pair)` и
`createTypeInTransaction(client,{code,name})` /
`getTypeStoredInTransaction(client,code)`. Они не открывают транзакций и не
публикуют нового CRUD API. Разрешены только четыре известных type code;
существующий name не нормализуется и не перезаписывается. Assignment имеет
идентичность пары и может добавляться к existing operation без изменения других
назначений. Урожай записывается через `core.register_harvest`, аудит автоматически
создают SQL triggers; отказ откатывает и записи, и аудит.

| Маршрут | Контракт |
|---|---|
| GET `/data-exchange/export` | 200 `application/xml; charset=utf-8`, attachment `agro-manager-v1.xml` |
| POST `/data-exchange/import` | raw `application/xml`, UTF-8; 200 `{added,skipped}`, каждый объект содержит девять счётчиков коллекций |
| Ошибка Content-Type | 415; проверка до глобального express.json, включая malformed JSON с application/json |
| Размер тела >15 MiB | 413 XML_LIMIT_EXCEEDED; ровно 15 MiB допустимы |
| Битый UTF-8 / синтаксис XML | 400 INVALID_XML |
| Same ID с отличием / natural key | 409 CONFLICT |
| Missing FK / площадь / дата | 422 INVALID_XML_DATASET |
| Исчерпаны 40001/40P01 | 409 CONCURRENT_CHANGE, весь файл откатан |

Ошибка возвращает `{ok:false,error:{code,message,details}}`, details — ImportIssue[]
с collection/index/id?/code/message. Индекс с нуля, -1 для ошибок всего файла.
HTTP-ответ отправляется после завершения транзакции; callback не имеет внешних
side effects. Сжатые HTTP-тела не принимаются. Лимиты чистого X01 parser/serializer
остаются отдельными: размер/глубина/число записей →400 XML_LIMIT_EXCEEDED.

Проверка: `npm --prefix backend test -- test/xmlDatabase.test.js` — 14 PASS.
Тесты работают только с guarded `_test` PostgreSQL: roundtrip через пустую БД с
четырьмя seed type rows, idempotency, точные NUMERIC/JSON/text, file+DB ссылки,
late SQL rollback с audit, concurrent export snapshot, concurrent import/harvest
с повторной проверкой площади и исчерпание retry через реальный HTTP.
UI обмена X03, browser acceptance и deployment этим этапом не подтверждаются.


### XML v1: интерфейс обмена (X03)

Раздел `/data-exchange` доступен через «XML-обмен» в основной и мобильной навигации.
Экспорт скачивает Blob `agro-manager-v1.xml` для всех вошедших ролей. Импорт доступен
агроному; гость и менеджер видят пояснение и экспорт. Роли ограничиваются текущим
учебным frontend auth; серверная авторизация этим изменением не добавлена.

`src/shared/api/dataExchange.ts` использует общие `requestBlob`/`requestJson`.
Импорт передаёт File как исходное raw body с Content-Type `application/xml`:
чтение `.text()` до строгой серверной проверки UTF-8 отсутствует. Только успешный
POST обновляет dataRevision один раз, внутри общего клиента. Таблица результата
показывает добавленные и пропущенные записи всех девяти коллекций. Затем
`loadSeasons()` повторно проверяет выбранный ID и выбирает допустимый сезон.
Если импорт уже сохранён, а загрузка сезонов не удалась, результат остаётся
успешным; отдельное сообщение и кнопка повторяют только загрузку сезонов.

Ошибка импорта показывает общее сообщение и безопасно проверенный ImportIssue[]:
коллекция, номер записи (в UI с единицы; -1 означает весь набор), ID, причина и код.
Выбранный файл остаётся в форме, failure не обновляет revision и не загружает сезоны.
Для сетевой ошибки интерфейс не утверждает, что сервер выполнил rollback.

В GitHub Pages demo и страница, и API блокируют серверный XML-обмен без сетевого
вызова. Страница объясняет необходимость подключённого PostgreSQL-сервера;
локальная JSON-копия при восстановлении demo остаётся отдельным механизмом.
DOCX-шаблоны и генерация остаются в разделе «Документы» и не входят в XML.

Браузерный roundtrip использует только guarded `agro_manager_test`: тестовый
процесс вызывает существующий helper с URL+current_database() guard, очищает
тестовые схемы и применяет миграции (четыре фиксированных типа работ остаются).
В production Express нет тестового reset endpoint. Основная БД не изменяется.


## Аналитическое хранилище: схема и обновление (A01)

Миграция `backend/db/migrations/004_analytics.sql` добавляет отдельную схему
`analytics` с шестью таблицами. `dim_fields(id,name)`, `dim_crops(id,name,code)` и
`dim_seasons(id,name,date_start,date_end)` используют стабильные текстовые IDs
источника. `dim_dates(date,year,month,day)` содержит реальные календарные даты
сборов; сезон берётся из посева и может пересекать границу календарного года.

`fact_harvests` хранит одну строку на сбор: `harvest_id` — PK, `planting_id` —
контекст, `field_id/crop_id/season_id/harvest_date` — FK измерений,
`gross_t numeric(16,4)` — масса в тоннах, `harvested_area numeric(16,4)` — убранная
площадь в гектарах. Масса неотрицательная, площадь положительная, NaN/Infinity
отклоняются. План урожайности и площадь посева не копируются в суммируемые факты.
Все FK остаются внутри analytics: исправления и удаления core не изменяют уже
опубликованный снимок. Измерения показывают значения последнего refresh, без SCD.

`refreshAnalytics(db)` выполняет синхронное явное обновление в одном клиенте и
одной REPEATABLE READ транзакции. Сначала пробует advisory transaction lock с
фиксированным ключом; занятый lock даёт ошибку status409/code
`ANALYTICS_REFRESH_RUNNING` без ожидания завершения другого refresh. Далее DELETE
фактов и измерений, INSERT нового снимка и запись `refresh_runs` выполняются в
одной транзакции. DELETE сохраняет MVCC-версии для старых читателей; TRUNCATE
не используется. Изменения core между SQL загрузки не смешивают версии источника.
Любая ошибка откатывает новый снимок и его метаданные целиком.

`refresh_runs(id uuid,completed_at timestamptz,facts_count integer,gross_t numeric)`
содержит только успешные обновления. UUID генерируется сервером; completed_at
записывается через `clock_timestamp()` после загрузки фактов. Promise разрешается
после COMMIT с `{ id:string, completedAt:ISO-string, factsCount:number,
grossHarvest:number }`. Пустое успешное обновление создаёт запись с нулями;
до первого обновления таблица runs пуста. Исторические записи runs сохраняются,
но сами факты/измерения представляют только последний снимок.

Индексы поддерживают field/crop/season с датой, отдельную дату, planting и поиск
последнего refresh. Последующие A02-запросы обязаны читать metadata и данные в
одной REPEATABLE READ READ ONLY транзакции и не подмешивать изменяемые core-таблицы.
В A01 HTTP/queryService и UI ещё не подключены; browser/OLAP-приёмка не заявлена.
004 применена тестовым helper в guarded `agro_manager_test`; основная БД в этом
этапе не изменялась, тогда оставались миграции001–003. В F02 runner применил004 с доказанно неизменными core/audit; refresh основной БД не выполнялся.


## Аналитическое хранилище: запросы и HTTP (A02)

Сервер предоставляет четыре маршрута без общего envelope успешного ответа:

| Метод и путь | Успех 200 |
|---|---|
| GET `/analytics/status` | `RefreshResult` либо JSON `null` |
| POST `/analytics/refresh` | `RefreshResult` после COMMIT; тело отсутствует либо `{}`; query-параметров нет |
| GET `/analytics/cube` | `{ snapshot: RefreshResult \| null, rows: CubeRow[] }` |
| GET `/analytics/facts` | `{ snapshot: RefreshResult \| null, facts: HarvestFactDto[] }` |

`RefreshResult = { id: string, completedAt: string, factsCount: number,
grossHarvest: number }`: UUID обновления, ISO timestamp завершения, число всех
фактов и общая масса снимка в тоннах. Metadata всегда описывают весь снимок;
фильтры ограничивают только rows/facts. GET не запускает обновление автоматически.

Cube принимает необязательную единственную строку `groupBy` с именами через
запятую: `field,crop,season,date,month`. Допустимо любое подмножество без повторов,
порядок задаёт порядок измерений. Без groupBy возвращается итог хозяйства одной
строкой, если факты существуют. `groupBy=` — ошибка, для итогов параметр опускается.
CubeRow имеет `grossHarvest:number` (т), `harvestedArea:number` (га),
`yield:number|null` (ц/га), а также только ключи выбранных группировок:

| Группировка | Поля CubeRow |
|---|---|
| field | `fieldId:string`, `fieldName:string` |
| crop | `cropId:string`, `cropName:string` |
| season | `seasonId:string`, `seasonName:string` |
| date | `date:string` — YYYY-MM-DD |
| month | `month:string` — YYYY-MM, разные годы не объединяются |

Урожайность — `SUM(gross_t)*10/NULLIF(SUM(harvested_area),0)` в PostgreSQL,
без среднего отдельных урожайностей и без размножения площади/плана посева.
Масса0 при положительной убранной площади даёт yield0. Пустая выборка даёт
rows=[], включая итог без groupBy; строки с искусственными нулями или null-yield
не добавляются. Null в типе yield сохраняет семантику отсутствующего знаменателя;
текущая схема требует положительную площадь каждого факта.

Оба маршрута принимают только `fieldId`, `cropId`, `seasonId`, `dateFrom`, `dateTo`.
ID — непустая строка без внешних пробелов/управляющих символов; исходный ID не
нормализуется. Даты — реальные YYYY-MM-DD, от 0001 до 9999, границы включительно;
dateFrom <= dateTo. Отсутствующий фильтр опускается целиком. Каждый параметр
передаётся один раз, массивы/объекты/пустые строки и неизвестные имена запрещены.
Сезон фильтруется по ID dim_seasons, независимо от года harvest_date.

`HarvestFactDto = { id, plantingId, fieldId, fieldName, cropId, cropName, cropCode,
seasonId, seasonName, date, grossHarvest, harvestedArea }`. Первые десять полей —
строки source IDs/названия на момент refresh, date — YYYY-MM-DD, два показателя —
number (т/га). id — исходный harvest_id; plantingId — только контекст.
План, площадь посева и отдельная плановая урожайность не входят в факт.
Facts сортируются date ASC/id ASC; cube — по значениям измерений в порядке groupBy
(ID у field/crop/season, календарная строка у date/month). Названия не служат ключами.

Для A03 рекомендуется `URLSearchParams`: `params.set('groupBy', groups.join(','))`
только при groups.length>0; выбранные фильтры — отдельные `set(key,value)`.
Например `/analytics/cube?groupBy=season%2Ccrop&seasonId=winter&dateFrom=2025-09-01`.
Не вставлять ID вручную в URL: URLSearchParams корректно кодирует `&`, `+`, кавычки
и Unicode. Перестановка season,crop ↔ crop,season даёт те же клетки.

Все SQL чтения status, cube и facts выполняются в REPEATABLE READ READ ONLY;
metadata, проверки существования IDs и строки одного ответа видят один снимок.
Присоединяются только измерения analytics, live core не читается. После правки core
ответы и completedAt намеренно остаются прежними до явного POST refresh.
До первого refresh snapshot=null и пустые строки; после успешного пустого refresh
snapshot задан, factsCount/grossHarvest=0, строки по-прежнему пусты.

Ошибки имеют существующий формат `{ok:false,error:{code,message,details?}}`:

| HTTP | code | Условие |
|---|---|---|
| 400 | INVALID_REQUEST | Неизвестный/повторный/пустой параметр, неверная группировка, тип или календарная дата/интервал; status/refresh с параметрами; непустое тело refresh |
| 404 | NOT_FOUND | Явный fieldId/cropId/seasonId отсутствует в соответствующем каталоге непустого снимка (factsCount>0) |
| 409 | ANALYTICS_REFRESH_RUNNING | Другой refresh удерживает advisory transaction lock |
| 503 | DATABASE_UNAVAILABLE | Ошибка подключения к БД; внутренние сведения не возвращаются |

Существующий dimension ID без фактов/с несовместимым срезом возвращает 200 и [].
В неинициализированном или completed empty snapshot любой корректный ID также
возвращает пустые строки. Ошибка404 относится к каталогу снимка, даже если core
уже изменился. A03 получает snapshot/status и факты с хранимыми подписями; отдельного
endpoint каталога измерений A02 не добавляет. Справочники интерфейса следующего
этапа должны учитывать эту границу и не подменять snapshot labels живыми core labels.

Проверено A02 на native PostgreSQL17.11 в guarded agro_manager_test: focused15/15,
включая настоящие concurrent refresh/read gates и HTTP400/404/409. Полный backend
прогон после реализации: 161/161 PASS, без failed/skipped/cancelled. Для HTTP503
использована детерминированная ошибка драйвера без подключения к другой БД.
Основная БД/refresh, UI, browser OLAP и общая приёмка F02 этим не подтверждаются.

### A03: интерфейс OLAP (`/reports?tab=yield`, редирект с `/analytics`)

Анализ урожайности встроен второй вкладкой («Анализ урожайности») в раздел «Отчёты» (`/reports?tab=yield`), а маршрут `/analytics` перенаправляет на неё. На сервере запросы `queryCube` и `queryFacts` соединяют `analytics.fact_harvests` со всеми четырьмя таблицами измерений звезды, включая `analytics.dim_dates`. В шапке витрины отображаются дата/время актуальности снимка (`<time dateTime={...}>`) и число фактов **всего снимка** из ответа куба; сводка ниже относится к выбранному срезу. Непроинициализированное хранилище отличается от успешного пустого снимка с factsCount=0. Кнопка создания/обновления данных доступна агроному, блокируется на время запроса; ошибка сохраняет прежние строки и timestamp. Это UI-ограничение, а не серверная авторизация.

Фильтры: поле, культура, сезон, диапазон календарных дат (с клиентской валидацией `dateFrom <= dateTo`). Варианты и названия взяты из `/analytics/facts` без фильтров: они отражают snapshot. Начальный режим использует общий выбранный сезон (ожидает завершения начальной загрузки сезонов); «Все сезоны» и исторический snapshot-сезон локальны для вкладки. Если в выбранном сезоне нет сборов в снимке или сезон отсутствует в снимке, показывается быстрая кнопка «Показать все сезоны». Смена общего сезона не обновляет хранилище. Отдельные запросы каталога/куба/детализации могут видеть разные целостные версии при конкурентном refresh; UI показывает несовпадение и собственный timestamp детализации.

Над сводной матрицей доступны 4 быстрых пресета («Поля × Культуры», «Поля × Сезоны», «Культуры × Сезоны», «Сводка по хозяйству») и ручной выбор осей (поле, культура, сезон, дата, месяц) с поворотом таблицы. Заголовки строк и столбцов сортируются естественно (`Intl.Collator('ru', { numeric: true })`), дублирующие колонки/строки итогов при пустой оси не выводятся. В ячейках отображается урожайность, масса и площадь (точные 4-значные значения сохранены в `title` и сводке среза); таблица и детализация поддерживают печать из шапки «Отчёты». Ячейка открывает исходные записи сборов со ссылкой на карточку поля и расчётом урожайности; изменение фильтра или осей сбрасывает детализацию. Итоги строки, столбца и таблицы вычисляют урожайность после суммирования массы и площади, без усреднения урожайностей ячеек. Пустая ячейка отображается «—», записанный нулевой сбор остаётся числом 0. Месячная детализация сохраняет более узкие выбранные границы дат.

Demo GitHub Pages содержит только явное пояснение серверного OLAP на вкладке «Анализ урожайности»; не вызывает analytics/XML endpoints и не выдаёт текущие демо-графики за OLAP. Верхняя навигация объединена в 5 разделов (`Поля`: `Список`/`Карта`; `Работы`: `Календарь`/`Журнал`; `Отчёты`: `Оперативный отчёт`/`Анализ урожайности` OLAP; `Документы`; `Данные`: `Справочники`/`XML-обмен`), логотип AgroScope ведёт на `/dashboard`. На десктопе (`lg+`) переключение подразделов открывается выпадающим меню по клику на вкладку со скользящей hover-подсветкой; на мобильных экранах (`< lg`) используется контекстная подпанель под шапкой и сгруппированное мобильное меню. Выбор активного сезона вынесен в правую часть верхней шапки `Navbar`, на «Дашборде» добавлен быстрый переход в анализ урожайности. На странице «Документы» форма загрузки (или уведомление «Только чтение» для не-агронома) и список шаблонов расположены в левой колонке, панель генерации — в правой. На промежуточной ширине подпись пользователя скрыта, мобильное меню сохраняется.

Приёмка A03 использует `npm run test:e2e:postgresql` и `npm run test:e2e:demo` последовательно. OLAP fixtures независимы и выполняются только после проверки TEST_DATABASE_URL и current_database() существующим guarded helper. Сценарий проверяет срез → поворот → хозяйство → детализацию, общий сезон без refresh, локальный all-seasons, correction/delete до и после явного refresh и ширины 375/768/1280. Пользовательский путь Chromium задаётся только `AGRO_E2E_CHROMIUM_PATH`, не хранится в конфигурации проекта. На этапе A03 основная БД не изменялась. В F02 применена004, основное хранилище оставлено в начальном snapshot=null; проверка refresh выполняется в test DB.

### F01: учебный SQL-комплект и резервирование

Полный учебный комплект: [README](docs/coursework/database/README.md),
[ER/реляционная модель](docs/coursework/database/er-model.md),
[словарь](docs/coursework/database/data-dictionary.md),
[нормализация](docs/coursework/database/normalization.md),
[покрытие](docs/coursework/database/query-coverage.md).
Исторический F01:21 SQL SELECT покрывал по≥3 разных запроса для projection,selection,union,
intersection,difference,CROSS JOIN,conditional JOIN,NATURAL JOIN и rename;
деление исключено. NATURAL JOIN только по ограниченным подзапросам.
Статический expected-results.json выведен из canonical seed независимо от SQL.

`npm --prefix backend run coursework:check` читает `COURSEWORK_DATABASE_URL`
или `DATABASE_URL` в одной REPEATABLE READ READ ONLY транзакции. Не меняет
источник и не перегенерирует эталон. Несовпадение пользовательских данных
с canonical seed даёт ошибку, не предложение переинициализации основной БД.

`npm --prefix backend run db:backup -- --file /absolute/new.dump --mode docker`
создаёт новый custom archive0600 всей БД: core, audit, analytics, реестр миграций.
`npm --prefix backend run db:restore -- --file /absolute/new.dump --target agro_restore_lesson --mode docker`
создаёт отдельную новую БД, проверяет имя/владельца/пустоту и восстанавливает
атомарно через pg_restore single-transaction. Source — BACKUP_DATABASE_URL
или DATABASE_URL, active — DATABASE_URL. Любая существующая цель, active/source,
невалидные имена и неизвестные параметры отклоняются; clean/overwrite отсутствуют.
Dump доверенный, роли/ACL не переносятся, owner — создающая роль. Внешние DOCX
шаблоны/файлы не входят в DB backup. После неуспеха новая цель остаётся для
проверки с targetCreated; команда не удаляет базы и не завершает чужие сессии.

Docker-путь использует Compose db/db-test, те же host/port, что Node preflight,
и host.docker.internal вместо loopback внутри Docker Desktop. Native fallback:
явный `--mode native` и `PG_BIN=/absolute/path/to/postgresql17/bin`. Оба tools
и сервер должны иметь major17. URI с query/hash overrides не принимаются;
пароли не передаются в argv/логи, subprocess запускается без shell.

F01 native integration проверяет полный перенос17таблиц,100событий аудита,
40фактов,1refresh_run,4миграций; все строки, типы, ограничения, индексы,
триггеры/процедуры и агрегаты совпадают. HTTP CRUD и SQL guards/audit/procedure
работают после restore. Повреждённый архив откатывается без пользовательских
таблиц; existing empty/populated target отказаны до записи. SQL checker проходит
и на источнике, и после restore. Источник — guarded agro_manager_test;
тестовые новые цели удаляются только после подтверждённого создания ими.
Docker execution был BLOCKED18.10; D01 19.10 отдельно получила actual Docker PASS. Native17
PASS сам по себе не подтверждает Docker. F02 ниже фиксирует основную004, неизменность core/audit и полную локальную регрессию; main refresh не выполнялся.


## F02: итоговая проверка и завершение backend

Полный воспроизводимый перечень — [сценарии](docs/coursework/database/acceptance-cases.md),
[фактические результаты](docs/coursework/database/acceptance-results.md),
[консолидированный отчёт курсовой](docs/coursework/database/report.md).
Планы утверждены18.10.2026; техническая приёмка не означает принятие текста
преподавателем, готовый формальный DOCX, security audit или внешнее развёртывание.
Независимое общее ревью и отдельное ревью исправлений завершены Approved.

`backend/src/index.js` при SIGINT/SIGTERM прекращает приём новых соединений,
даёт HTTP-запросам2секунды и затем закрывает оставшиеся connections. Завершение
pool остаётся в callback `server.close`; без безусловного `process.exit`.
Подтверждённый дефект — незавершённые входящие HTTP-заголовки, не обычный idle
keepalive. Реальная регрессия запускает owned production child, сохраняет клиент
открытым, проверяет exit0 и повторное занятие порта; отдельные health/DB-health
контроли проверяют штатный drain. Тест не добавляет production hooks/routes.

F02-контрольный browser case сохраняет583.2т/120.5га через форму и после
перезапуска test backend независимо проверяет JSON-числа и русский вывод583,2.
`HarvestList` форматирует только отображение (ru-RU, до4знаков); нулевой сбор
остаётся числом, отсутствие — отдельным состоянием. API, ввод и вычисления не меняются.

Для полного backend suite с native17 нужны `DB_TRANSFER_MODE=native` и локальный
`PG_BIN`; suite включает реальный dump/restore. Supervisor проверяется отдельно:
`node --test scripts/startPostgresqlE2e.test.js`. Не запускать DB suite одновременно
с PostgreSQL E2E. Пользовательский Chromium задаётся исключительно env override.
Native и Docker проверены отдельно; внешние OSM/Open-Meteo остаются вне локального PASS.

### Итоговое исправление после полного ревью

SQL-каталог расширен до24 запросов: обязательные grouping/sorting имеют по≥3 IDs,
GROUP BY и ORDER BY контролируются checker; агрегаты выведены вручную из seed.
XML сохраняет весь Polygon JSON, принятый HTTP CRUD (bbox, дополнительные JSON-члены,
внутренние кольца и null), с прежними ограничениями размеров/структуры/геометрии.
Редактор, журнал и календарная карточка показывают полные плановые и фактические
дату/начало/конец для любого статуса и читающей роли. Отсутствие указано явно;
редактор очищает actual через null, actualDate обязателен лишь для «Выполнено».
Совместимая календарная проекция не менялась. Актуальные результаты —
[итоговая приёмка](docs/coursework/database/acceptance-results.md).


### D01: фактическая Docker-проверка 19.10.2026

На неизменном runtime commit `48b9531` подняты собственные Compose db/db-test
(PostgreSQL17.11/linux-arm64, закреплённый digest выше; localhost55434/55433).
Подтверждены здоровые сервисы, постоянный db volume и db-test tmpfs. Процессам
заданы DATABASE_URL/TEST_DATABASE_URL и COMPOSE_PROJECT_NAME; `.env.local` не менялся.
Full backend173/173 (20.712с) реально выполнил docker exec pg_dump/pg_restore:
17таблиц/100audit/40facts/4migrations/полная структура/строки/HTTP CRUD.
Truncated archive дошёл до pg_restore exit1 и оставил0user tables (atomic rollback).
Daemon events фиксируют22pg-tool exec. PG browser7/7 (42.4с), отдельный readonly
coursework checker24запроса/11операций PASS. Native main before/after/после cleanup
точно равна F02 main-after (registry,10counts/SHA256, пустой analytics), без записи.
Own main осталась пустой; restore-цели и затем только own project/containers/network/
volume удалены; native PID2628/55432 сохранён. Docker image cache может остаться.
[Команды, версии и cleanup](docs/coursework/database/evidence/d01-docker-checks.txt),
[identity](docs/coursework/database/evidence/d01-docker-identity.json),
[exec proof](docs/coursework/database/evidence/d01-docker-exec-proof.json).
Исправления I01–I03/M01–M02 прошли отдельное независимое ревью Approved без новых
Critical/Important. Frontend/demo/build не повторялись: код после их PASS не менялся.
Matching Chromium148, внешние провайдеры и отложенные minor остаются прежними
ограничениями; нет утверждения о deployment/security/преподавателе/формальном Word.
