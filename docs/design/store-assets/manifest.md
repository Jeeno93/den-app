# Ассеты Google Play — «Дневник настроения — День» (store-assets v1, шаг 4 без APK)

Подготовлено чатом «Den · Дизайн» (11.12.2026) под новое позиционирование листинга **«Дневник настроения — День»**.
Все графические иллюстрации и фоны сгенерированы через `bytedance-seed/seedream-4.5` (2048×2048 / 2560×1440), затем даунскейлены и свёрстаны в PNG целевых форматов Google Play с точной русской типографикой. Экраны приложения ИИ-картинками **не рисовались** — в шаблонах скриншотов оставлен чистый размеченный серый слот `752×1316` под вставку реальных кадров UI после сборки APK.

## Цветовая и типографическая система

Опора на токены `artifacts/den/constants/colors.ts`, `docs/design-mockups.html` и `docs/design/logo-direction.md`:
- **Фон (тёплый уголь):** `#0E0C0A` (карточки `#1A1712`, поля `#221E17`)
- **Акцент первичных действий (свеча):** `#D9A05B`
- **Брендовый маркер и шкала настроения (мята/зелёный спектр):** `#5EE6A8`, `#5BAD8F`, `#31A876`, `#5C8C76`, тёплый спад `#E68A78`
- **Типографика:** заголовки — сериф (`Georgia Bold`), подзаголовки и бейджи — гротеск (`Segoe UI Semibold/Bold`), основной текст `#F3EDE3`, вторичный `#C4BCAE`

---

## 1. Иконки приложения (`icon/`, 512×512 PNG, без текста, full-bleed)

Все три файла экспортированы из 2048×2048 Lanczos-даунскейлом в `512×512` без предскруглённых белых углов (готовы к системной маске Google Play).

| Файл | Концепт и идея | Промпт (`seedream-4.5`, `2048x2048`) |
|---|---|---|
| `icon/icon-1-candle-evening.png` | **Свеча / тёплый вечер.** Тёплый янтарный блок-свеча с мягким огоньком и маленьким мятным квадратом-искрой (мостик к прежней мятной иконке). Передаёт ритуал тихого вечера наедине с собой. | `Full-bleed square flat vector illustration extending edge-to-edge to all four corners, seamless dark warm espresso-charcoal background filling 100% of the square canvas with NO border, NO rounded frame, NO white margins, NO text. Centered in the middle: a clean minimalist modern geometric candle symbol — a flat warm amber-gold rounded square base with a gentle glowing teardrop candle flame above it, and one small crisp mint-emerald rounded square spark beside the flame. Bold simple shapes, warm calm evening mood, flat editorial design.` |
| `icon/icon-2-pixel-year.png` | **Пиксельный год.** Симметричная сетка 3×3 из скруглённых квадратов в зелёно-мятной гамме настроений и зажжённым янтарным пикселем «сегодня» в центре. Прямая визуальная сигнатура киллер-фичи «Год в пикселях» и ниши трекеров настроения. | `Full-bleed square flat vector illustration extending edge-to-edge to all four corners, seamless deep warm charcoal-black background filling 100% of the square canvas with NO outer frame, NO rounded border, NO white corners, NO text. Centered with equal spacing: a perfectly symmetrical 3x3 grid of nine flat rounded-square tiles with identical horizontal and vertical gaps. Tiles are colored in muted sage green, bright mint green, soft teal, dark slate, and one glowing warm amber-gold tile in the exact center. Clean minimalist flat geometric art.` |
| `icon/icon-3-minimal-d.png` | **Минималистичная Д / вечернее окно.** Архитектурная арка в форме кириллической «Д» (одновременно силуэт окна с подоконником) в цвете тёплой бронзы/свечи и светящийся мятный пиксель внутри как тихий вечерний свет в окне. | `Full-bleed square flat vector geometric artwork extending edge-to-edge to all four corners, seamless deep warm charcoal-black background filling 100% of the square canvas with NO outer border, NO squircle mask, NO white margins, NO words. Centered symmetrical minimalist emblem: a sleek warm amber-gold architectural arch shaped like a stylized Cyrillic letter Д (an arched doorway/window on a clean horizontal base with two subtle short feet), and inside the dark arch sits one glowing bright mint-green rounded square tile, like a quiet evening light in a window. Pure flat geometry, crisp symmetry.` |

---

## 2. Фичер-графика Google Play (`feature/`, 1024×500 PNG)

Фоновые иллюстрации сгенерированы в `2560x1440` с чистым левым полем под крупную кириллическую вёрстку, кадрированы в `1024×500` и дополнены градиентным скримом для контраста текста на экранах смартфонов.

| Файл | Концепт и текст на баннере | Промпт фона (`seedream-4.5`, `2560x1440`) |
|---|---|---|
| `feature/feature-1-30sec-evening.png` | **«Дневник настроения: 30 секунд вечером».** Слева: рубрикатор `ДЕНЬ · МИКРО-ДНЕВНИК`, крупный серифный оффер, подпись `Вопросы дня, светлые моменты и итоги недели. Тихо, лично, без регистрации.` и 5 пикселей шкалы с подписью `Один вечер — одна запись`. Справа: вечерний столик со свечой и 5 плитками настроения. | `Wide horizontal banner background illustration, NO text, NO letters, NO UI, NO phones. Left 58% of the composition is clean deep warm charcoal (#0E0C0A) empty negative space for typography. Right 42% features a serene, cozy minimalist evening illustration: a warm glowing amber candle (#D9A05B) and five soft floating rounded-square mood tiles transitioning from muted slate to warm sage and bright mint green (#5EE6A8), casting a gentle warm ambient light on a dark wooden evening desk silhouette. Calm, quiet, editorial flat-shaded aesthetic, no harsh neon.` |
| `feature/feature-2-year-in-pixels.png` | **«Год в пикселях».** Слева: рубрикатор `ДНЕВНИК НАСТРОЕНИЯ — ДЕНЬ`, заголовок `Год в пикселях`, подзаголовок `365 дней твоего настроения на одном экране`, подпись `Отмечай день за 30 секунд вечером — собирай живую мозаику своего года.` и плашка приватности `Без облака · только на телефоне`. Справа: плотная мозаика скруглённых квадратов года. | `Full-bleed wide 16:9 dark abstract illustration extending edge-to-edge to all four edges with NO white bars, NO borders, NO text, NO letters, NO numbers. The left half is completely empty solid deep warm charcoal-black negative space. The right half features a rich, organic mosaic grid of small flat rounded-square tiles (square pixels with slightly rounded corners, NOT circles) randomly varied like a calendar heatmap in shades of bright mint green, forest sage, muted olive, warm amber gold, soft coral-terracotta, and dark espresso, smoothly fading into the dark charcoal on the left. Flat matte aesthetic.` |

---

## 3. Шаблоны 8 скриншотов (`screenshot-templates/`, 1080×1920 PNG)

Два бесшовных атмосферных фона сгенерированы в `2048x2048` и чередуются для визуального ритма ленты стора:
- **Фон A (тёплый вечерний луч):** `Minimalist abstract dark background texture, NO text, NO letters, NO objects, NO icons. Deep warm charcoal (#0E0C0A) base with ultra-subtle soft warm amber (#D9A05B) and muted espresso radial ambient glow in the upper corner, delicate matte paper grain, serene evening atmosphere, minimal clean backdrop for mobile app presentation.`
- **Фон B (размытая пиксельная кромка):** `Minimalist abstract dark background, NO text, NO letters, NO watermarks. Deep warm charcoal (#0E0C0A) canvas with very subtle, low-opacity out-of-focus rounded square pixel tiles along the very top and bottom edges in muted sage green (#31A876), mint (#5EE6A8), and warm amber (#D9A05B), leaving the center dark and calm. Quiet modern editorial style.`

### Параметры слота под вставку реального UI (для сборки / Figma / скрипта композитинга)
- Размер полотна: `1080×1920`
- Внешняя рамка телефона: `x=142, y=468, w=796, h=1360, radius=62`
- **Чистый слот под реальный скриншот:** `x=164, y=490, w=752, h=1316, radius=44` (залит нейтральным `#2A2C30` с модульной сеткой и метками реза; при наложении реального скрина техническая плашка по центру полностью перекрывается).

| № | Файл | Фон / Акцент | Бейдж | Заголовок-оффер | Подзаголовок | Какой реальный экран вставлять |
|---|---|---|---|---|---|---|
| 1 | `screenshot-templates/01-mood-30sec.png` | Фон A / Свеча | `30 СЕКУНД ВЕЧЕРОМ` | **Отметь настроение за 30 секунд** | 5 уровней без длинных анкет и чувства вины | Выбор настроения / экран «Сегодня» |
| 2 | `screenshot-templates/02-question-of-day.png` | Фон B / Мята | `200+ ВОПРОСОВ ДНЯ` | **Новый вопрос каждый вечер** | Поможет заметить главное без страха чистого листа | Карточка вопроса дня с ответом |
| 3 | `screenshot-templates/03-streak.png` | Фон A / Свеча | `БЕРЕЖНЫЙ РИТМ` | **Серия тёплых вечеров подряд** | Тихая привычка для себя, без гонки и давления | Серия записей (streak) и личные рекорды |
| 4 | `screenshot-templates/04-weekly-summary.png` | Фон B / Мята | `ИТОГИ НЕДЕЛИ` | **Светлые моменты собираются сами** | «День» бережно сложит неделю из коротких записей | Экран «Итоги недели» |
| 5 | `screenshot-templates/05-letters-to-self.png` | Фон A / Свеча | `ПИСЬМА В БУДУЩЕЕ` | **Запечатай письмо себе через год** | Сохрани сегодняшнюю мысль и открой в нужный день | Экран «Письмо себе» |
| 6 | `screenshot-templates/06-patterns.png` | Фон B / Мята | `ТВОИ ПАТТЕРНЫ` | **Пойми, что даёт тебе силы** | Связь настроения с людьми, местами и делами дня | Статистика и паттерны настроения |
| 7 | `screenshot-templates/07-year-in-pixels.png` | Фон B / Свеча | `ГОД В ПИКСЕЛЯХ` | **Весь твой год — 365 живых клеток** | Каждый вечер зажигает один квадрат настроения | Сетка «Год в пикселях» |
| 8 | `screenshot-templates/08-privacy-on-device.png` | Фон A / Мята | `100% ПРИВАТНО` | **Всё только на твоём телефоне** | Без регистрации и облаков. Защита пин-кодом | Пин-код / настройки приватности и экспорта |

---

## 4. Рекомендации по выбору для релиза

1. **Иконка — `icon-2-pixel-year.png` (сетка 3×3 с тёплым центром) как основная.** Под поисковый запрос «дневник настроения» в выдаче Google Play цветная сетка пикселей мгновенно считывается как трекер настроения и эмоций (в отличие от абстрактной буквы «Д», которая не объясняет категорию новому пользователю), сохраняет преемственность мятного цвета для текущей базы и выделяется за счёт тёплого янтарного огонька в центре. Концепт `icon-3-minimal-d.png` стоит оставить как сильный брендовый знак для TG-канала/лендинга, а `icon-1-candle-evening.png` — для осенне-зимних промо.
2. **Фичер-графика — `feature-2-year-in-pixels.png` для стора (или старт с `feature-1-30sec-evening.png` при холодном трафике).** В шапке Google Play пользователь уже видит название «Дневник настроения — День» прямо под баннером: `feature-2` не дублирует заголовок сухо, а сразу продаёт визуальный «вау-результат» (живую мозаику 365 дней) плюс закрывает возражение приватности плашкой «Без облака · только на телефоне». `feature-1` отлично подойдёт вторым вариантом в Custom Store Listing или в качестве главного баннера РСЯ под кампанию «30 секунд вечером».
3. **Порядок скриншотов в консоли:** для первой итерации поставить на 2-е или 3-е место слот `07-year-in-pixels.png` (сразу после `01-mood-30sec` и `02-question-of-day`), так как первые три превью в выдаче Play решают ~80% кликов в карточку, а «Год в пикселях» даёт самый сильный визуальный контраст среди текстовых экранов.
