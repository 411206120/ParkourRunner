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
    skins: [],
    skin: 'default',
  });
  assert.deepEqual(sanitizeSave({ bestScore: 12.7, totalCoins: 3, runs: 1, muted: true }), {
    bestScore: 12,
    totalCoins: 3,
    runs: 1,
    muted: true,
    upgrades: [],
    skins: [],
    skin: 'default',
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

test('第十一版 buySkin：扣款解鎖時裝、不可重複購買、金幣不足或非法 id 不扣款並持久化', () => {
  const fake = fakeLocalStorage({ [SAVE_KEY]: JSON.stringify({ totalCoins: 500 }) });
  const s = createStorage(fake);
  // 非法 id／預設時裝不可購買
  for (const bad of ['', 'Bad Id!', 'default', 123, null]) {
    const r = s.buySkin(bad, 100);
    assert.equal(r.ok, false);
    assert.equal(s.getState().totalCoins, 500, '非法 id 不可扣款');
  }
  // 金幣不足不扣款、不解鎖
  const poor = s.buySkin('legend', 900);
  assert.equal(poor.ok, false);
  assert.equal(poor.reason, 'poor');
  assert.equal(s.getState().totalCoins, 500);
  assert.deepEqual(s.getState().skins, []);
  // 正常購買：扣款、加入 skins、持久化
  const ok = s.buySkin('phoenix', 260);
  assert.equal(ok.ok, true);
  assert.equal(ok.state.totalCoins, 240);
  assert.deepEqual(ok.state.skins, ['phoenix']);
  assert.equal(ok.state.skin, 'default', '購買不會自動穿上');
  // 重複購買不扣款
  const again = s.buySkin('phoenix', 260);
  assert.equal(again.ok, false);
  assert.equal(again.reason, 'owned');
  assert.equal(s.getState().totalCoins, 240);
  // 重新建立 storage（模擬重新整理）仍保留
  const reloaded = createStorage(fake).getState();
  assert.equal(reloaded.totalCoins, 240);
  assert.deepEqual(reloaded.skins, ['phoenix']);
  // 再買一套
  assert.equal(s.buySkin('aurora', 300).ok, false, '240 金幣買不起 300 的時裝');
  s.addCoins(100);
  const ok2 = s.buySkin('aurora', 300);
  assert.equal(ok2.ok, true);
  assert.deepEqual(ok2.state.skins, ['phoenix', 'aurora']);
  assert.equal(ok2.state.totalCoins, 40);
  // 買時裝不影響商店升級欄位
  assert.deepEqual(ok2.state.upgrades, []);
});

test('第十一版 equipSkin：預設或已擁有的時裝才能穿上，切換後存檔保留', () => {
  const fake = fakeLocalStorage({ [SAVE_KEY]: JSON.stringify({ totalCoins: 300 }) });
  const s = createStorage(fake);
  // 未擁有的時裝穿不上
  const locked = s.equipSkin('midnight');
  assert.equal(locked.ok, false);
  assert.equal(locked.reason, 'locked');
  assert.equal(s.getState().skin, 'default');
  // 買下後可穿上
  assert.equal(s.buySkin('midnight', 300).ok, true);
  const eq = s.equipSkin('midnight');
  assert.equal(eq.ok, true);
  assert.equal(eq.state.skin, 'midnight');
  assert.equal(createStorage(fake).getState().skin, 'midnight', '重新建立 storage 仍穿著');
  // 穿回預設
  assert.equal(s.equipSkin('default').ok, true);
  assert.equal(s.getState().skin, 'default');
  // 非法 id
  assert.equal(s.equipSkin('nope').ok, false);
  assert.equal(s.equipSkin(42).ok, false);
  assert.equal(s.getState().skin, 'default');
});

test('第十一版 sanitizeSave：清洗 skins／skin 並相容沒有時裝欄位的舊存檔', () => {
  // 舊存檔（只有 upgrades）讀入後補上預設時裝
  const old = sanitizeSave({ bestScore: 100, totalCoins: 50, runs: 2, muted: false, upgrades: ['startShield'] });
  assert.deepEqual(old.skins, []);
  assert.equal(old.skin, 'default');
  assert.deepEqual(old.upgrades, ['startShield']);
  // 非法、重複、default 都被過濾
  const dirty = sanitizeSave({
    totalCoins: 10, skins: ['phoenix', 'phoenix', 'default', 'Bad Id!', 7, 'legend', null],
    skin: 'legend',
  });
  assert.deepEqual(dirty.skins, ['phoenix', 'legend']);
  assert.equal(dirty.skin, 'legend');
  // 穿著未擁有的時裝 → 退回 default
  assert.equal(sanitizeSave({ skins: ['phoenix'], skin: 'legend' }).skin, 'default');
  // skin 不是字串 → default
  assert.equal(sanitizeSave({ skins: ['phoenix'], skin: 5 }).skin, 'default');
  // skins 不是陣列 → []
  assert.deepEqual(sanitizeSave({ skins: 'phoenix', skin: 'phoenix' }).skins, []);
  assert.equal(sanitizeSave({ skins: 'phoenix', skin: 'phoenix' }).skin, 'default');
});

test('第十一版：reset 會清掉時裝與穿著狀態，升級與時裝各自獨立扣款', () => {
  const fake = fakeLocalStorage({ [SAVE_KEY]: JSON.stringify({ totalCoins: 500 }) });
  const s = createStorage(fake);
  assert.equal(s.buySkin('phoenix', 260).ok, true);
  assert.equal(s.buyUpgrade('startShield', 120).ok, true); // 500 - 260 - 120 = 120
  assert.equal(s.getState().totalCoins, 120);
  assert.equal(s.equipSkin('phoenix').ok, true);
  const reset = s.reset();
  assert.deepEqual(reset.skins, []);
  assert.equal(reset.skin, 'default');
  assert.deepEqual(reset.upgrades, []);
  assert.equal(createStorage(fake).getState().totalCoins, 0);
});
