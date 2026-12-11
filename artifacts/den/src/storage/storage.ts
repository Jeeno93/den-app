import { Platform } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { defaultPlaces, defaultActivities } from "@/src/data/defaultTags";
import { isInlinePhoto, persistInlinePhoto } from "@/src/utils/photoStorage";
import type { TagItem } from "@/src/data/defaultTags";

export type { TagItem };

export interface UserTags {
  places: TagItem[];
  activities: TagItem[];
}

const TAGS_KEY = "user_tags";
const TAGS_ADDED_STUDY_KEY = "tags_added_study";

export interface QuestionAnswer {
  question: string;
  answer: string;
  category: "positive" | "negative";
}

export interface DayAnswers {
  learned: string;
  met: string;
  positive: QuestionAnswer;
  negative: QuestionAnswer;
  dayQuestion: string;
}

export type Intensity = 1 | 2 | 3 | null;

export type FillMode = "quick" | "standard" | "deep";

/** Sleep tracker data (режим «Глубоко»). Currently a structured stub. */
export interface SleepData {
  bedtime: string; // "23:30" or ""
  wakeTime: string; // "07:00" or ""
  quality: number | null; // 1-3
}

/** Habit tracker item (режим «Глубоко»). Currently a structured stub. */
export interface HabitItem {
  id: string;
  label: string;
  done: boolean;
}

/** Задача дня (режим «Глубоко»). Пишется вечером на следующий день. */
export interface TaskItem {
  id: string;
  text: string;
  done: boolean;
}

export interface DayEntry {
  date: string;
  mood: number;
  answers: DayAnswers;
  question: string;
  notes: string;
  photos: string[];
  proud: string;
  learned_intensity: Intensity;
  met_intensity: Intensity;
  positive_intensity: Intensity;
  negative_intensity: Intensity;
  proud_intensity: Intensity;
  places: string[];
  activities: string[];
  // --- Optional: режимы заполнения (Быстро/Стандарт/Глубоко) ---
  fillMode?: FillMode;
  energy?: number | null; // уровень энергии 1-3 (Глубоко)
  sleep?: SleepData | null; // трекер сна (Глубоко)
  habits?: HabitItem[]; // трекер привычек — будущая фича (сохраняется для совместимости)
  tasksForTomorrow?: TaskItem[]; // до 3 задач, записанных вечером на следующий день (Глубоко)
  tasksReviewed?: TaskItem[]; // вчерашние задачи, отмеченные сегодня (Глубоко)
  people?: string[]; // с кем был день — кнопки в вопросе о встречах (с v26)
}

export function formatDate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function keyForDate(date: string): string {
  return `day_${date}`;
}

// Записью дня считается только ключ вида day_ГГГГ-ММ-ДД. Проверки по одному
// префиксу «day_» не хватило: служебный ключ day_replies_shown из v25 читался
// как запись без настроения и ронял график на экране «Как проходят дни».
const DAY_KEY_RE = /^day_\d{4}-\d{2}-\d{2}$/;

function isDayKey(key: string): boolean {
  return DAY_KEY_RE.test(key);
}

function parseEntry(raw: string | null, key: string): DayEntry | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as any;

    // Ключ хранилища ("day_2026-06-15") — источник истины для даты записи,
    // а не поле date внутри самого JSON: старая бага с залипанием пропсов
    // (см. историю index.tsx) могла записать это поле неверным, из-за чего
    // getAllDays()/entryMap на его основе (год-в-пикселях, сетка календаря)
    // показывали чужое настроение под чужим днём, хотя чтение по ключу
    // (day-detail) всегда было верным.
    parsed.date = key.slice(4);

    // Оценка строкой ("4") — приводим к числу. Остальное не выдумываем: запись
    // без оценки остаётся как есть, а графики и итоги её пропускают.
    if (typeof parsed.mood === "string" && /^[1-5]$/.test(parsed.mood.trim())) {
      parsed.mood = Number(parsed.mood.trim());
    }

    // backward compat: photos
    if (!parsed.photos) {
      parsed.photos = parsed.photo ? [parsed.photo] : [];
    }
    // backward compat: proud
    if (parsed.proud === undefined || parsed.proud === null) {
      parsed.proud = "";
    }
    // backward compat: places/activities
    if (!parsed.places) parsed.places = [];
    if (!parsed.activities) parsed.activities = [];
    // backward compat: intensity fields
    if (parsed.learned_intensity === undefined) parsed.learned_intensity = null;
    if (parsed.met_intensity === undefined) parsed.met_intensity = null;
    if (parsed.positive_intensity === undefined) parsed.positive_intensity = null;
    if (parsed.negative_intensity === undefined) parsed.negative_intensity = null;
    if (parsed.proud_intensity === undefined) parsed.proud_intensity = null;
    // backward compat: режимы заполнения (Глубоко)
    if (parsed.fillMode === undefined) parsed.fillMode = "standard";
    if (parsed.energy === undefined) parsed.energy = null;
    if (parsed.sleep === undefined) parsed.sleep = null;
    if (!Array.isArray(parsed.habits)) parsed.habits = [];
    if (!Array.isArray(parsed.tasksForTomorrow)) parsed.tasksForTomorrow = [];
    if (!Array.isArray(parsed.tasksReviewed)) parsed.tasksReviewed = [];
    if (!Array.isArray(parsed.people)) parsed.people = [];

    // backward compat: laughed/annoyed → positive/negative QuestionAnswer
    const a = parsed.answers;
    if (a && !a.positive) {
      a.positive = {
        question: "Что рассмешило?",
        answer: a.laughed ?? "",
        category: "positive",
      };
    }
    if (a && !a.negative) {
      a.negative = {
        question: "Что раздражало?",
        answer: a.annoyed ?? "",
        category: "negative",
      };
    }

    console.log(`[storage] parsed ${key}:`, JSON.stringify(parsed).slice(0, 120));
    return parsed as DayEntry;
  } catch (err) {
    console.error(`[storage] JSON.parse failed for key "${key}":`, err, "raw:", raw?.slice(0, 100));
    return null;
  }
}

/**
 * One-time data migration that fixes "SQLITE_FULL (code 13)" on save.
 *
 * Storage here is AsyncStorage (key/value JSON blobs per day) — NOT a
 * relational table, so there are no columns to migrate. On Android,
 * AsyncStorage is backed by SQLite with a ~6MB cap (independent of free
 * device space). Older versions of the app stored captured photos as inline
 * base64 `data:` URIs inside each `day_*` blob; accumulated images eventually
 * fill the cap and every write fails with SQLITE_FULL.
 *
 * This relocates any inline base64 photos to the filesystem (keeping the
 * image — no data loss) and rewrites the entry with short `file://` paths.
 * Replacing a large value with a much smaller one nets free space, so the
 * rewrite typically succeeds even on a near-full DB (failures are logged and
 * retried on the next launch). Handles the legacy single-`photo` shape too.
 * Idempotent and safe to run on every launch; a no-op once entries are clean.
 */
export async function compactPhotoStorage(): Promise<void> {
  // Web has no filesystem, so photos must stay as data URIs there.
  if (Platform.OS === "web") return;
  try {
    const allKeys = await AsyncStorage.getAllKeys();
    const dayKeys = (allKeys as string[]).filter(isDayKey);
    if (dayKeys.length === 0) return;

    let rewrote = 0;

    for (const key of dayKeys) {
      // Read fresh per key (not a bulk snapshot) so we operate on current data.
      const raw = await AsyncStorage.getItem(key);
      // Fast pre-filter: skip entries that cannot contain a base64 image.
      if (!raw || !raw.includes("data:")) continue;

      let parsed: any;
      try {
        parsed = JSON.parse(raw);
      } catch {
        continue;
      }

      // Normalize legacy shapes (mirror of parseEntry): some old entries store
      // a single `photo` string instead of a `photos` array.
      if (!Array.isArray(parsed.photos)) {
        parsed.photos = parsed.photo ? [parsed.photo] : [];
      }
      const photos: unknown[] = parsed.photos;
      if (!photos.some(isInlinePhoto)) continue;

      const migrated: string[] = [];
      for (const p of photos) {
        if (isInlinePhoto(p)) {
          try {
            migrated.push(await persistInlinePhoto(p));
          } catch (err) {
            // Keep the original on failure so no photo is ever lost.
            console.warn(`[storage] compact: keep inline photo in "${key}":`, err);
            migrated.push(p);
          }
        } else if (typeof p === "string") {
          migrated.push(p);
        }
      }
      parsed.photos = migrated;
      delete parsed.photo; // legacy singular field folded into photos[]

      // Optimistic concurrency guard: if the entry changed since we read it
      // (e.g. the user saved this day mid-migration), skip the rewrite so we
      // never clobber a newer save. It will be picked up on the next launch.
      const current = await AsyncStorage.getItem(key);
      if (current !== raw) {
        console.log(`[storage] compact: "${key}" changed during migration, skipping`);
        continue;
      }

      try {
        await AsyncStorage.setItem(key, JSON.stringify(parsed));
        rewrote++;
      } catch (err) {
        console.warn(`[storage] compact: rewrite failed for "${key}":`, err);
      }
    }

    if (rewrote > 0) {
      console.log(`[storage] compactPhotoStorage relocated photos in ${rewrote} entr${rewrote === 1 ? "y" : "ies"}`);
    }
  } catch (err) {
    console.warn("[storage] compactPhotoStorage failed (non-fatal):", err);
  }
}

export async function saveDay(date: string, data: DayEntry): Promise<void> {
  const key = keyForDate(date);
  console.log(`[storage] saveDay key="${key}" date="${date}"`);
  try {
    await AsyncStorage.setItem(key, JSON.stringify(data));
    console.log(`[storage] saveDay success key="${key}"`);
  } catch (err) {
    console.error(`[storage] saveDay failed key="${key}":`, err);
    throw err;
  }
}

export async function getDay(date: string): Promise<DayEntry | null> {
  const key = keyForDate(date);
  console.log(`[storage] getDay key="${key}"`);
  try {
    const raw = await AsyncStorage.getItem(key);
    console.log(`[storage] getDay raw for "${key}": ${raw ? raw.slice(0, 80) + "…" : "null"}`);
    return parseEntry(raw, key);
  } catch (err) {
    console.error(`[storage] getDay failed key="${key}":`, err);
    return null;
  }
}

function makeEmptyDayEntry(date: string, mood: number): DayEntry {
  return {
    date,
    mood,
    answers: {
      learned: "",
      met: "",
      positive: { question: "", answer: "", category: "positive" },
      negative: { question: "", answer: "", category: "negative" },
      dayQuestion: "",
    },
    question: "",
    notes: "",
    photos: [],
    proud: "",
    learned_intensity: null,
    met_intensity: null,
    positive_intensity: null,
    negative_intensity: null,
    proud_intensity: null,
    places: [],
    activities: [],
  };
}

/**
 * Записывает mood для сегодняшнего дня, не трогая остальные поля записи
 * (или создавая пустую запись, если её ещё нет) — используется виджетом на
 * главном экране, у которого нет доступа к полному DayFillFlow.
 */
export async function setTodayMood(mood: number): Promise<void> {
  const date = formatDate(new Date());
  const existing = await getDay(date);
  const entry: DayEntry = existing ? { ...existing, mood } : makeEmptyDayEntry(date, mood);
  await saveDay(date, entry);
}

export async function getAllDays(): Promise<DayEntry[]> {
  try {
    const allKeys = await AsyncStorage.getAllKeys();
    console.log(`[storage] getAllKeys total=${allKeys.length} keys:`, JSON.stringify(allKeys));

    const dayKeys = (allKeys as string[]).filter(isDayKey);
    console.log(`[storage] day_ keys (${dayKeys.length}):`, JSON.stringify(dayKeys));

    if (dayKeys.length === 0) return [];

    const pairs = await AsyncStorage.multiGet(dayKeys);
    const results: DayEntry[] = [];
    for (const [key, val] of pairs) {
      const entry = parseEntry(val, key);
      if (entry) results.push(entry);
    }

    results.sort((a, b) => b.date.localeCompare(a.date));
    console.log(`[storage] getAllDays returning ${results.length} entries`);
    return results;
  } catch (err) {
    console.error(`[storage] getAllDays failed:`, err);
    return [];
  }
}

export async function getDiagnostics(): Promise<{
  totalKeys: number;
  dayKeys: string[];
  lastEntryRaw: string | null;
  lastEntryKey: string | null;
}> {
  try {
    const allKeys = await AsyncStorage.getAllKeys();
    const dayKeys = (allKeys as string[])
      .filter(isDayKey)
      .sort()
      .reverse();

    let lastEntryRaw: string | null = null;
    let lastEntryKey: string | null = null;

    if (dayKeys.length > 0) {
      lastEntryKey = dayKeys[0];
      lastEntryRaw = await AsyncStorage.getItem(lastEntryKey);
    }

    return { totalKeys: allKeys.length, dayKeys, lastEntryRaw, lastEntryKey };
  } catch (err) {
    console.error("[storage] getDiagnostics failed:", err);
    return { totalKeys: 0, dayKeys: [], lastEntryRaw: null, lastEntryKey: null };
  }
}

export async function getTags(): Promise<UserTags> {
  try {
    const raw = await AsyncStorage.getItem(TAGS_KEY);
    if (!raw) return { places: defaultPlaces, activities: defaultActivities };
    const parsed = JSON.parse(raw) as UserTags;
    // «Учёба» появилась в v26. У тех, кто когда-то правил теги, список хранится
    // целиком, и новый стандартный тег до них не доходит — добавляем один раз.
    if (!(await AsyncStorage.getItem(TAGS_ADDED_STUDY_KEY))) {
      await AsyncStorage.setItem(TAGS_ADDED_STUDY_KEY, "1");
      const study = defaultActivities.find((t) => t.id === "study");
      if (study && !parsed.activities.some((t) => t.id === "study")) {
        parsed.activities = [...parsed.activities, study];
        await saveTags(parsed);
      }
    }
    return parsed;
  } catch {
    return { places: defaultPlaces, activities: defaultActivities };
  }
}

export async function saveTags(tags: UserTags): Promise<void> {
  await AsyncStorage.setItem(TAGS_KEY, JSON.stringify(tags));
}

export async function addCustomTag(
  type: "place" | "activity",
  label: string,
  emoji: string
): Promise<UserTags> {
  const tags = await getTags();
  const newTag: TagItem = { id: `custom_${Date.now()}`, label, emoji };
  const updated: UserTags = {
    places: type === "place" ? [...tags.places, newTag] : tags.places,
    activities: type === "activity" ? [...tags.activities, newTag] : tags.activities,
  };
  await saveTags(updated);
  return updated;
}

export async function deleteTag(type: "place" | "activity", id: string): Promise<UserTags> {
  const tags = await getTags();
  const updated: UserTags = {
    places: type === "place" ? tags.places.filter((t) => t.id !== id) : tags.places,
    activities: type === "activity" ? tags.activities.filter((t) => t.id !== id) : tags.activities,
  };
  await saveTags(updated);
  return updated;
}

const FILL_MODE_KEY = "fill_mode";
const NUDGE_DEEP_KEY = "nudge_deep_dismissed";

function isValidFillMode(v: unknown): v is FillMode {
  return v === "quick" || v === "standard" || v === "deep";
}

/** Последний выбранный режим заполнения. По умолчанию «Стандарт». */
export async function getFillMode(): Promise<FillMode> {
  try {
    const raw = await AsyncStorage.getItem(FILL_MODE_KEY);
    return isValidFillMode(raw) ? raw : "standard";
  } catch {
    return "standard";
  }
}

export async function saveFillMode(mode: FillMode): Promise<void> {
  try {
    await AsyncStorage.setItem(FILL_MODE_KEY, mode);
  } catch (err) {
    console.warn("[storage] saveFillMode failed (non-fatal):", err);
  }
}

export async function isDeepNudgeDismissed(): Promise<boolean> {
  try {
    return (await AsyncStorage.getItem(NUDGE_DEEP_KEY)) === "1";
  } catch {
    return false;
  }
}

export async function dismissDeepNudge(): Promise<void> {
  try {
    await AsyncStorage.setItem(NUDGE_DEEP_KEY, "1");
  } catch (err) {
    console.warn("[storage] dismissDeepNudge failed (non-fatal):", err);
  }
}

function isDayBefore(earlier: string, later: string): boolean {
  const a = new Date(earlier + "T12:00:00");
  const b = new Date(later + "T12:00:00");
  const diff = Math.round((b.getTime() - a.getTime()) / (1000 * 60 * 60 * 24));
  return diff === 1;
}

/**
 * Подсказка Den: показать один раз, если последние 3 календарных дня подряд
 * заполнены одним и тем же режимом (и это не «Глубоко»), и плашка ещё не закрыта.
 */
export async function shouldShowDeepNudge(): Promise<boolean> {
  try {
    if (await isDeepNudgeDismissed()) return false;
    const all = await getAllDays(); // отсортированы по убыванию даты
    if (all.length < 3) return false;
    const [d0, d1, d2] = all;
    const consecutive = isDayBefore(d1.date, d0.date) && isDayBefore(d2.date, d1.date);
    if (!consecutive) return false;
    const mode = d0.fillMode;
    if (!mode || mode === "deep") return false;
    return d1.fillMode === mode && d2.fillMode === mode;
  } catch (err) {
    console.warn("[storage] shouldShowDeepNudge failed (non-fatal):", err);
    return false;
  }
}

// ─── Time Capsule Letters ─────────────────────────────────────────────────

export interface TimeCapsuleLetter {
  id: string;
  text: string;
  openDate: string; // "YYYY-MM-DD"
  createdAt: string; // ISO string
  opened: boolean;
  notifId?: string;
}

const LETTERS_KEY = "time_capsule_letters";

export async function getLetters(): Promise<TimeCapsuleLetter[]> {
  try {
    const raw = await AsyncStorage.getItem(LETTERS_KEY);
    if (!raw) return [];
    return JSON.parse(raw) as TimeCapsuleLetter[];
  } catch {
    return [];
  }
}

export async function upsertLetter(letter: TimeCapsuleLetter): Promise<void> {
  const letters = await getLetters();
  const idx = letters.findIndex((l) => l.id === letter.id);
  if (idx >= 0) {
    letters[idx] = letter;
  } else {
    letters.push(letter);
  }
  await AsyncStorage.setItem(LETTERS_KEY, JSON.stringify(letters));
}

export async function deleteLetter(id: string): Promise<void> {
  const letters = await getLetters();
  const filtered = letters.filter((l) => l.id !== id);
  await AsyncStorage.setItem(LETTERS_KEY, JSON.stringify(filtered));
}

// ─── Недельная рефлексия ──────────────────────────────────────────────────

export interface WeekReflection {
  weekStart: string; // "YYYY-MM-DD" понедельника недели
  done: string; // что было сделано за неделю
  wins: string[]; // микроуспехи
  problems: string; // что не пошло
  nextWeekFocus: string; // фокус на следующую неделю
  createdAt: string; // ISO
  updatedAt: string; // ISO
}

function reflectionKey(weekStart: string): string {
  return `week_${weekStart}`;
}

export async function getReflection(weekStart: string): Promise<WeekReflection | null> {
  // Ошибки чтения (сбой AsyncStorage, битый JSON) пробрасываются наверх: их
  // нельзя деградировать в null — иначе сбой чтения неотличим от «записи нет»,
  // и последующее сохранение перезапишет существующую рефлексию пустой.
  // null возвращается только когда записи действительно нет.
  const raw = await AsyncStorage.getItem(reflectionKey(weekStart));
  if (!raw) return null;
  const parsed = JSON.parse(raw);
  return {
    weekStart,
    done: typeof parsed.done === "string" ? parsed.done : "",
    wins: Array.isArray(parsed.wins) ? parsed.wins.filter((w: unknown) => typeof w === "string") : [],
    problems: typeof parsed.problems === "string" ? parsed.problems : "",
    nextWeekFocus: typeof parsed.nextWeekFocus === "string" ? parsed.nextWeekFocus : "",
    createdAt: typeof parsed.createdAt === "string" ? parsed.createdAt : "",
    updatedAt: typeof parsed.updatedAt === "string" ? parsed.updatedAt : "",
  };
}

export async function saveReflection(reflection: WeekReflection): Promise<void> {
  await AsyncStorage.setItem(reflectionKey(reflection.weekStart), JSON.stringify(reflection));
}

export async function getAllReflections(): Promise<WeekReflection[]> {
  try {
    const keys = await AsyncStorage.getAllKeys();
    const weekKeys = keys.filter((k) => k.startsWith("week_"));
    const values = await AsyncStorage.multiGet(weekKeys);
    const reflections: WeekReflection[] = [];
    for (const [key, raw] of values) {
      if (!raw) continue;
      const weekStart = key.slice("week_".length);
      const parsed = JSON.parse(raw);
      reflections.push({
        weekStart,
        done: typeof parsed.done === "string" ? parsed.done : "",
        wins: Array.isArray(parsed.wins) ? parsed.wins.filter((w: unknown) => typeof w === "string") : [],
        problems: typeof parsed.problems === "string" ? parsed.problems : "",
        nextWeekFocus: typeof parsed.nextWeekFocus === "string" ? parsed.nextWeekFocus : "",
        createdAt: typeof parsed.createdAt === "string" ? parsed.createdAt : "",
        updatedAt: typeof parsed.updatedAt === "string" ? parsed.updatedAt : "",
      });
    }
    return reflections.sort((a, b) => a.weekStart.localeCompare(b.weekStart));
  } catch {
    return [];
  }
}

/**
 * Недельная серия: цепочка подряд заполненных недель, заканчивающаяся на
 * последней заполненной. Цепочка прощает ещё не заполненную текущую неделю
 * (время подвести итоги не вышло), а в понедельник–вторник — только что
 * закончившуюся (окно рефлексии по summaryWeekFor). Пропущенная целиком
 * неделя серию рвёт: бесконечного прощения нет, иначе одна старая рефлексия
 * показывала бы «серию» вечно. Дневной streak (getStreak) не затрагивается:
 * это отдельный ритуал со своим счётчиком.
 */
export async function getReflectionStreak(): Promise<number> {
  const reflections = await getAllReflections();
  if (reflections.length === 0) return 0;
  const byWeek = new Set(reflections.map((r) => r.weekStart));

  function mondayOf(dateStr: string): string {
    const base = new Date(dateStr + "T12:00:00");
    const dow = (base.getDay() + 6) % 7;
    base.setDate(base.getDate() - dow);
    return formatDate(base);
  }
  function daysBetween(a: string, b: string): number {
    return Math.round(
      (new Date(b + "T12:00:00").getTime() - new Date(a + "T12:00:00").getTime()) / 86400000
    );
  }

  const today = formatDate(new Date());
  const todayMonday = mondayOf(today);
  const dow = new Date(today + "T12:00:00").getDay();

  const latest = reflections.reduce((max, r) => (r.weekStart > max ? r.weekStart : max), reflections[0].weekStart);
  const gap = daysBetween(latest, todayMonday);
  const forgiven = gap <= 7 || (gap <= 14 && (dow === 1 || dow === 2));
  if (!forgiven) return 0;

  let streak = 0;
  let expected = latest;
  while (byWeek.has(expected)) {
    streak++;
    const prev = new Date(expected + "T12:00:00");
    prev.setDate(prev.getDate() - 7);
    expected = formatDate(prev);
  }
  return streak;
}

// ─── Черновики заполнения дня ─────────────────────────────────────────────
// Незавершённое заполнение хранится отдельно от day_-записей: сохранять
// частичный ввод как готовую запись нельзя — приложение сочло бы день
// записанным и закрыло бы вечерний сценарий. Ключи draft_ не попадают ни в
// getAllDays (фильтр по day_), ни в рефлексии (week_/month_/year_).

export interface DayDraft {
  date: string;
  savedAt: string; // ISO
  fillMode: FillMode;
  phase: string;
  currentQuestion: number;
  mood: number | null;
  answers: DayAnswers;
  notes: string;
  photos: string[];
  proud: string;
  places: string[];
  activities: string[];
  people: string[];
  intensities: Record<string, Intensity | undefined>;
  energy: number | null;
  sleep: SleepData;
  tasksForTomorrow: TaskItem[];
  tasksReviewed: TaskItem[];
}

function draftKey(date: string): string {
  return `draft_${date}`;
}

export async function getDayDraft(date: string): Promise<DayDraft | null> {
  try {
    const raw = await AsyncStorage.getItem(draftKey(date));
    return raw ? (JSON.parse(raw) as DayDraft) : null;
  } catch {
    return null;
  }
}

export async function saveDayDraft(draft: DayDraft): Promise<void> {
  await AsyncStorage.setItem(draftKey(draft.date), JSON.stringify(draft));
}

export async function clearDayDraft(date: string): Promise<void> {
  await AsyncStorage.removeItem(draftKey(date));
}

// ─── Итоги месяца и года ──────────────────────────────────────────────────
// Та же свободная рефлексия, что и для недели, но для более длинных периодов.
// Ключи: month_YYYY-MM, year_YYYY. Недельные ключи (week_...) выше не трогаем:
// это отдельный тип с полем weekStart и своей семантикой серии.

export type PeriodKind = "month" | "year";

export interface PeriodReflection {
  period: string; // month: "2026-10", year: "2026"
  kind: PeriodKind;
  done: string;
  wins: string[];
  problems: string;
  nextFocus: string;
  createdAt: string; // ISO
  updatedAt: string; // ISO
}

function periodStorageKey(kind: PeriodKind, period: string): string {
  return `${kind}_${period}`;
}

function normalizePeriodReflection(kind: PeriodKind, period: string, parsed: any): PeriodReflection {
  return {
    period,
    kind,
    done: typeof parsed?.done === "string" ? parsed.done : "",
    wins: Array.isArray(parsed?.wins) ? parsed.wins.filter((w: unknown) => typeof w === "string") : [],
    problems: typeof parsed?.problems === "string" ? parsed.problems : "",
    nextFocus: typeof parsed?.nextFocus === "string" ? parsed.nextFocus : "",
    createdAt: typeof parsed?.createdAt === "string" ? parsed.createdAt : "",
    updatedAt: typeof parsed?.updatedAt === "string" ? parsed.updatedAt : "",
  };
}

export async function getPeriodReflection(kind: PeriodKind, period: string): Promise<PeriodReflection | null> {
  // Контракт как у getReflection: ошибка чтения пробрасывается, null — только
  // «записи нет». См. комментарий там.
  const raw = await AsyncStorage.getItem(periodStorageKey(kind, period));
  if (!raw) return null;
  return normalizePeriodReflection(kind, period, JSON.parse(raw));
}

export async function savePeriodReflection(reflection: PeriodReflection): Promise<void> {
  await AsyncStorage.setItem(
    periodStorageKey(reflection.kind, reflection.period),
    JSON.stringify(reflection)
  );
}

export async function getAllPeriodReflections(kind: PeriodKind): Promise<PeriodReflection[]> {
  try {
    const prefix = `${kind}_`;
    const keys = (await AsyncStorage.getAllKeys()).filter((k) => k.startsWith(prefix));
    const values = await AsyncStorage.multiGet(keys);
    const reflections: PeriodReflection[] = [];
    for (const [key, raw] of values) {
      if (!raw) continue;
      reflections.push(normalizePeriodReflection(kind, key.slice(prefix.length), JSON.parse(raw)));
    }
    return reflections.sort((a, b) => a.period.localeCompare(b.period));
  } catch {
    return [];
  }
}

// ─── Пользовательские вопросы ─────────────────────────────────────────────

export interface CustomQuestions {
  learned: string | null;
  met: string | null;
  positive: string | null;
  negative: string | null;
  dayQuestion: string | null;
}

const CUSTOM_QUESTIONS_KEY = "custom_questions";

const EMPTY_CUSTOM_QUESTIONS: CustomQuestions = {
  learned: null,
  met: null,
  positive: null,
  negative: null,
  dayQuestion: null,
};

export async function getCustomQuestions(): Promise<CustomQuestions> {
  try {
    const raw = await AsyncStorage.getItem(CUSTOM_QUESTIONS_KEY);
    if (!raw) return EMPTY_CUSTOM_QUESTIONS;
    return { ...EMPTY_CUSTOM_QUESTIONS, ...JSON.parse(raw) };
  } catch {
    return EMPTY_CUSTOM_QUESTIONS;
  }
}

export async function saveCustomQuestions(q: CustomQuestions): Promise<void> {
  await AsyncStorage.setItem(CUSTOM_QUESTIONS_KEY, JSON.stringify(q));
}

export function hasAnyCustomQuestion(q: CustomQuestions): boolean {
  return Object.values(q).some((v) => typeof v === "string" && v.trim().length > 0);
}

// ─── Streak ───────────────────────────────────────────────────────────────

export async function getStreak(): Promise<{ current: number; best: number }> {
  const all = await getAllDays();
  if (all.length === 0) return { current: 0, best: 0 };

  const sorted = [...all].sort((a, b) => a.date.localeCompare(b.date));
  const today = formatDate(new Date());

  function daysBetween(dateStrA: string, dateStrB: string): number {
    const a = new Date(dateStrA + "T12:00:00");
    const b = new Date(dateStrB + "T12:00:00");
    return Math.round((b.getTime() - a.getTime()) / (1000 * 60 * 60 * 24));
  }

  let best = 1;
  let streak = 1;

  for (let i = 1; i < sorted.length; i++) {
    const diff = daysBetween(sorted[i - 1].date, sorted[i].date);
    if (diff === 1) {
      streak++;
    } else {
      if (streak > best) best = streak;
      streak = 1;
    }
  }
  if (streak > best) best = streak;

  const lastDate = sorted[sorted.length - 1].date;
  const diffFromToday = daysBetween(lastDate, today);

  let current = 0;
  if (diffFromToday <= 1) {
    let tempStreak = 1;
    for (let i = sorted.length - 1; i > 0; i--) {
      const diff = daysBetween(sorted[i - 1].date, sorted[i].date);
      if (diff === 1) {
        tempStreak++;
      } else {
        break;
      }
    }
    current = tempStreak;
  }

  return { current, best };
}

const LAST_KNOWN_STREAK_KEY = "last_known_streak";

export async function getLastKnownStreak(): Promise<number> {
  const raw = await AsyncStorage.getItem(LAST_KNOWN_STREAK_KEY);
  return raw ? parseInt(raw, 10) || 0 : 0;
}

export async function setLastKnownStreak(value: number): Promise<void> {
  await AsyncStorage.setItem(LAST_KNOWN_STREAK_KEY, String(value));
}

const LAST_CELEBRATED_MILESTONE_KEY = "last_celebrated_milestone";

/** Highest streak_milestone threshold already celebrated, so DayFillFlow doesn't re-fire it on every resave. */
export async function getLastCelebratedMilestone(): Promise<number> {
  const raw = await AsyncStorage.getItem(LAST_CELEBRATED_MILESTONE_KEY);
  return raw ? parseInt(raw, 10) || 0 : 0;
}

export async function setLastCelebratedMilestone(value: number): Promise<void> {
  await AsyncStorage.setItem(LAST_CELEBRATED_MILESTONE_KEY, String(value));
}
