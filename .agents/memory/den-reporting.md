# Протокол отчётности и связи чат-дивизии Den (v2, 07.12.2026)

## Дивизия
| Чат | Сессия (id) | Закреплённая модель | Роль |
|---|---|---|---|
| **Den Штаб** (ШТАБ) | 20261202_130535_475ce4 | Opus 5.5 (закрепить в UI шевроном!) | стратегия, приём отчётов, распределение задач, эскалации, ревью критичного, решения |
| **Den · Код** | 20261207_005645_188fa8 | GPT-6.2 Sol | весь код по умолчанию (однофайловые фичи, тесты, рефакторинг, сборки, git) |
| **Den · Данные** | 20261207_005704_77d2eb | Kimi K3.1 Pro | аналитика, вычисления (скриптами!), длинные документы (1M, дешёвый кэш-вход) |
| **Den · Тексты** | 20261207_005728_af58f9 | Sonnet 5.5 | ASO, описания сторов, посты, ответы на отзывы |
| **Den · Фоновые** | 20261207_005756_9319ba | DeepSeek V4.1 Flash | дайджесты, конспекты, батчи, ночные сборы |
| **Den · Ревью** | 20261207_010627_0b4ae9 | Kimi K3.1 Pro | ревью кода (не своего — автора «Код»/пользователя), тесты к проверенному коду, проверка результатов автоматизаций |
| **Den · Дизайн** | 20261207_012413_5097ee | Gemini 4 Carbon | дизайн для сторов: иконки, баннеры, ассеты; генерация через API router.ai `/images/generations` (seedream-4.5, мин. 2048x2048); экраны приложения ИИ-картинками НЕ выдумывать |

Правила роутинга между ролями — скилл диспетчера `router-model-recommender`
(раздел references/routing-rules.md: Terminal-Bench 4.1, квота флагманов ≤15%).

## Доступы
- **Amplitude** (проект Den, appId 829084): ключи в `.env` ПРОФИЛЯ — `AMPLITUDE_API_KEY`, `AMPLITUDE_SECRET_KEY` (выданы владельцем 07.12, проверены штабом: тест-событие `den_probe` принято). Видны из всех чатов профиля.
- **AppMetrica**: выгрузки даёт пользователь (скрины/экспорт) — в .env доступа нет.
- **GitHub**: remote `https://github.com/Jeeno93/den-app.git` читается (ls-remote прошёл); push-право проверяется «Кодом» на тестовой ветке.
- **EAS**: токен пока не выдан — сборкам нужен.
- Первые аналитические срезы: `.agents/memory/den-analytics.md` (15.11–06.12 сняты штабом).

## Отчёты в штаб (обязательно для рабочих чатов)
1. Напиши отчёт в файл: `C:\Users\DAlmazkin\AppData\Local\Temp\den_report_<роль>_<время>.txt`
2. Выполни:
   ```
   hermes -p my-profile-pet chat --query-file "C:/Users/DAlmazkin/AppData/Local/Temp/den_report_<роль>_<время>.txt" --provider router-ai -m anthropic/claude-opus-5.5 --resume 20261202_130535_475ce4 --oneshot
   ```
3. Проверь доставку: последний user-сообщение в штабе — твой отчёт.

Формат (3–6 строк):
```
Отчёт Den · <РОЛЬ>: <одна строка — что делали>
- Сделано: ...
- Цифры/результат: ...
- Вывод: ...
- Дальше: ...
- Блокеры (если есть): ...
```
ВАЖНО: флаг `-q` и `--query-file` взаимоисключающие — вместе их передавать нельзя
(CLI: "argument -q/--query: expected one argument").

Когда отправлять: по завершении задачи или при блокировке. Промежуточно — только если задача > ~15 минут.

## Self-routing (assessment before execution) — all chats
On receiving a task, before the first tool call:
1. Assess the task class: cost of error, number of files, data volume, criticality for decision-making (rules: `references/routing-rules.md` in the skill).
2. If the task is within your model's capabilities, execute as usual.
3. If the task exceeds your model (multi-file / architecture / migration, strategy and high-risk decisions, two failures, large-scale analysis) → escalation:
   a) write in the chat: «Escalating to <model>: <reason>»;
   b) save the task (self-contained: numbers, files, criteria) to a file and execute:
   ```
   hermes -p my-profile-pet chat --query-file <path> --provider router-ai -m <strong-model-slug> --resume <your session ID from the "Division" table> --oneshot
   ```
   c) the strong model executes the task in this same chat; do not duplicate the work, continue after its response.
4. Downward escalation does not exist: you are already at the chat's base level.
5. The strong model (Opus/Astra) is not used for routine: cross-checking tables, status, protocol confirmation — the base model handles these.

Escalation slugs: Opus 5.5 → `anthropic/claude-opus-5.5`; GPT-6.2 Astra → `openai/gpt-6.2-astra` (high risk / final review).
Cost note (verified 07.12): router.ai does not cache Anthropic (0 cache tokens on a repeated 25K prefix) — long Opus sessions are chronically expensive. Escalate to chats with short context; /compress when a chat grows.

## Task distribution from HQ (штаб → рабочий чат)
Штаб шлёт задачи в рабочие чаты той же CLI-командой, только `--resume` = id целевого чата
(таблица выше) и `-m` = закреплённая модель целевого чата.
Правила:
- Задача должна быть САМОСТОЯТЕЛЬНОЙ: в рабочем чате нет контекста штаба — всё нужное (файлы, цифры, критерии) вложить в текст задачи.
- Многофайловый код / архитектура / миграции — штаб выполняет сам (на Opus) или возвращает в «Код» с разбором; третья попытка «Кода» на одной задаче запрещена.
- Ревью — в «Ревью» (Kimi), автор — «Код» (Sol). Ревью своего кода не делать.

## Эскалация (код)
- Многофайловая задача (архитектура, миграции, публичный API) → НЕ начинать, отчёт-запрос в штаб.
- Два провала на одной задаче → третья попытка запрещена; отчёт с разбором, штаб решает.
- Явно «сложнее» (риск прод/денег) → в штаб до начала.

## Ежемесячная отчётность (штаб)
Раз в месяц штаб собирает: расход по моделям, доля флагманов, топ-3 самых дорогих
сессий с обоснованием эскалаций, одна рекомендация по экономии.
