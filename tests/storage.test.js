import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_SAVE, SAVE_KEY, createStorage, sanitizeSave } from '../src/core/storage.js';

function fakeLocalStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    map,
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
  };
}

test('沒有存檔時回傳預設值', () => {
  const s = createStorage(fakeLocalStorage());
  assert.deepEqual(s.getState(), { ...DEFAULT_SAVE });
});

test('submitRun 更新最高分、累計金幣與次數', () => {
  const backend = fakeLocalStorage();
  const s = createStorage(backend);

  const first = s.submitRun({ score: 120, coins: 4 });
  assert.equal(first.bestScore, 120);
  assert.equal(first.totalCoins, 4);
  assert.equal(first.runs, 1);
  assert.equal(first.isNewRecord, true);

  const second = s.submitRun({ score: 80, coins: 3 });
  assert.equal(second.bestScore, 120, '較低分不應覆蓋最高分');
  assert.equal(second.totalCoins, 7);
  assert.equal(second.runs, 2);
  assert.equal(second.isNewRecord, false);

  const third = s.submitRun({ score: 300, coins: 10 });
  assert.equal(third.bestScore, 300);
  assert.equal(third.totalCoins, 17);
  assert.equal(third.runs, 3);
  assert.equal(third.isNewRecord, true);

  // 資料確實寫入 backend，可被新實例讀取
  const s2 = createStorage(backend);
  assert.equal(s2.getState().bestScore, 300);
  assert.equal(s2.getState().totalCoins, 17);
  assert.equal(s2.getState().runs, 3);
});

test('同分不算破紀錄；0 分不算破紀錄', () => {
  const s = createStorage(fakeLocalStorage());
  assert.equal(s.submitRun({ score: 0, coins: 0 }).isNewRecord, false);
  s.submitRun({ score: 50, coins: 1 });
  assert.equal(s.submitRun({ score: 50, coins: 2 }).isNewRecord, false);
});

test('setMuted 保存靜音設定，且不影響其他欄位', () => {
  const s = createStorage(fakeLocalStorage());
  s.submitRun({ score: 77, coins: 2 });
  const st = s.setMuted(true);
  assert.equal(st.muted, true);
  assert.equal(st.bestScore, 77);
  assert.equal(st.totalCoins, 2);
  assert.equal(s.getState().muted, true);
  s.setMuted(false);
  assert.equal(s.getState().muted, false);
});

test('壞掉的 JSON 或非法數值會被安全處理', () => {
  const broken = createStorage(fakeLocalStorage({ [SAVE_KEY]: '{not json' }));
  assert.deepEqual(broken.getState(), { ...DEFAULT_SAVE });

  assert.deepEqual(sanitizeSave(null), { ...DEFAULT_SAVE });
  assert.deepEqual(sanitizeSave({ bestScore: -5, totalCoins: 'abc', runs: 2.9, muted: 'yes' }), {
    bestScore: 0,
    totalCoins: 0,
    runs: 2,
    muted: false,
    upgrades: [],
  });
  assert.deepEqual(sanitizeSave({ bestScore: 12.7, totalCoins: 3, runs: 1, muted: true }), {
    bestScore: 12,
    totalCoins: 3,
    runs: 1,
    muted: true,
    upgrades: [],
  });
});

test('backend 拋出例外時退回記憶體儲存，不讓遊戲崩潰', () => {
  const hostile = {
    getItem() { throw new Error('SecurityError'); },
    setItem() { throw new Error('QuotaExceededError'); },
    removeItem() { throw new Error('nope'); },
  };
  const s = createStorage(hostile);
  assert.deepEqual(s.getState(), { ...DEFAULT_SAVE });
  const r = s.submitRun({ score: 42, coins: 1 });
  assert.equal(r.bestScore, 42);
  assert.equal(s.getState().bestScore, 42, '記憶體版本仍可讀到刚才的資料');
  assert.equal(s.getState().totalCoins, 1);
});

test('reset 清除存檔', () => {
  const backend = fakeLocalStorage();
  const s = createStorage(backend);
  s.submitRun({ score: 10, coins: 1 });
  s.reset();
  assert.deepEqual(s.getState(), { ...DEFAULT_SAVE });
  assert.equal(backend.getItem(SAVE_KEY), null);
});

test('addCoins / spendCoins：金幣入帳、扣款與餘額不足不扣款', () => {
  const s = createStorage(fakeLocalStorage());
  assert.equal(s.addCoins(0).totalCoins, 0);
  assert.equal(s.addCoins(-5).totalCoins, 0);
  assert.equal(s.addCoins(50).totalCoins, 50);
  const paid = s.spendCoins(50);
  assert.equal(paid.ok, true);
  assert.equal(paid.state.totalCoins, 0);
  const poor = s.spendCoins(50);
  assert.equal(poor.ok, false);
  assert.equal(poor.state.totalCoins, 0, '金幣不足時不扣款');
  assert.equal(s.spendCoins(0).ok, false);
  s.addCoins(80);
  assert.equal(s.spendCoins(30).state.totalCoins, 50);
  assert.equal(s.getState().totalCoins, 50);
});

test('buyUpgrade：扣款解鎖永久升級、不可重複購買、餘額不足或非法 id 不扣款', () => {
  const backend = fakeLocalStorage();
  const s = createStorage(backend);
  s.addCoins(200);
  assert.equal(s.buyUpgrade('startShield', 120).ok, true);
  assert.equal(s.getState().totalCoins, 80);
  assert.deepEqual(s.getState().upgrades, ['startShield']);

  const again = s.buyUpgrade('startShield', 120);
  assert.equal(again.ok, false);
  assert.equal(again.reason, 'owned');

  const poor = s.buyUpgrade('magnetPlus', 150);
  assert.equal(poor.ok, false);
  assert.equal(poor.reason, 'poor');
  assert.deepEqual(s.getState().upgrades, ['startShield']);
  assert.equal(s.getState().totalCoins, 80);

  assert.equal(s.buyUpgrade('Bad Id!', 10).reason, 'invalid');
  assert.equal(s.buyUpgrade('magnetPlus', 0).reason, 'poor', '價格 0 不算有效購買');

  // 重新載入後升級仍在
  assert.deepEqual(createStorage(backend).getState().upgrades, ['startShield']);
  // 結算、靜音不影響已購買升級；reset 會全部清掉
  s.submitRun({ score: 10, coins: 5 });
  s.setMuted(true);
  assert.deepEqual(s.getState().upgrades, ['startShield']);
  assert.equal(s.getState().totalCoins, 85);
  s.reset();
  assert.deepEqual(s.getState().upgrades, []);
});

test('submitRun countRun=false 只入帳金幣不加次數；sanitizeSave 過濾非法升級 id', () => {
  const s = createStorage(fakeLocalStorage());
  s.submitRun({ score: 10, coins: 3 });
  s.submitRun({ score: 20, coins: 4, countRun: false });
  assert.equal(s.getState().runs, 1, '復活後再次結算不重複計算遊玩次數');
  assert.equal(s.getState().totalCoins, 7);
  assert.equal(s.getState().bestScore, 20);

  assert.deepEqual(
    sanitizeSave({ upgrades: ['startShield', 'startShield', 3, 'x y', 'magnetPlus', 'a'.repeat(40)] }).upgrades,
    ['startShield', 'magnetPlus'],
  );
  assert.deepEqual(sanitizeSave({ upgrades: 'startShield' }).upgrades, []);
  assert.deepEqual(sanitizeSave(null).upgrades, []);
});
