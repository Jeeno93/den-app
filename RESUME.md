# RESUME — «День» (den-app)

Микро-дневник настроения. Самый богатый по фичам проект портфеля — по коду видно больше, чем в replit.md.

## Стек и команды

- pnpm workspace, Node 24, TypeScript 5.9, prettier. Приложение: `artifacts/den/` — Expo + RN + Expo Router, AsyncStorage, без бэкенда.
- Корневые команды: `pnpm run typecheck` (обязателен до «сделано»), `pnpm run build`. Скрипты артефакта: `artifacts/den/scripts/build.js`, `artifacts/den/server/serve.js`.
- Есть `.agents/memory/` — память агента из прошлых сессий (читать перед работой).

## Фичи (по факту кода)

4 основные вкладки (Сегодня, Календарь, Воспоминания, Настройки) + mood picker (5 уровней), 269 вращающихся вопросов дня (src/data/questions.ts; дописать до 365 — в бэклоге), streak, уведомления. Экраны сверх MVP: `day-fill.tsx`, `day-detail.tsx`, `letters.tsx` (письма себе), `patterns.tsx` (паттерны настроения), `week-summary.tsx`, `year-pixels.tsx` (годовые пиксели), `question-editor.tsx`, `tag-editor.tsx`, `why-diary.tsx`, `+not-found.tsx`.
Дизайн-токены в `constants/colors.ts` (light/dark), хук `useColors.ts`, ErrorBoundary компоненты.

## Риски

1. **Нет бэкапа** — дневник в AsyncStorage, потеря телефона = потеря данных. Приоритет №1.
2. Нет своего `AGENTS.md` — при экспорте из Replit правила Expo потерялись; агент может галлюцинировать API (см. `biotop-checklist\AGENTS.md` как образец).
3. Рост: все записи, вероятно, в одном ключе — на тысячах записей деградация (как в clip-app).

## План развития (по приоритету)

1. **Экспорт/импорт бэкапа** — файл-дамп всех записей (механика есть в `biotop-checklist\src\files.ts`).
2. **Свой AGENTS.md** — правила Expo, команды, структура экранов.
3. **Паттерны → инсайты**: корреляции настроения с днями недели/тегами, уведомления «вторники хуже среднего».
4. Перевод хранения на SQLite (expo-sqlite) с миграцией из AsyncStorage.
5. Подготовка к публикации: годовые пиксели — витринная фича для скриншотов.

## Контекст

История итераций — в `attached_assets/Pasted--Den-*.txt` (ТЗ, разборы TypeScript, storage.ts). Один из самых активных проектов: правки до ~1781477613541 (июнь 2026).
