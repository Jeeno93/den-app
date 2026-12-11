/**
 * ReflectionBlock — гейт ввода до успешной загрузки периода.
 *
 * Блокер (независимое ревью): пользователь мог печатать в поля до того, как
 * период загружен из хранилища. Ранний blur отбрасывался (коммит запрещён), а
 * поздний ответ загрузки перезаписывал ввод в state — молчаливая потеря записи.
 *
 * Тест гоняет настоящий ReflectionBlock.tsx. Ни jest, ни react-test-renderer в
 * workspace нет, поэтому файл компилирует исходник через @babel/core (он уже в
 * artifacts/den/node_modules: plugin-transform-typescript + plugin-transform-react-jsx,
 * classic runtime) и подменяет все импорты моками (React-хуки, RN-примитивы,
 * AsyncStorage, amplitude, colors, storage). Пакеты не добавляются.
 *
 * Запуск:  node artifacts/den/tests/reflection-block.gate.test.mjs
 * Опционально: REFLECTION_SRC=<путь> — проверить другой вариант исходника
 * (так воспроизведён блокер на версии до исправления).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const TEST_DIR = path.dirname(fileURLToPath(import.meta.url));
const DEN_ROOT = path.resolve(TEST_DIR, "..");
const SRC =
  process.env.REFLECTION_SRC || path.join(DEN_ROOT, "src/components/ReflectionBlock.tsx");

const req = createRequire(path.join(DEN_ROOT, "package.json"));
const babel = req("@babel/core");

/**
 * Плагины Babel живут только в pnpm-store (не хойстятся в node_modules), поэтому
 * ищем каталог пакета в store по префиксу. Ничего не устанавливаем.
 */
function resolvePacked(name) {
  try {
    return req.resolve(name);
  } catch {}
  // pnpm-store лежит в корне workspace, поэтому идём вверх от artifacts/den.
  const stores = [];
  let dir = DEN_ROOT;
  for (let i = 0; i < 6; i += 1) {
    const candidate = path.join(dir, "node_modules/.pnpm");
    if (existsSync(candidate)) stores.push(candidate);
    const parent = path.dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  const prefix = "@babel+" + name.slice("@babel/".length);
  for (const store of stores) {
    for (const dir of readdirSync(store)) {
      if (!dir.startsWith(prefix + "@")) continue;
      const candidate = path.join(store, dir, "node_modules", name);
      if (existsSync(candidate)) return candidate;
    }
  }
  throw new Error(`не найден ${name} ни в node_modules, ни в pnpm-store`);
}

// ─────────────────────────── мини-рантайм React ────────────────────────────
// Только useState/useRef/useEffect — ровно то, что использует компонент.
// Семантика повторяет React там, где это важно тесту: слоты хуков живут на
// инстансе, setState вне рендера помечает инстанс «грязным», эффекты
// выполняются после рендера и перезапускаются по deps.
const RB = (() => {
  let current = null;

  const host = (kind) => ({ __kind: kind });
  const Fragment = { __kind: "Fragment" };

  function createElement(type, props, ...children) {
    const p = { ...(props || {}) };
    if (children.length === 1) p.children = children[0];
    else if (children.length > 1) p.children = children;
    return { type, props: p };
  }

  function useState(initial) {
    const inst = current;
    const slot = (inst.hooks[inst.idx] ||= {});
    inst.idx += 1;
    if (!("state" in slot)) slot.state = typeof initial === "function" ? initial() : initial;
    const set = (v) => {
      const next = typeof v === "function" ? v(slot.state) : v;
      if (!Object.is(next, slot.state)) {
        slot.state = next;
        inst.dirty = true;
      }
    };
    return [slot.state, set];
  }

  function useRef(initial) {
    const inst = current;
    const slot = (inst.hooks[inst.idx] ||= {});
    inst.idx += 1;
    if (!("ref" in slot)) slot.ref = { current: initial };
    return slot.ref;
  }

  function useEffect(fn, deps) {
    const inst = current;
    const slot = (inst.hooks[inst.idx] ||= {});
    inst.idx += 1;
    const prev = slot.deps;
    const changed =
      !prev ||
      !deps ||
      prev.length !== deps.length ||
      deps.some((d, i) => !Object.is(d, prev[i]));
    if (changed) inst.pendingEffects.push({ slot, fn, deps });
  }

  function renderInst(inst) {
    inst.dirty = false;
    inst.idx = 0;
    inst.pendingEffects = [];
    const prev = current;
    current = inst;
    try {
      inst.tree = inst.Comp(inst.props);
    } finally {
      current = prev;
    }
    const pending = inst.pendingEffects;
    inst.pendingEffects = [];
    for (const { slot, fn, deps } of pending) {
      if (typeof slot.cleanup === "function") slot.cleanup();
      slot.cleanup = undefined;
      const cleanup = fn();
      slot.cleanup = typeof cleanup === "function" ? cleanup : undefined;
      slot.deps = deps;
    }
    return inst.tree;
  }

  function mount(Comp, props) {
    const inst = { Comp, props, hooks: [], idx: 0, dirty: false, pendingEffects: [], tree: null };
    renderInst(inst);
    return inst;
  }

  function updateProps(inst, props) {
    inst.props = props;
    renderInst(inst);
    return inst;
  }

  /** Дать отработать промисам и досвести рендер до устойчивого состояния. */
  async function settle(inst, iterations = 80) {
    for (let i = 0; i < iterations; i += 1) {
      await Promise.resolve();
      await new Promise((r) => setImmediate(r));
      await Promise.resolve();
      if (!inst.dirty) return;
      renderInst(inst);
    }
    throw new Error("settle: рендер не сошёлся");
  }

  /** Только прокрутить микрозадачи (без перерисовки). */
  async function tick(times = 4) {
    for (let i = 0; i < times; i += 1) {
      await Promise.resolve();
      await new Promise((r) => setImmediate(r));
    }
  }

  function unmount(inst) {
    for (const slot of inst.hooks) {
      if (slot && typeof slot.cleanup === "function") slot.cleanup();
    }
  }

  function walk(node, visit) {
    if (node === null || node === undefined || typeof node === "boolean") return;
    if (Array.isArray(node)) {
      for (const child of node) walk(child, visit);
      return;
    }
    if (typeof node === "string" || typeof node === "number") {
      visit({ text: String(node) });
      return;
    }
    if (typeof node !== "object" || !node.type) return;
    const entry = { type: node.type, props: node.props };
    visit(entry);
    walk(node.props?.children, visit);
  }

  function textOf(inst) {
    const parts = [];
    walk(inst.tree, (e) => {
      if (e.text !== undefined) parts.push(e.text);
    });
    return parts.join(" | ");
  }

  function elementsOfType(inst, kind) {
    const out = [];
    walk(inst.tree, (e) => {
      if (e.type && e.type.__kind === kind) out.push(e);
    });
    return out;
  }

  const TextInput = host("TextInput");
  const Pressable = host("Pressable");

  return {
    // react
    createElement,
    Fragment,
    useState,
    useEffect,
    useLayoutEffect: useEffect,
    useRef,
    // react-native примитивы
    View: host("View"),
    Text: host("Text"),
    TextInput,
    Pressable,
    ActivityIndicator: host("ActivityIndicator"),
    StyleSheet: { create: (s) => s },
    // управление из теста
    mount,
    updateProps,
    settle,
    tick,
    unmount,
    textOf,
    elementsOfType,
    fields: (inst) => elementsOfType(inst, "TextInput").map((e) => e.props),
    buttons: (inst) => elementsOfType(inst, "Pressable").map((e) => e.props),
    lastFieldProps: (inst) => elementsOfType(inst, "TextInput").map((e) => e.props),
  };
})();

// ─────────────────────────── моки внешних модулей ──────────────────────────
const storageMock = {
  /** (kind, period) => Promise<reflection|null> — тест подменяет под сценарий. */
  getImpl: async () => null,
  getCalls: [],
  weekSaves: [],
  periodSaves: [],
  reset() {
    this.getImpl = async () => null;
    this.getCalls = [];
    this.weekSaves = [];
    this.periodSaves = [];
  },
};

const asyncStorageMock = {
  map: new Map(),
  reset() {
    this.map = new Map();
  },
  async getItem(k) {
    return this.map.has(k) ? this.map.get(k) : null;
  },
  async setItem(k, v) {
    this.map.set(k, String(v));
  },
  async removeItem(k) {
    this.map.delete(k);
  },
  async getAllKeys() {
    return [...this.map.keys()];
  },
};

const amplitudeMock = {
  events: [],
  reset() {
    this.events = [];
  },
  track(name, props) {
    this.events.push({ name, props });
  },
  names() {
    return this.events.map((e) => e.name);
  },
};

const colors = {
  foreground: "#fff",
  card: "#0D1117",
  primary: "#5EE6A8",
  secondary: "#10141A",
  mutedForeground: "#6B7585",
  border: "rgba(255,255,255,0.08)",
};

const MOCKS = {
  react: { default: RB, ...RB },
  "react-native": {
    View: RB.View,
    Text: RB.Text,
    TextInput: RB.TextInput,
    Pressable: RB.Pressable,
    ActivityIndicator: RB.ActivityIndicator,
    StyleSheet: RB.StyleSheet,
  },
  "@react-native-async-storage/async-storage": { default: asyncStorageMock },
  "@amplitude/analytics-react-native": amplitudeMock,
  "@/constants/colors": { ...colors, default: colors },
  "@/src/data/defaultTags": { defaultPlaces: [], defaultActivities: [] },
  "@/src/utils/photoStorage": {},
  "@/src/storage/storage": {
    async getReflection(weekStart) {
      storageMock.getCalls.push(["week", weekStart]);
      return storageMock.getImpl("week", weekStart);
    },
    async getPeriodReflection(kind, period) {
      storageMock.getCalls.push([kind, period]);
      return storageMock.getImpl(kind, period);
    },
    async saveReflection(reflection) {
      storageMock.weekSaves.push(reflection);
    },
    async savePeriodReflection(reflection) {
      storageMock.periodSaves.push(reflection);
    },
  },
};

// Инъекция моков вместо ESM-импортов (пакетов не добавляем, CJS-трансформ не нужен).
let mockUid = 0;
function moduleBindings(clause, source) {
  mockUid += 1;
  const alias = `__mock${mockUid}`;
  const mock = `__RB_MOCKS__[${JSON.stringify(source)}]`;
  const parts = [clause.trim()];
  let code = `const ${alias} = ${mock};\n`;
  const namespace = /^\*\s+as\s+(\w+)$/.exec(clause.trim());
  if (namespace) return `${code}const ${namespace[1]} = ${alias};\n`;
  const def = /^([A-Za-z_$][\w$]*)/.exec(parts[0]);
  if (def) {
    code += `const ${def[1]} = ${alias}.default;\n`;
    parts[0] = parts[0].slice(def[0].length).replace(/^,\s*/, "");
  }
  const named = /\{([\s\S]*)\}/.exec(parts.join(""));
  if (named) {
    const list = named[1]
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    for (const spec of list) {
      code += `const ${spec} = ${alias}[${JSON.stringify(spec)}];\n`;
    }
  }
  return code;
}

function transform(src, filename) {
  const out = babel.transformSync(src, {
    filename,
    configFile: false,
    babelrc: false,
    sourceType: "module",
    plugins: [
      [resolvePacked("@babel/plugin-transform-typescript"), { isTSX: true, allExtensions: true }],
      [resolvePacked("@babel/plugin-transform-react-jsx"), { runtime: "classic" }],
    ],
  });
  return out.code.replace(
    /^import\s+([^;]+?)\s+from\s+"([^"]+)";\s*$/gm,
    (m, clause, source) => moduleBindings(clause, source),
  );
}

globalThis.__RB_MOCKS__ = MOCKS;

function importSource(filename) {
  const code = transform(readFileSync(filename, "utf8"), filename);
  return import("data:text/javascript;base64," + Buffer.from(code, "utf8").toString("base64"));
}

const realStorage = await importSource(path.join(DEN_ROOT, "src/storage/storage.ts"));
const { ReflectionBlock } = await importSource(SRC);

// ─────────────────────────────── примитивы ────────────────────────────────
const theme = colors;

function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function resetAll() {
  storageMock.reset();
  asyncStorageMock.reset();
  amplitudeMock.reset();
}

/** Ответ хранилища для недели: {done, problems, nextWeekFocus}. */
function weekReflection(done, problems = "", focus = "") {
  return {
    weekStart: "2026-11-30",
    done,
    wins: [],
    problems,
    nextWeekFocus: focus,
    createdAt: "2026-11-30T10:00:00.000Z",
    updatedAt: "2026-11-30T10:00:00.000Z",
  };
}

/** Ответ хранилища для месяца/года: {done, problems, nextFocus}. */
function periodReflection(kind, period, done, problems = "", focus = "") {
  return {
    kind,
    period,
    done,
    wins: [],
    problems,
    nextFocus: focus,
    createdAt: "2026-11-30T10:00:00.000Z",
    updatedAt: "2026-11-30T10:00:00.000Z",
  };
}

const WEEK_A = "2026-11-30";
const WEEK_B = "2026-12-07";

async function mountBlock(props, getImpl) {
  storageMock.getImpl = getImpl;
  const inst = RB.mount(ReflectionBlock, props);
  await RB.settle(inst);
  return inst;
}

// ──────────────────────────────── сценарии ────────────────────────────────
test("блокер: до успешной загрузки поля не принимают ввод и не коммитят", async () => {
  resetAll();
  const load = deferred();
  const inst = await mountBlock(
    { kind: "week", period: WEEK_A, theme },
    () => load.promise,
  );

  // Загрузка ещё идёт: редактируемых полей нет вообще — ввод невозможен.
  assert.equal(RB.fields(inst).length, 0, "до загрузки не должно быть TextInput");
  assert.match(RB.textOf(inst), /Загружаем/, "должно быть видно состояние загрузки");
  assert.equal(storageMock.weekSaves.length, 0);
  assert.equal(storageMock.periodSaves.length, 0);
  assert.deepEqual(amplitudeMock.names(), []);

  load.resolve(weekReflection("сервер: неделя"));
  await RB.settle(inst);

  const [done] = RB.fields(inst);
  assert.equal(done.value, "сервер: неделя");
  assert.equal(RB.textOf(inst).includes("Загружаем"), false);
  assert.equal(storageMock.weekSaves.length, 0, "загрузка не пишет в хранилище");
});

test("блокер: набранное до загрузки не исчезает молча (ввод недоступен)", async () => {
  resetAll();
  const load = deferred();
  const inst = await mountBlock({ kind: "week", period: WEEK_A, theme }, () => load.promise);

  // Пробуем печатать: обработчиков ввода нет, коммитов нет.
  assert.deepEqual(RB.fields(inst), []);
  assert.equal(RB.buttons(inst).length, 0, "до загрузки даже «+ добавить ещё» недоступно");

  // Ранний blur тоже некому вызвать; после ответа в поле лежит серверное значение.
  load.resolve(weekReflection("сервер: неделя"));
  await RB.settle(inst);
  assert.equal(RB.fields(inst)[0].value, "сервер: неделя");
  assert.equal(storageMock.weekSaves.length, 0);
});

test("первый рендер после смены периода уже закрыт (без ожидания useEffect)", async () => {
  resetAll();
  const inst = await mountBlock({ kind: "week", period: WEEK_A, theme }, async () =>
    weekReflection("данные A", "проблема A", "фокус A"),
  );
  assert.equal(RB.fields(inst)[0].value, "данные A");

  // Смена периода: ответ для B задерживаем.
  const loadB = deferred();
  storageMock.getImpl = (kind, period) => (period === WEEK_B ? loadB.promise : Promise.resolve(weekReflection("данные A")));

  // Синхронный рендер с новыми props — без единого await.
  RB.updateProps(inst, { kind: "week", period: WEEK_B, theme });

  const texts = RB.textOf(inst);
  assert.equal(RB.fields(inst).length, 0, "сразу после смены периода ввод закрыт");
  assert.equal(texts.includes("данные A"), false, "данные периода A не показываются под периодом B");
  assert.match(texts, /Загружаем/);

  await RB.settle(inst);
  assert.equal(storageMock.weekSaves.length, 0);

  loadB.resolve(weekReflection("данные B", "проблема B", "фокус B"));
  await RB.settle(inst);
  const values = RB.fields(inst).map((f) => f.value);
  assert.deepEqual(values, ["данные B", "проблема B", "фокус B"]);
});

test("поздний ответ прошлого периода не перезаписывает текущий", async () => {
  resetAll();
  const loadA = deferred();
  const loadB = deferred();
  storageMock.getImpl = (kind, period) => (period === WEEK_A ? loadA.promise : loadB.promise);

  const inst = RB.mount(ReflectionBlock, { kind: "week", period: WEEK_A, theme });
  await RB.settle(inst);

  RB.updateProps(inst, { kind: "week", period: WEEK_B, theme });
  await RB.settle(inst);

  loadB.resolve(weekReflection("данные B", "проблема B", "фокус B"));
  await RB.settle(inst);
  assert.deepEqual(RB.fields(inst).map((f) => f.value), ["данные B", "проблема B", "фокус B"]);

  // Ответ A приходит после B — он не должен ни появиться, ни сохраниться.
  loadA.resolve(weekReflection("данные A", "проблема A", "фокус A"));
  await RB.settle(inst);

  assert.deepEqual(RB.fields(inst).map((f) => f.value), ["данные B", "проблема B", "фокус B"]);
  assert.equal(storageMock.weekSaves.length, 0);
  assert.deepEqual(amplitudeMock.names(), []);
});

test("поздний blur поля, отрисованного до смены периода, не пишет в новый период", async () => {
  resetAll();
  const inst = await mountBlock({ kind: "week", period: WEEK_A, theme }, async () =>
    weekReflection("данные A", "проблема A", "фокус A"),
  );
  const staleField = RB.fields(inst)[0];
  const queueRefs = inst.hooks.map((slot) => slot.ref).filter((ref) => ref?.current instanceof Promise);
  assert.equal(queueRefs.length, 1, "найдена очередь сохранений компонента");
  const [queue] = queueRefs;
  staleField.onEndEditing({ nativeEvent: { text: "ответ A" } });
  // Допустимый коммит уже в очереди: переход не должен отменять его.
  const loadB = deferred();
  storageMock.getImpl = (_, period) =>
    period === WEEK_B ? loadB.promise : Promise.resolve(weekReflection("данные A"));
  RB.updateProps(inst, { kind: "week", period: WEEK_B, theme });
  assert.deepEqual(RB.fields(inst), []);

  // Вызываем обработчик из рендера A, пока B ещё грузится.
  const queuedA = queue.current;
  staleField.onEndEditing({ nativeEvent: { text: "поздний blur A" } });
  loadB.resolve(null);
  await queue.current;
  await RB.settle(inst);

  assert.equal(queue.current, queuedA, "поздний blur не ставит новый коммит в очередь");
  assert.deepEqual(storageMock.weekSaves.map((entry) => entry.weekStart), [WEEK_A]);
  assert.equal(storageMock.weekSaves[0].done, "ответ A");
  staleField.onChangeText("поздний ввод A");
  staleField.onEndEditing({ nativeEvent: { text: "blur после загрузки B" } });
  await queue.current;
  await RB.settle(inst);
  assert.equal(queue.current, queuedA, "старое поле игнорируется и после загрузки B");
  assert.deepEqual(RB.fields(inst).map((field) => field.value), [""]);

  RB.fields(inst)[0].onChangeText("ответ B");
  await RB.settle(inst);
  RB.fields(inst)[0].onEndEditing({ nativeEvent: { text: "ответ B" } });
  await queue.current;
  await RB.settle(inst);
  assert.deepEqual(storageMock.weekSaves.map((entry) => entry.weekStart), [WEEK_A, WEEK_B]);
  const [, savedB] = storageMock.weekSaves;
  assert.deepEqual([savedB.done, savedB.problems, savedB.nextWeekFocus], ["ответ B", "", ""]);
});

test("после загрузки обычное сохранение недели: формат записи и условия событий", async () => {
  resetAll();
  const inst = await mountBlock({ kind: "week", period: WEEK_A, theme }, async () => null);

  assert.equal(RB.fields(inst).length, 1, "для пустой недели показано только «впечатления»");

  // Коммит первого поля: started (первое непустое), completed ещё нет.
  RB.fields(inst)[0].onChangeText("первая неделя");
  RB.fields(inst)[0].onEndEditing({ nativeEvent: { text: "первая неделя" } });
  await RB.settle(inst);
  await RB.tick();

  assert.equal(storageMock.weekSaves.length, 1);
  const saved = storageMock.weekSaves[0];
  assert.deepEqual(Object.keys(saved).sort(), [
    "createdAt",
    "done",
    "nextWeekFocus",
    "problems",
    "updatedAt",
    "weekStart",
    "wins",
  ]);
  assert.equal(saved.weekStart, WEEK_A);
  assert.equal(saved.done, "первая неделя");
  assert.deepEqual(saved.wins, []);
  assert.equal(saved.problems, "");
  assert.equal(saved.nextWeekFocus, "");
  assert.match(saved.createdAt, /^\d{4}-\d{2}-\d{2}T[\d:.]+Z$/);
  assert.deepEqual(amplitudeMock.events, [
    { name: "weekly_reflection_started", props: { week_start: WEEK_A } },
  ]);

  // «+ добавить ещё» открывает доп. поля.
  assert.equal(RB.buttons(inst).length, 1);
  RB.buttons(inst)[0].onPress();
  await RB.settle(inst);
  assert.equal(RB.fields(inst).length, 3);

  // Заполняем фокус → completed (done + focus), ровно один раз.
  RB.fields(inst)[2].onChangeText("фокус на следующую");
  RB.fields(inst)[2].onEndEditing({ nativeEvent: { text: "фокус на следующую" } });
  await RB.settle(inst);
  await RB.tick();

  assert.equal(storageMock.weekSaves.length, 2);
  assert.equal(storageMock.weekSaves[1].done, "первая неделя");
  assert.equal(storageMock.weekSaves[1].nextWeekFocus, "фокус на следующую");
  assert.deepEqual(amplitudeMock.names(), ["weekly_reflection_started", "weekly_reflection_completed"]);

  // Повторный blur не дублирует события (ключи воронки в AsyncStorage).
  RB.fields(inst)[2].onEndEditing({ nativeEvent: { text: "фокус на следующую" } });
  await RB.settle(inst);
  await RB.tick();
  assert.deepEqual(amplitudeMock.names(), ["weekly_reflection_started", "weekly_reflection_completed"]);
});

test("неделя с ранее заполненными полями показывает их сразу и сохраняет wins", async () => {
  resetAll();
  const inst = await mountBlock({ kind: "week", period: WEEK_A, theme }, async () => ({
    ...weekReflection("давние впечатления", "давние проблемы", "давний фокус"),
    wins: ["победа-1"],
  }));

  assert.equal(RB.fields(inst).length, 3, "заполненные доп. поля видны без «+ добавить ещё»");
  assert.equal(RB.buttons(inst).length, 0);

  RB.fields(inst)[1].onEndEditing({ nativeEvent: { text: "новые проблемы" } });
  await RB.settle(inst);
  await RB.tick();
  assert.equal(storageMock.weekSaves.length, 1);
  assert.deepEqual(storageMock.weekSaves[0].wins, ["победа-1"]);
  assert.equal(storageMock.weekSaves[0].problems, "новые проблемы");
});

test("месяц: гейт загрузки, все поля, формат записи и события", async () => {
  resetAll();
  const load = deferred();
  const inst = await mountBlock({ kind: "month", period: "2026-11", theme }, () => load.promise);

  assert.equal(RB.fields(inst).length, 0, "до загрузки месяца ввода нет");
  assert.match(RB.textOf(inst), /Загружаем/);

  load.resolve(periodReflection("month", "2026-11", "месяц прошёл", "сбой", "фокус месяца"));
  await RB.settle(inst);

  assert.deepEqual(RB.fields(inst).map((f) => f.value), ["месяц прошёл", "сбой", "фокус месяца"]);

  RB.fields(inst)[0].onEndEditing({ nativeEvent: { text: "месяц прошёл!" } });
  await RB.settle(inst);
  await RB.tick();

  assert.equal(storageMock.periodSaves.length, 1);
  const saved = storageMock.periodSaves[0];
  assert.deepEqual(Object.keys(saved).sort(), [
    "createdAt",
    "done",
    "kind",
    "nextFocus",
    "period",
    "problems",
    "updatedAt",
    "wins",
  ]);
  assert.equal(saved.kind, "month");
  assert.equal(saved.period, "2026-11");
  assert.equal(saved.nextFocus, "фокус месяца");
  assert.deepEqual(amplitudeMock.events, [
    { name: "monthly_reflection_started", props: { month: "2026-11" } },
    { name: "monthly_reflection_completed", props: { month: "2026-11" } },
  ]);
});

test("год: гейт загрузки и сохранение после неё", async () => {
  resetAll();
  const inst = await mountBlock({ kind: "year", period: "2026", theme }, async () =>
    periodReflection("year", "2026", "год прошёл", "", "фокус года"),
  );

  assert.deepEqual(RB.fields(inst).map((f) => f.value), ["год прошёл", "", "фокус года"]);

  RB.fields(inst)[2].onEndEditing({ nativeEvent: { text: "фокус года!" } });
  await RB.settle(inst);
  await RB.tick();
  assert.equal(storageMock.periodSaves.length, 1);
  assert.equal(storageMock.periodSaves[0].kind, "year");
  assert.equal(storageMock.periodSaves[0].nextFocus, "фокус года!");
  // Семантика HEAD: ключи воронки живут в AsyncStorage и в тесте пусты —
  // загруженное содержимое записи их не выставляет. Первый же коммит с
  // непустыми done+focus даёт оба события, как в сценарии месяца.
  assert.deepEqual(amplitudeMock.names(), [
    "yearly_reflection_started",
    "yearly_reflection_completed",
  ]);
});

for (const [kind, period, reflection, fieldCount] of [
  ["week", WEEK_A, weekReflection("после повтора"), 1],
  ["month", "2026-11", periodReflection("month", "2026-11", "после повтора"), 3],
]) {
  test(`${kind}: ошибка AsyncStorage через настоящий storage закрывает ввод до повтора`, async (t) => {
    resetAll();
    const key = `${kind}_${period}`;
    const read = kind === "week"
      ? () => realStorage.getReflection(period)
      : () => realStorage.getPeriodReflection(kind, period);
    assert.equal(await read(), null, "отсутствующий ключ — не ошибка");

    const raw = JSON.stringify(reflection);
    asyncStorageMock.map.set(key, raw);
    const failure = new Error("AsyncStorage недоступен");
    const getItem = t.mock.method(asyncStorageMock, "getItem", async () => { throw failure; });
    await assert.rejects(read, (error) => error === failure);

    const inst = await mountBlock({ kind, period, theme }, read);
    assert.deepEqual(getItem.mock.calls.map((call) => call.arguments), [[key], [key]]);
    assert.equal(RB.fields(inst).length, 0, "при ошибке поля недоступны");
    assert.match(RB.textOf(inst), /Не удалось загрузить/);
    const buttons = RB.buttons(inst);
    assert.equal(buttons.length, 1, "есть кнопка повтора");

    getItem.mock.restore();
    buttons[0].onPress();
    await RB.settle(inst);

    assert.equal(RB.fields(inst).length, fieldCount);
    assert.equal(RB.fields(inst)[0].value, "после повтора");
    assert.doesNotMatch(RB.textOf(inst), /Не удалось загрузить/);
    assert.deepEqual(storageMock.weekSaves, []);
    assert.deepEqual(storageMock.periodSaves, []);
    assert.deepEqual([...asyncStorageMock.map], [[key, raw]]);
    assert.deepEqual(amplitudeMock.names(), []);
    RB.unmount(inst);
  });
}
