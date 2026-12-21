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
    talents: {},
  });
  assert.deepEqual(sanitizeSave({ bestScore: 12.7, totalCoins: 3, runs: 1, muted: true }), {
    bestScore: 12,
    totalCoins: 3,
    runs: 1,
    muted: true,
    upgrades: [],
    skins: [],
    skin: 'default',
    talents: {},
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
  s.addCoins(1000);
  assert.equal(s.buyUpgrade('startShield', 500).ok, true);
  assert.equal(s.getState().totalCoins, 500);
  assert.deepEqual(s.getState().upgrades, ['startShield']);

  const again = s.buyUpgrade('startShield', 500);
  assert.equal(again.ok, false);
  assert.equal(again.reason, 'owned');

  const poor = s.buyUpgrade('magnetPlus', 650);
  assert.equal(poor.ok, false);
  assert.equal(poor.reason, 'poor');
  assert.deepEqual(s.getState().upgrades, ['startShield']);
  assert.equal(s.getState().totalCoins, 500);

  assert.equal(s.buyUpgrade('Bad Id!', 10).reason, 'invalid');
  assert.equal(s.buyUpgrade('magnetPlus', 0).reason, 'poor', '價格 0 不算有效購買');

  // 重新載入後升級仍在
  assert.deepEqual(createStorage(backend).getState().upgrades, ['startShield']);
  // 結算、靜音不影響已購買升級；reset 會全部清掉
  s.submitRun({ score: 10, coins: 5 });
  s.setMuted(true);
  assert.deepEqual(s.getState().upgrades, ['startShield']);
  assert.equal(s.getState().totalCoins, 505);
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
  const fake = fakeLocalStorage({ [SAVE_KEY]: JSON.stringify({ totalCoins: 2000 }) });
  const s = createStorage(fake);
  // 非法 id／預設時裝不可購買
  for (const bad of ['', 'Bad Id!', 'default', 123, null]) {
    const r = s.buySkin(bad, 100);
    assert.equal(r.ok, false);
    assert.equal(s.getState().totalCoins, 2000, '非法 id 不可扣款');
  }
  // 金幣不足不扣款、不解鎖
  const poor = s.buySkin('legend', 2500);
  assert.equal(poor.ok, false);
  assert.equal(poor.reason, 'poor');
  assert.equal(s.getState().totalCoins, 2000);
  assert.deepEqual(s.getState().skins, []);
  // 正常購買：扣款、加入 skins、持久化（第十二版價格：熾焰鳳凰 900）
  const ok = s.buySkin('phoenix', 900);
  assert.equal(ok.ok, true);
  assert.equal(ok.state.totalCoins, 1100);
  assert.deepEqual(ok.state.skins, ['phoenix']);
  assert.equal(ok.state.skin, 'default', '購買不會自動穿上');
  // 重複購買不扣款
  const again = s.buySkin('phoenix', 900);
  assert.equal(again.ok, false);
  assert.equal(again.reason, 'owned');
  assert.equal(s.getState().totalCoins, 1100);
  // 重新建立 storage（模擬重新整理）仍保留
  const reloaded = createStorage(fake).getState();
  assert.equal(reloaded.totalCoins, 1100);
  assert.deepEqual(reloaded.skins, ['phoenix']);
  // 再買一套（極光精靈 1100）：買不起更貴的、買得起這套
  assert.equal(s.buySkin('midnight', 1300).ok, false, '1100 金幣買不起 1300 的時裝');
  const ok2 = s.buySkin('aurora', 1100);
  assert.equal(ok2.ok, true);
  assert.deepEqual(ok2.state.skins, ['phoenix', 'aurora']);
  assert.equal(ok2.state.totalCoins, 0);
  // 買時裝不影響商店升級或天賦欄位
  assert.deepEqual(ok2.state.upgrades, []);
  assert.deepEqual(ok2.state.talents, {});
});

test('第十一版 equipSkin：預設或已擁有的時裝才能穿上，切換後存檔保留', () => {
  const fake = fakeLocalStorage({ [SAVE_KEY]: JSON.stringify({ totalCoins: 1300 }) });
  const s = createStorage(fake);
  // 未擁有的時裝穿不上
  const locked = s.equipSkin('midnight');
  assert.equal(locked.ok, false);
  assert.equal(locked.reason, 'locked');
  assert.equal(s.getState().skin, 'default');
  // 買下後可穿上
  assert.equal(s.buySkin('midnight', 1300).ok, true);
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
  const fake = fakeLocalStorage({ [SAVE_KEY]: JSON.stringify({ totalCoins: 5000 }) });
  const s = createStorage(fake);
  assert.equal(s.buySkin('phoenix', 900).ok, true);
  assert.equal(s.buyUpgrade('startShield', 500).ok, true); // 5000 - 900 - 500 = 3600
  assert.equal(s.getState().totalCoins, 3600);
  assert.equal(s.equipSkin('phoenix').ok, true);
  const reset = s.reset();
  assert.deepEqual(reset.skins, []);
  assert.equal(reset.skin, 'default');
  assert.deepEqual(reset.upgrades, []);
  assert.equal(createStorage(fake).getState().totalCoins, 0);
});

test('第十二版 buyTalent：逐級扣款、已達上限、金幣不足或非法 id 不扣款並持久化', () => {
  const fake = fakeLocalStorage({ [SAVE_KEY]: JSON.stringify({ totalCoins: 5000 }) });
  const s = createStorage(fake);
  // 非法 id 不扣款、不建立等級
  for (const bad of ['', 'Bad Id!', 123, null, 'a'.repeat(40)]) {
    const r = s.buyTalent(bad, 100, 5);
    assert.equal(r.ok, false);
    assert.equal(r.reason, 'invalid');
    assert.equal(s.getState().totalCoins, 5000);
  }
  assert.deepEqual(s.getState().talents, {});
  // 升級 Lv.1、Lv.2：價格由呼叫端傳入（200、400）
  const first = s.buyTalent('greed', 200, 5);
  assert.equal(first.ok, true);
  assert.equal(first.state.totalCoins, 4800);
  assert.deepEqual(first.state.talents, { greed: 1 });
  const second = s.buyTalent('greed', 400, 5);
  assert.equal(second.ok, true);
  assert.equal(second.state.totalCoins, 4400);
  assert.deepEqual(second.state.talents, { greed: 2 });
  // 金幣不足不扣款、不升級
  const poor = s.buyTalent('legend', 99999, 5);
  assert.equal(poor.ok, false);
  assert.equal(poor.reason, 'poor');
  assert.equal(s.getState().totalCoins, 4400);
  assert.equal(s.getState().talents.legend, undefined);
  // 價格 0 不算有效購買
  assert.equal(s.buyTalent('wealth', 0, 5).reason, 'poor');
  // 重新建立 storage 仍保留
  const reloaded = createStorage(fake).getState();
  assert.deepEqual(reloaded.talents, { greed: 2 });
  assert.equal(reloaded.totalCoins, 4400);
  // 已達上限不扣款
  const maxed = s.buyTalent('greed', 700, 2);
  assert.equal(maxed.ok, false);
  assert.equal(maxed.reason, 'max');
  assert.equal(s.getState().totalCoins, 4400);
  assert.equal(s.getState().talents.greed, 2);
  // 不同天賦各自記錄等級
  assert.equal(s.buyTalent('combo', 200, 5).ok, true);
  assert.deepEqual(s.getState().talents, { greed: 2, combo: 1 });
  // 不影響升級與時裝欄位
  assert.deepEqual(s.getState().upgrades, []);
  assert.deepEqual(s.getState().skins, []);
});

test('第十二版 sanitizeSave：清洗 talents（只留合法 id、正整數等級、上限 20）並相容舊存檔', () => {
  // 沒有 talents 欄位的舊存檔 → 自動補空物件，其餘欄位保留
  const old = sanitizeSave({ bestScore: 100, totalCoins: 50, upgrades: ['startShield'], skins: ['phoenix'], skin: 'phoenix' });
  assert.deepEqual(old.talents, {});
  assert.deepEqual(old.upgrades, ['startShield']);
  assert.equal(old.skin, 'phoenix');
  // 非法 key、重複小數、0、負數、字串、超過上限
  const dirty = sanitizeSave({
    talents: { greed: 2, wealth: '3', combo: 2.9, fever: 0, luck: -4, haggle: 'abc', 'Bad Id!': 5, x: 99, y: 2.1, z: null },
  });
  assert.deepEqual(dirty.talents, { greed: 2, wealth: 3, combo: 2, x: 20, y: 2 });
  // 非物件 → {}
  for (const bad of [[1, 2], 'greed', 5, null, undefined, true]) {
    assert.deepEqual(sanitizeSave({ talents: bad }).talents, {});
  }
});

test('第十二版：升級／時裝／天賦獨立扣款，submitRun 不覆蓋天賦，reset 全部清空', () => {
  const fake = fakeLocalStorage({ [SAVE_KEY]: JSON.stringify({ totalCoins: 4000 }) });
  const s = createStorage(fake);
  assert.equal(s.buyTalent('greed', 200, 5).ok, true); // 3800
  assert.equal(s.buyUpgrade('magnetPlus', 650).ok, true); // 3150
  assert.equal(s.buySkin('midnight', 1300).ok, true); // 1850
  assert.equal(s.getState().totalCoins, 1850);
  assert.deepEqual(s.getState().talents, { greed: 1 });
  assert.deepEqual(s.getState().upgrades, ['magnetPlus']);
  assert.deepEqual(s.getState().skins, ['midnight']);
  // 結算一局（countRun=false）不會把天賦洗掉
  s.submitRun({ score: 123, coins: 10, countRun: false });
  assert.deepEqual(createStorage(fake).getState().talents, { greed: 1 });
  assert.equal(s.getState().totalCoins, 1860);
  // reset 全部清空
  const reset = s.reset();
  assert.deepEqual(reset.talents, {});
  assert.deepEqual(reset.upgrades, []);
  assert.deepEqual(reset.skins, []);
  assert.equal(createStorage(fake).getState().totalCoins, 0);
});
