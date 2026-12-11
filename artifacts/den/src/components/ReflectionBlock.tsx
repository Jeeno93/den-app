import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as amplitude from "@amplitude/analytics-react-native";
import colors from "@/constants/colors";
import {
  getPeriodReflection,
  getReflection,
  savePeriodReflection,
  saveReflection,
  type PeriodKind,
} from "@/src/storage/storage";

type Theme = typeof colors.dark;

export type ReflectionBlockKind = PeriodKind | "week";

const COPY: Record<
  ReflectionBlockKind,
  {
    title: string;
    impressionsLabel: string;
    impressionsPlaceholder: string;
    unexpectedLabel: string;
    unexpectedPlaceholder: string;
    focusLabel: string;
    started: string;
    completed: string;
    periodProp: string;
  }
> = {
  week: {
    title: "Твой взгляд на неделю",
    impressionsLabel: "Как прошла твоя неделя?",
    impressionsPlaceholder: "Достаточно одного предложения",
    unexpectedLabel: "Что сложилось не так, как ожидалось",
    unexpectedPlaceholder: "Без самокритики — просто факты",
    focusLabel: "Фокус на следующую неделю",
    started: "weekly_reflection_started",
    completed: "weekly_reflection_completed",
    periodProp: "week_start",
  },
  month: {
    title: "Твой взгляд на месяц",
    impressionsLabel: "Главные впечатления месяца",
    impressionsPlaceholder: "Что запомнится из этого месяца?",
    unexpectedLabel: "Что сложилось не так, как ожидалось",
    unexpectedPlaceholder: "Без самокритики — просто факты",
    focusLabel: "Фокус на следующий месяц",
    started: "monthly_reflection_started",
    completed: "monthly_reflection_completed",
    periodProp: "month",
  },
  year: {
    title: "Твой взгляд на год",
    impressionsLabel: "Главное за год",
    impressionsPlaceholder: "Что ты вынесешь из этого года?",
    unexpectedLabel: "Что сложилось не так, как ожидалось",
    unexpectedPlaceholder: "Без самокритики — просто факты",
    focusLabel: "Фокус на следующий год",
    started: "yearly_reflection_started",
    completed: "yearly_reflection_completed",
    periodProp: "year",
  },
};

interface ReflectionBlockProps {
  kind: ReflectionBlockKind;
  /** week — понедельник "YYYY-MM-DD"; month — "YYYY-MM"; year — "YYYY". */
  period: string;
  theme: Theme;
}

/** Статус загрузки записи, привязанный к конкретному kind|period. */
interface LoadState {
  key: string;
  status: "ready" | "error";
}

/**
 * Свободная рефлексия за период: впечатления, что не сложилось, фокус.
 * Сохранение — по коммиту поля (идиома DayEntry); коммиты сериализуются
 * очередью, чтобы конкурентные сохранения не давали двойные события и не
 * теряли поля. Воронка как в HEAD: started — первое непустое поле,
 * completed — заполнены «впечатления» и «фокус» (середина опциональна),
 * по одному разу за период. Для недели дополнительные поля спрятаны под
 * «+ добавить ещё» (ранее заполненные видны сразу); месяц/год — прежний UI.
 *
 * Пока запись периода не загружена, полей ввода нет (видно «Загружаем…»), а
 * при ошибке загрузки — безопасное read-only состояние с повтором: иначе
 * набранное до ответа молча затиралось пришедшей загрузкой. Статус сверяется
 * с текущими props прямо в рендере, поэтому гейт закрыт уже на первом рендере
 * после смены kind/period, а не только после useEffect. Сохранение
 * незагруженного или чужого периода запрещено.
 */
export function ReflectionBlock({ kind, period, theme }: ReflectionBlockProps) {
  const copy = COPY[kind];
  const [done, setDone] = useState("");
  const [problems, setProblems] = useState("");
  const [focus, setFocus] = useState("");
  const [extraOpen, setExtraOpen] = useState(false);
  // Ключ периода, данные которого фактически лежат в state, и чем кончилась
  // загрузка. Сверка с текущими props идёт в рендере (а не через ref из
  // useEffect), поэтому ввод закрыт уже на первом рендере после смены периода:
  // иначе можно напечатать в ещё не загруженный период, а поздний ответ
  // загрузки молча затрёт набранное.
  const [load, setLoad] = useState<LoadState | null>(null);
  // Повтор загрузки после ошибки — просто перезапуск эффекта, без новых событий.
  const [attempt, setAttempt] = useState(0);
  // Очередь сохранений: check→set ключей воронки не должен идти параллельно.
  const persistQueue = useRef<Promise<void>>(Promise.resolve());

  const loadKey = `${kind}|${period}`;
  const activeLoadKey = useRef<string | null>(null);
  useLayoutEffect(() => {
    activeLoadKey.current = loadKey;
    return () => { activeLoadKey.current = null; };
  }, [loadKey]);
  const isLoaded = load !== null && load.key === loadKey && load.status === "ready";
  const isFailed = load !== null && load.key === loadKey && load.status === "error";

  useEffect(() => {
    let cancelled = false;
    setLoad(null);
    setDone("");
    setProblems("");
    setFocus("");
    setExtraOpen(false);
    (async () => {
      const key = `${kind}|${period}`;
      try {
        const reflection = kind === "week" ? await getReflection(period) : await getPeriodReflection(kind, period);
        if (cancelled) return;
        if (reflection) {
          setDone(reflection.done);
          setProblems(reflection.problems);
          setFocus(kind === "week" ? (reflection as any).nextWeekFocus : (reflection as any).nextFocus ?? "");
        }
        setLoad({ key, status: "ready" });
      } catch {
        // Безопасное состояние ошибки: поля закрыты, ничего не пишем.
        // Оговорка: реальные getReflection/getPeriodReflection (storage.ts)
        // глотают свои ошибки и возвращают null, поэтому сегодня эта ветка —
        // защита на случай бросающего хранилища, а не гарантия retry при
        // сбое чтения: сбой чтения деградирует в «пустая запись» ещё в storage.
        if (cancelled) return;
        setLoad({ key, status: "error" });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [kind, period, attempt]);

  async function trackFunnel(next: { done: string; problems: string; focus: string }) {
    try {
      const props = { [copy.periodProp]: period };
      const hasContent = [next.done, next.problems, next.focus].some((v) => v.trim().length > 0);
      const startedKey = `reflection_started_${kind}_${period}`;
      if (hasContent && !(await AsyncStorage.getItem(startedKey))) {
        await AsyncStorage.setItem(startedKey, "1");
        amplitude.track(copy.started, props);
      }
      const coreDone = next.done.trim().length > 0 && next.focus.trim().length > 0;
      const completedKey = `reflection_completed_${kind}_${period}`;
      if (coreDone && !(await AsyncStorage.getItem(completedKey))) {
        await AsyncStorage.setItem(completedKey, "1");
        amplitude.track(copy.completed, props);
      }
    } catch {}
  }

  async function persist(next: { done: string; problems: string; focus: string }) {
    try {
      const now = new Date().toISOString();
      if (kind === "week") {
        const existing = await getReflection(period);
        await saveReflection({
          weekStart: period,
          done: next.done,
          wins: existing?.wins ?? [],
          problems: next.problems,
          nextWeekFocus: next.focus,
          createdAt: existing?.createdAt ?? now,
          updatedAt: now,
        });
      } else {
        const existing = await getPeriodReflection(kind, period);
        await savePeriodReflection({
          kind,
          period,
          done: next.done,
          wins: existing?.wins ?? [],
          problems: next.problems,
          nextFocus: next.focus,
          createdAt: existing?.createdAt ?? now,
          updatedAt: now,
        });
      }
      await trackFunnel(next);
    } catch {}
  }

  function changeField(field: "done" | "problems" | "focus", value: string) {
    if (!isLoaded || activeLoadKey.current !== loadKey) return;
    if (field === "done") setDone(value);
    if (field === "problems") setProblems(value);
    if (field === "focus") setFocus(value);
  }

  function commitField(field: "done" | "problems" | "focus", value: string) {
    // Старый обработчик замкнут на прежний isLoaded: сверяем также активный период.
    if (!isLoaded || activeLoadKey.current !== loadKey) return;
    const next = { done, problems, focus, [field]: value };
    changeField(field, value);
    // Сериализуем: быстрые коммиты не должны пересекаться в check→set
    // (двойные started/completed) и перезаписывать поля друг друга.
    const task = () => persist(next);
    persistQueue.current = persistQueue.current.then(task, task);
  }

  // Неделя: дополнительные поля под «+ добавить ещё», ранее заполненные
  // видны сразу. Месяц/год — прежний UI, все поля открыты.
  const showExtra = kind !== "week" || extraOpen || problems.trim().length > 0 || focus.trim().length > 0;

  return (
    <View style={[styles.card, { backgroundColor: theme.card, borderColor: theme.border }]}>
      <View style={styles.titleRow}>
        <Text style={[styles.sectionTitle, { color: theme.mutedForeground }]}>{copy.title}</Text>
      </View>

      {!isLoaded && !isFailed && (
        <View style={styles.statusRow}>
          <ActivityIndicator size="small" color={theme.mutedForeground} />
          <Text style={[styles.statusText, { color: theme.mutedForeground }]}>Загружаем запись…</Text>
        </View>
      )}

      {isFailed && (
        <View style={styles.statusRow}>
          <Text style={[styles.statusText, { color: theme.mutedForeground }]}>
            Не удалось загрузить запись. Ничего не изменено.
          </Text>
          <Pressable onPress={() => setAttempt((n) => n + 1)} hitSlop={8} style={styles.moreBtn}>
            <Text style={[styles.moreText, { color: theme.primary }]}>Повторить</Text>
          </Pressable>
        </View>
      )}

      {isLoaded && (
        <>
          <Text style={[styles.fieldLabel, { color: theme.mutedForeground }]}>{copy.impressionsLabel}</Text>
          <TextInput
            style={[styles.input, { backgroundColor: theme.secondary, color: theme.foreground }]}
            value={done}
            onChangeText={(value) => changeField("done", value)}
            onEndEditing={(e) => commitField("done", e.nativeEvent.text)}
            placeholder={copy.impressionsPlaceholder}
            placeholderTextColor={theme.mutedForeground}
            multiline
          />

          {!showExtra && (
            <Pressable onPress={() => setExtraOpen(true)} hitSlop={8} style={styles.moreBtn}>
              <Text style={[styles.moreText, { color: theme.primary }]}>+ добавить ещё</Text>
            </Pressable>
          )}

          {showExtra && (
            <>
              <Text style={[styles.fieldLabel, { color: theme.mutedForeground }]}>{copy.unexpectedLabel}</Text>
              <TextInput
                style={[styles.input, { backgroundColor: theme.secondary, color: theme.foreground }]}
                value={problems}
                onChangeText={(value) => changeField("problems", value)}
                onEndEditing={(e) => commitField("problems", e.nativeEvent.text)}
                placeholder={copy.unexpectedPlaceholder}
                placeholderTextColor={theme.mutedForeground}
                multiline
              />

              <Text style={[styles.fieldLabel, { color: theme.mutedForeground }]}>{copy.focusLabel}</Text>
              <TextInput
                style={[styles.input, { backgroundColor: theme.secondary, color: theme.foreground }]}
                value={focus}
                onChangeText={(value) => changeField("focus", value)}
                onEndEditing={(e) => commitField("focus", e.nativeEvent.text)}
                placeholder="Одно главное, что берёшь с собой"
                placeholderTextColor={theme.mutedForeground}
              />
            </>
          )}
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: 18, borderWidth: 1, padding: 16, gap: 8 },
  titleRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  sectionTitle: { fontSize: 11, fontWeight: "700", letterSpacing: 0.6, textTransform: "uppercase" },
  streakChip: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 12 },
  streakChipText: { fontSize: 12, fontWeight: "700" },
  fieldLabel: { fontSize: 12, fontWeight: "600", marginTop: 6 },
  input: { borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10, fontSize: 15, minHeight: 44 },
  statusRow: { flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 10 },
  statusText: { fontSize: 13, flexShrink: 1 },
  moreBtn: { paddingVertical: 6, alignSelf: "flex-start" },
  moreText: { fontSize: 13, fontWeight: "600" },
});
