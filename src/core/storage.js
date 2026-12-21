// 本機存檔：最高分、金幣錢包（可用於商店升級、天賦、時裝與復活）、遊玩次數、靜音設定、已購買的永久升級、角色時裝與天賦等級。
// backend 可傳入 localStorage 或測試用的假物件；若儲存失敗會自動退回記憶體。
export const SAVE_KEY = 'neon-runner-save-v1';

export const DEFAULT_SAVE = Object.freeze({
  bestScore: 0,
  totalCoins: 0,
  runs: 0,
  muted: false,
  upgrades: Object.freeze([]),
  skins: Object.freeze([]), // 第十一版：已購買的時裝 id（不含預設 default）
  skin: 'default', // 第十一版：目前穿著的時裝 id
  talents: Object.freeze({}), // 第十二版：天賦等級表 { id: level }（只存 > 0 的等級）
});

const UPGRADE_ID_RE = /^[a-z][a-zA-Z0-9]{0,23}$/;
const MAX_UPGRADES = 12;
const MAX_SKINS = 24;
const MAX_TALENT_KEYS = 16;
const MAX_TALENT_LEVEL = 20;

function toNonNegativeInt(value) {
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0) return 0;
  return Math.floor(n);
}

function cleanUpgrades(value) {
  if (!Array.isArray(value)) return [];
  const seen = new Set();
  const out = [];
  for (const id of value) {
    if (typeof id !== 'string' || !UPGRADE_ID_RE.test(id) || seen.has(id)) continue;
    seen.add(id);
    out.push(id);
    if (out.length >= MAX_UPGRADES) break;
  }
  return out;
}

function cleanSkins(value) {
  if (!Array.isArray(value)) return [];
  const seen = new Set();
  const out = [];
  for (const id of value) {
    if (typeof id !== 'string' || !UPGRADE_ID_RE.test(id) || id === 'default' || seen.has(id)) continue;
    seen.add(id);
    out.push(id);
    if (out.length >= MAX_SKINS) break;
  }
  return out;
}

// 第十二版：清洗天賦等級表（只留合法 id、正整數等級，上限 20 級、最多 16 項）
function cleanTalents(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  const out = {};
  let count = 0;
  for (const [id, raw] of Object.entries(value)) {
    if (!UPGRADE_ID_RE.test(id)) continue;
    const lv = Number(raw);
    if (!Number.isFinite(lv) || lv <= 0) continue;
    out[id] = Math.min(MAX_TALENT_LEVEL, Math.floor(lv));
    count += 1;
    if (count >= MAX_TALENT_KEYS) break;
  }
  return out;
}

function defaultSave() {
  return { ...DEFAULT_SAVE, upgrades: [], skins: [], talents: {} };
}

export function sanitizeSave(raw) {
  if (!raw || typeof raw !== 'object') return defaultSave();
  const skins = cleanSkins(raw.skins);
  const skin = typeof raw.skin === 'string' && (raw.skin === 'default' || skins.includes(raw.skin)) ? raw.skin : 'default';
  return {
    bestScore: toNonNegativeInt(raw.bestScore),
    totalCoins: toNonNegativeInt(raw.totalCoins),
    runs: toNonNegativeInt(raw.runs),
    muted: raw.muted === true,
    upgrades: cleanUpgrades(raw.upgrades),
    skins,
    skin,
    talents: cleanTalents(raw.talents),
  };
}

export function createStorage(backend = null) {
  const memory = new Map();

  function readRaw(key) {
    if (memory.has(key)) return memory.get(key);
    try {
      const value = backend?.getItem?.(key);
      return value ?? null;
    } catch {
      return null;
    }
  }

  function writeRaw(key, value) {
    memory.set(key, value);
    try {
      backend?.setItem?.(key, value);
    } catch {
      // 忽略（例如無痕模式或儲存空間已滿），記憶體版本仍可運作。
    }
  }

  function getState() {
    try {
      const parsed = JSON.parse(readRaw(SAVE_KEY) ?? 'null');
      return sanitizeSave(parsed);
    } catch {
      return defaultSave();
    }
  }

  function save(next) {
    writeRaw(SAVE_KEY, JSON.stringify(next));
    return next;
  }

  return {
    getState,

    // 結算一局：更新最高分、金幣錢包、遊玩次數。回傳最新狀態與是否破紀錄。
    // countRun = false 用於「同局復活後再次結算」：只補上新收集的金幣與分數，不重複計算遊玩次數。
    submitRun({ score = 0, coins = 0, countRun = true } = {}) {
      const prev = getState();
      const cleanScore = toNonNegativeInt(score);
      const cleanCoins = toNonNegativeInt(coins);
      const isNewRecord = cleanScore > prev.bestScore;
      const next = save({
        bestScore: Math.max(prev.bestScore, cleanScore),
        totalCoins: prev.totalCoins + cleanCoins,
        runs: prev.runs + (countRun ? 1 : 0),
        muted: prev.muted,
        upgrades: prev.upgrades,
        skins: prev.skins,
        skin: prev.skin,
        talents: prev.talents,
      });
      return { ...next, isNewRecord };
    },

    // 金幣入帳（例如復活前先把本局金幣存入錢包）
    addCoins(amount = 0) {
      const prev = getState();
      const clean = toNonNegativeInt(amount);
      if (clean <= 0) return prev;
      return save({ ...prev, totalCoins: prev.totalCoins + clean });
    },

    // 花費金幣（復活用）。金幣不足時不扣款，回傳 { ok: false, state }。
    spendCoins(amount = 0) {
      const prev = getState();
      const clean = toNonNegativeInt(amount);
      if (clean <= 0 || prev.totalCoins < clean) return { ok: false, state: prev };
      const next = save({ ...prev, totalCoins: prev.totalCoins - clean });
      return { ok: true, state: next };
    },

    // 商店購買永久升級：金幣足夠且尚未擁有才扣款解鎖。
    buyUpgrade(id, price = 0) {
      const prev = getState();
      const cleanPrice = toNonNegativeInt(price);
      if (typeof id !== 'string' || !UPGRADE_ID_RE.test(id)) {
        return { ok: false, reason: 'invalid', state: prev };
      }
      if (prev.upgrades.includes(id)) return { ok: false, reason: 'owned', state: prev };
      if (cleanPrice <= 0 || prev.totalCoins < cleanPrice) {
        return { ok: false, reason: 'poor', state: prev };
      }
      if (prev.upgrades.length >= MAX_UPGRADES) return { ok: false, reason: 'full', state: prev };
      const next = save({
        ...prev,
        totalCoins: prev.totalCoins - cleanPrice,
        upgrades: [...prev.upgrades, id],
      });
      return { ok: true, state: next };
    },

    // 第十一版：金幣商店購買角色時裝（只改外觀）。金幣足夠且尚未擁有才扣款解鎖。
    buySkin(id, price = 0) {
      const prev = getState();
      const cleanPrice = toNonNegativeInt(price);
      if (typeof id !== 'string' || !UPGRADE_ID_RE.test(id) || id === 'default') {
        return { ok: false, reason: 'invalid', state: prev };
      }
      if (prev.skins.includes(id)) return { ok: false, reason: 'owned', state: prev };
      if (cleanPrice <= 0 || prev.totalCoins < cleanPrice) {
        return { ok: false, reason: 'poor', state: prev };
      }
      if (prev.skins.length >= MAX_SKINS) return { ok: false, reason: 'full', state: prev };
      const next = save({
        ...prev,
        totalCoins: prev.totalCoins - cleanPrice,
        skins: [...prev.skins, id],
      });
      return { ok: true, state: next };
    },

    // 第十一版：穿上已擁有的時裝（預設 default 永遠可用）
    equipSkin(id) {
      const prev = getState();
      if (typeof id !== 'string' || (id !== 'default' && !prev.skins.includes(id))) {
        return { ok: false, reason: 'locked', state: prev };
      }
      if (prev.skin === id) return { ok: true, state: prev };
      const next = save({ ...prev, skin: id });
      return { ok: true, state: next };
    },

    // 第十二版：金幣商店升級天賦（逐級扣款）。已達上限（max）、金幣不足（poor）或非法 id 都不扣款。
    buyTalent(id, cost = 0, maxLevel = 5) {
      const prev = getState();
      const cleanCost = toNonNegativeInt(cost);
      const capRaw = Number(maxLevel);
      const cap = Number.isFinite(capRaw) && capRaw >= 1 ? Math.min(MAX_TALENT_LEVEL, Math.floor(capRaw)) : 5;
      if (typeof id !== 'string' || !UPGRADE_ID_RE.test(id)) {
        return { ok: false, reason: 'invalid', state: prev };
      }
      const level = prev.talents[id] || 0;
      if (level >= cap) return { ok: false, reason: 'max', state: prev };
      if (cleanCost <= 0 || prev.totalCoins < cleanCost) {
        return { ok: false, reason: 'poor', state: prev };
      }
      const next = save({
        ...prev,
        totalCoins: prev.totalCoins - cleanCost,
        talents: { ...prev.talents, [id]: level + 1 },
      });
      return { ok: true, state: next };
    },

    setMuted(muted) {
      const prev = getState();
      return save({ ...prev, muted: muted === true });
    },

    reset() {
      memory.clear();
      try {
        backend?.removeItem?.(SAVE_KEY);
      } catch {
        // 忽略
      }
      return defaultSave();
    },
  };
}
