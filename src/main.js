// main.js：把「模擬（World）」、「畫面（Renderer）」、「輸入（Input）」、「音效（Audio）」
// 與 DOM 介面黏合在一起。遊戲規則都寫在 game/ 與 core/ 裡，這裡只負責流程控制。

import { formatScore } from './core/math.js';
import { createInput } from './core/input.js';
import { createStorage } from './core/storage.js';
import { AudioManager } from './core/audio.js';
import { MODE, World } from './game/world.js';
import { ZONE_HINTS, ZONE_NAMES } from './game/zones.js';
import { REVIVE, SHOP_ITEMS, SKINS, TALENTS, TALENT, reviveCostFor } from './config.js';
import { Renderer } from './render/renderer.js';

const $ = (id) => document.getElementById(id);

function getLocalStorage() {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

// ---------- 核心物件 ----------
const storage = createStorage(getLocalStorage());
const world = new World();
const renderer = new Renderer($('game'));
const audio = new AudioManager();
const input = createInput(window);

// ---------- DOM 元素 ----------
const stage = $('stage');
const hud = $('hud');
const hudScore = $('hud-score');
const hudDistance = $('hud-distance');
const hudCoins = $('hud-coins');
const hudZone = $('hud-zone');
const hudShield = $('hud-shield');
const hudMagnet = $('hud-magnet');
const hudStar = $('hud-star');
const hudSlow = $('hud-slow');
const hudSpring = $('hud-spring');
const hudDouble = $('hud-double');
const hudDash = $('hud-dash');
const hudFeather = $('hud-feather');
const hudTunnel = $('hud-tunnel');
const hudFever = $('hud-fever');
const zoneToast = $('zone-toast');
const zoneToastName = $('zone-toast-name');
const zoneToastHint = $('zone-toast-hint');
const overExtra = $('over-extra');
const hudBest = $('hud-best');
const btnPause = $('btn-pause');
const btnMute = $('btn-mute');
const btnMuteMenu = $('btn-mute-menu');
const screenMenu = $('screen-menu');
const screenPause = $('screen-pause');
const screenGameover = $('screen-gameover');
const menuBest = $('menu-best');
const menuCoins = $('menu-coins');
const menuRuns = $('menu-runs');
const menuSkin = $('menu-skin');
const menuTalents = $('menu-talents');
const recordBadge = $('record-badge');
const overMessage = $('over-message');
const overScore = $('over-score');
const overDistance = $('over-distance');
const overCoins = $('over-coins');
const overBest = $('over-best');
const touchJump = $('touch-jump');
const touchCeiling = $('touch-ceiling');
const touchFlat = $('touch-flat');
const screenShop = $('screen-shop');
const btnShop = $('btn-shop');
const btnShopClose = $('btn-shop-close');
const shopScroll = $('shop-scroll');
const shopScrollHint = $('shop-scroll-hint');
const shopCoins = $('shop-coins');
const shopList = $('shop-list');
const skinList = $('skin-list');
const talentList = $('talent-list');
const shopMsg = $('shop-msg');
const btnRevive = $('btn-revive');
const reviveNote = $('revive-note');
const overWallet = $('over-wallet');
const overGrade = $('over-grade');
const gradeLetter = $('grade-letter');
const gradeTitle = $('grade-title');

// ---------- 狀態 ----------
let screen = 'menu'; // 'menu' | 'shop' | 'none'（遊玩中）| 'pause' | 'gameover'
let recordCooldown = 0; // 遊戲結束後短暫鎖住快捷鍵，避免誤觸立即重開
let zoneToastTimer = null;
let creditedCoins = 0; // 本局已結算入帳的金幣數（復活後只結算新增的部分，避免重複加幣）
let runCounted = false; // 本局是否已計入「遊玩次數」（復活後再次結算不重複計算）
let lastHud = {
  score: -1, distance: -1, coins: -1, shield: null, zone: -1,
  magnet: -1, star: -1, slow: -1, spring: -1, double: -1, dash: -1, fever: -1, best: -1,
};

function setScreen(next) {
  screen = next;
  screenMenu.classList.toggle('hidden', next !== 'menu');
  screenShop.classList.toggle('hidden', next !== 'shop');
  screenPause.classList.toggle('hidden', next !== 'pause');
  screenGameover.classList.toggle('hidden', next !== 'gameover');
  hud.classList.toggle('hidden', next === 'menu' || next === 'shop');
  stage.classList.toggle('is-playing', next === 'none');
}

function refreshMeta() {
  const state = storage.getState();
  menuBest.textContent = state.bestScore.toLocaleString('zh-TW');
  menuCoins.textContent = state.totalCoins.toLocaleString('zh-TW');
  menuRuns.textContent = state.runs.toLocaleString('zh-TW');
  if (menuSkin) {
    const wearing = SKINS.find((sk) => sk.id === state.skin) || SKINS[0];
    menuSkin.textContent = wearing.name;
  }
  if (menuTalents) {
    // 第十二版：所有天賦的等級總和（例如 12／30）
    const sum = TALENT.ids.reduce((acc, id) => acc + Math.max(0, Math.min(TALENT.maxLevel, state.talents[id] || 0)), 0);
    menuTalents.textContent = `${sum}／${TALENT.ids.length * TALENT.maxLevel}`;
  }
  hudBest.textContent = state.bestScore.toLocaleString('zh-TW');
  btnMute.textContent = state.muted ? '♪ 關' : '♪ 開';
  btnMuteMenu.textContent = state.muted ? '音效：關' : '音效：開';
  audio.setMuted(state.muted);
}

function resetHudCache() {
  lastHud = {
    score: -1, distance: -1, coins: -1, shield: null, zone: -1,
    magnet: -1, star: -1, slow: -1, spring: -1, double: -1, dash: -1, fever: -1, feather: null, tunnel: null, best: -1,
  };
}

// 計時型道具的 HUD 徽章：remaining 為剩餘秒數
function updateBuff(el, remaining, key) {
  const tenths = remaining > 0 ? Math.ceil(remaining * 10) / 10 : 0;
  if (tenths === 0) {
    if (lastHud[key] !== 0) {
      el.classList.add('hidden');
      lastHud[key] = 0;
    }
    return;
  }
  if (lastHud[key] !== tenths) {
    el.classList.remove('hidden');
    const b = el.querySelector('b');
    if (b) b.textContent = tenths.toFixed(1);
    lastHud[key] = tenths;
  }
}

function showZoneToast(index) {
  const name = ZONE_NAMES[index] || '';
  const hint = ZONE_HINTS[index] || '';
  zoneToastName.textContent = name;
  if (zoneToastHint) {
    zoneToastHint.textContent = hint;
    zoneToastHint.classList.toggle('hidden', !hint);
  }
  zoneToast.classList.toggle('danger', Boolean(hint));
  zoneToast.classList.remove('hidden', 'show');
  void zoneToast.offsetWidth; // 重新觸發轉場動畫
  zoneToast.classList.add('show');
  if (zoneToastTimer) clearTimeout(zoneToastTimer);
  zoneToastTimer = setTimeout(() => {
    zoneToast.classList.remove('show');
    zoneToast.classList.add('hidden');
  }, hint ? 3200 : 2400);
}

function hideZoneToast() {
  if (zoneToastTimer) {
    clearTimeout(zoneToastTimer);
    zoneToastTimer = null;
  }
  zoneToast.classList.remove('show');
  zoneToast.classList.add('hidden');
}

function updateHud() {
  const score = world.score;
  if (score !== lastHud.score) {
    hudScore.textContent = formatScore(score);
    lastHud.score = score;
  }
  const meters = world.meters;
  if (meters !== lastHud.distance) {
    hudDistance.textContent = `${meters} m`;
    lastHud.distance = meters;
  }
  if (world.coinCount !== lastHud.coins) {
    hudCoins.textContent = String(world.coinCount);
    lastHud.coins = world.coinCount;
  }
  if (world.zoneIndex !== lastHud.zone) {
    hudZone.textContent = ZONE_NAMES[world.zoneIndex];
    lastHud.zone = world.zoneIndex;
  }
  const shield = world.player.shield;
  if (shield !== lastHud.shield) {
    hudShield.classList.toggle('hidden', !shield);
    lastHud.shield = shield;
  }
  updateBuff(hudMagnet, world.player.magnet, 'magnet');
  updateBuff(hudStar, world.player.star, 'star');
  updateBuff(hudSlow, world.player.slow, 'slow');
  updateBuff(hudSpring, world.player.spring, 'spring');
  updateBuff(hudDouble, world.player.double, 'double');
  updateBuff(hudDash, world.player.dash, 'dash');
  updateBuff(hudFever, world.fever, 'fever');
  const feather = world.player.feather;
  if (feather !== lastHud.feather) {
    hudFeather.classList.toggle('hidden', !feather);
    lastHud.feather = feather;
  }
  const tunnel = Boolean(world.tunnel);
  if (tunnel !== lastHud.tunnel) {
    hudTunnel.classList.toggle('hidden', !tunnel);
    lastHud.tunnel = tunnel;
  }
}

// ---------- 商店與升級／天賦／時裝 ----------
// 把存檔中已購買的永久升級、天賦與時裝套用到 World（每局開始或購買後呼叫）
function applyUpgrades() {
  const state = storage.getState();
  const owned = state.upgrades;
  world.setUpgrades({
    startShield: owned.includes('startShield'),
    magnetBonus: owned.includes('magnetPlus') ? 3 : 0,
    feverBonus: owned.includes('feverPlus') ? 2 : 0,
  });
  // 第十二版：套用天賦等級（聚寶磁場、點石成金、連擊大師、狂熱續航、幸運星、復活談判）
  world.setTalents(state.talents);
  // 第十一版：套用目前穿著的時裝（只影響外觀，不影響模擬）
  world.setSkin(state.skin);
}

// 第十二版：商店分頁（talents＝天賦／upgrades＝永久升級／skins＝角色時裝）
let shopTab = 'talents';

// 金幣商店內容區是否還有內容被藏住？只有真的需要上下滑動時才顯示提示。
function updateShopScrollHint() {
  if (!shopScroll || !shopScrollHint) return;
  const scrollable = shopScroll.scrollHeight > shopScroll.clientHeight + 1;
  shopScrollHint.classList.toggle('hidden', !scrollable);
  shopScrollHint.setAttribute('aria-hidden', scrollable ? 'false' : 'true');
}

function setShopTab(tab) {
  if (!['talents', 'upgrades', 'skins'].includes(tab)) return;
  shopTab = tab;
  for (const btn of document.querySelectorAll('#shop-tabs .shop-tab')) {
    const on = btn.dataset.tab === tab;
    btn.classList.toggle('is-active', on);
    btn.setAttribute('aria-selected', on ? 'true' : 'false');
  }
  for (const el of [shopList, talentList, skinList]) {
    if (el) el.classList.toggle('hidden', el.dataset.panel !== tab);
  }
  updateShopScrollHint();
}

function renderShop(message = '') {
  const state = storage.getState();
  shopCoins.textContent = state.totalCoins.toLocaleString('zh-TW');

  // （1）永久升級（每項限購一次）
  shopList.textContent = '';
  for (const item of SHOP_ITEMS) {
    const owned = state.upgrades.includes(item.id);
    const affordable = state.totalCoins >= item.price;
    const row = document.createElement('div');
    row.className = `shop-item${owned ? ' owned' : ''}`;

    const info = document.createElement('div');
    info.className = 'shop-item-info';
    const name = document.createElement('strong');
    name.textContent = item.name;
    const desc = document.createElement('span');
    desc.textContent = item.desc;
    info.append(name, desc);

    const buy = document.createElement('button');
    buy.type = 'button';
    buy.className = `btn shop-buy ${owned ? 'btn-ghost' : 'btn-revive'}`;
    buy.dataset.id = item.id;
    if (owned) {
      buy.textContent = '已擁有';
      buy.disabled = true;
    } else {
      buy.textContent = `${item.price} 金幣`;
      buy.disabled = !affordable;
      if (!affordable) buy.title = '金幣不足';
    }
    buy.addEventListener('click', () => buyShopItem(item.id));
    row.append(info, buy);
    shopList.append(row);
  }

  // （2）第十二版：天賦（六種天賦、每種 5 級、逐級變貴；只增加能力與容錯）
  if (talentList) {
    talentList.textContent = '';
    for (const t of TALENTS) {
      const level = Math.max(0, Math.min(TALENT.maxLevel, state.talents[t.id] || 0));
      const maxed = level >= TALENT.maxLevel;
      const cost = maxed ? 0 : TALENT.costs[level];
      const affordable = !maxed && state.totalCoins >= cost;
      const card = document.createElement('div');
      card.className = `talent-card${maxed ? ' maxed' : ''}`;

      const icon = document.createElement('span');
      icon.className = 'talent-icon';
      icon.textContent = t.glyph;
      icon.style.color = t.color;
      icon.style.borderColor = t.color;

      const info = document.createElement('div');
      info.className = 'talent-info';
      const top = document.createElement('div');
      top.className = 'talent-top';
      const name = document.createElement('strong');
      name.textContent = t.name;
      const lv = document.createElement('em');
      lv.className = 'talent-level';
      lv.textContent = `Lv.${level}／${TALENT.maxLevel}`;
      top.append(name, lv);
      const pips = document.createElement('div');
      pips.className = 'talent-pips';
      for (let i = 0; i < TALENT.maxLevel; i++) {
        const pip = document.createElement('i');
        if (i < level) {
          pip.classList.add('on');
          pip.style.background = t.color;
        }
        pips.append(pip);
      }
      const desc = document.createElement('span');
      desc.className = 'talent-desc';
      desc.textContent = t.desc;
      const effect = document.createElement('span');
      effect.className = 'talent-effect';
      effect.textContent = level > 0
        ? `目前 ${t.value(level)}${maxed ? '' : ` → 下一級 ${t.value(level + 1)}`}`
        : `${t.per}（Lv.1 ${t.value(1)}）`;
      info.append(top, pips, desc, effect);

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.dataset.id = t.id;
      btn.className = `btn shop-buy talent-buy ${maxed ? 'btn-ghost' : affordable ? 'btn-revive' : 'btn-ghost'}`;
      if (maxed) {
        btn.textContent = '已滿級';
        btn.disabled = true;
      } else {
        btn.textContent = `${cost} 金幣`;
        btn.disabled = !affordable;
        if (!affordable) btn.title = '金幣不足';
        btn.addEventListener('click', () => buyTalentItem(t.id));
      }
      card.append(icon, info, btn);
      talentList.append(card);
    }
  }

  // （3）角色時裝（只改外觀，不影響能力或公平性）
  if (skinList) {
    skinList.textContent = '';
    for (const sk of SKINS) {
      const equipped = state.skin === sk.id;
      const owned = sk.id === 'default' || state.skins.includes(sk.id);
      const affordable = state.totalCoins >= sk.price;
      const row = document.createElement('div');
      row.className = `shop-item skin-item${equipped ? ' owned' : ''}`;
      const swatch = document.createElement('span');
      swatch.className = 'skin-swatch';
      swatch.style.background = `linear-gradient(135deg, ${sk.palette.suit[0]}, ${sk.palette.suit[1]} 52%, ${sk.palette.suit[2]})`;
      swatch.style.borderColor = sk.palette.scarf;
      swatch.title = sk.name;
      const info = document.createElement('div');
      info.className = 'shop-item-info';
      const name = document.createElement('strong');
      name.textContent = equipped ? `${sk.name}（使用中）` : sk.name;
      const desc = document.createElement('span');
      desc.textContent = sk.id === 'default' ? sk.desc : `${sk.desc}（${sk.price} 金幣）`;
      info.append(name, desc);
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.dataset.id = sk.id;
      if (equipped) {
        btn.className = 'btn shop-buy btn-ghost';
        btn.textContent = '使用中';
        btn.disabled = true;
      } else if (owned) {
        btn.className = 'btn shop-buy btn-revive';
        btn.textContent = '穿上';
        btn.addEventListener('click', () => equipSkinItem(sk.id));
      } else {
        btn.className = `btn shop-buy ${affordable ? 'btn-revive' : 'btn-ghost'}`;
        btn.textContent = `${sk.price} 金幣`;
        btn.disabled = !affordable;
        if (!affordable) btn.title = '金幣不足';
        btn.addEventListener('click', () => buySkinItem(sk.id));
      }
      row.append(swatch, info, btn);
      skinList.append(row);
    }
  }

  setShopTab(shopTab);
  shopMsg.textContent = message;
  updateShopScrollHint();
}

// 第十二版：用金幣升級天賦（逐級變貴；已滿級、金幣不足或非法 id 都不扣款）
function buyTalentItem(id) {
  const t = TALENTS.find((entry) => entry.id === id);
  if (!t) return;
  audio.unlock();
  const before = storage.getState();
  const level = Math.max(0, Math.min(TALENT.maxLevel, before.talents[id] || 0));
  if (level >= TALENT.maxLevel) {
    audio.play('ui');
    renderShop(`天賦「${t.name}」已經滿級了！`);
    return;
  }
  const cost = TALENT.costs[level];
  const result = storage.buyTalent(id, cost, TALENT.maxLevel);
  if (result.ok) {
    applyUpgrades();
    audio.play('buy');
    refreshMeta();
    renderShop(`已升級天賦「${t.name}」到 Lv.${level + 1}！${t.value(level + 1)}`);
  } else {
    audio.play('ui');
    renderShop(result.reason === 'max' ? '這項天賦已經滿級了！' : '金幣不足，再跑幾局收集金幣吧！');
  }
}

// 第十一版：用金幣兌換時裝（只改外觀；金幣不足、已擁有或非法 id 都不扣款）
function buySkinItem(id) {
  const sk = SKINS.find((entry) => entry.id === id);
  if (!sk) return;
  audio.unlock();
  const result = storage.buySkin(id, sk.price);
  if (result.ok) {
    audio.play('buy');
    refreshMeta();
    renderShop(`已兌換時裝「${sk.name}」！按「穿上」就能換上。`);
  } else {
    audio.play('ui');
    renderShop(result.reason === 'owned' ? '這套時裝已經擁有了。' : '金幣不足，再跑幾局收集金幣吧！');
  }
}

function equipSkinItem(id) {
  const sk = SKINS.find((entry) => entry.id === id);
  if (!sk) return;
  audio.unlock();
  const result = storage.equipSkin(id);
  if (result.ok) {
    world.setSkin(result.state.skin);
    audio.play('ui');
    refreshMeta();
    renderShop(`已換上時裝「${sk.name}」！`);
  } else {
    audio.play('ui');
    renderShop('尚未擁有這套時裝。');
  }
}

function openShop() {
  audio.unlock();
  audio.play('ui');
  renderShop();
  setScreen('shop');
  if (shopScroll) shopScroll.scrollTop = 0;
  updateShopScrollHint();
  if (typeof requestAnimationFrame === 'function') requestAnimationFrame(updateShopScrollHint);
}

function closeShop() {
  audio.play('ui');
  refreshMeta();
  setScreen('menu');
}

function buyShopItem(id) {
  const item = SHOP_ITEMS.find((entry) => entry.id === id);
  if (!item) return;
  audio.unlock();
  const result = storage.buyUpgrade(id, item.price);
  if (result.ok) {
    applyUpgrades();
    audio.play('buy');
    refreshMeta();
    renderShop(`已購買「${item.name}」！下一局開始生效。`);
  } else {
    audio.play('ui');
    renderShop(result.reason === 'owned' ? '這項升級已經擁有了。' : '金幣不足，再跑幾局收集金幣吧！');
  }
}

// ---------- 流程控制 ----------
function startGame() {
  audio.unlock();
  audio.play('start');
  creditedCoins = 0;
  runCounted = false;
  applyUpgrades();
  world.start();
  renderer.resetEffects();
  input.reset();
  resetHudCache();
  hideZoneToast();
  recordCooldown = 0;
  setScreen('none');
  audio.startMusic();
  updateHud();
}

function pauseGame() {
  if (world.mode !== MODE.PLAYING) return;
  world.pause();
  input.reset();
  audio.stopMusic();
  audio.play('ui');
  setScreen('pause');
}

function resumeGame() {
  if (world.mode !== MODE.PAUSED) return;
  audio.unlock();
  world.resume();
  input.reset();
  audio.startMusic();
  audio.play('ui');
  setScreen('none');
}

function goMenu() {
  world.reset();
  creditedCoins = 0;
  runCounted = false;
  renderer.resetEffects();
  input.reset();
  audio.stopMusic();
  audio.play('ui');
  resetHudCache();
  hideZoneToast();
  refreshMeta();
  setScreen('menu');
}

function toggleMute() {
  audio.unlock();
  const current = storage.getState().muted;
  storage.setMuted(!current);
  refreshMeta();
  audio.play('ui');
}

// 更新結算面板上的復活按鈕與說明（錢包 = 存檔中可花用的金幣，已含本局入帳的金幣）
function updateRevivePanel(summary, wallet) {
  const used = summary.revives;
  const haggle = world.talents.haggle || 0;
  const cost = reviveCostFor(used, haggle);
  if (cost === undefined) {
    btnRevive.classList.add('hidden');
    btnRevive.disabled = true;
    reviveNote.textContent = '本局復活次數已用完。';
    return;
  }
  const canAfford = wallet >= cost;
  btnRevive.classList.remove('hidden');
  btnRevive.disabled = !canAfford;
  btnRevive.textContent = canAfford ? `花 ${cost} 金幣復活（R）` : `復活需要 ${cost} 金幣`;
  const haggleNote = haggle > 0 ? ` · 天賦折扣 −${Math.round(TALENT.hagglePerLevel * haggle * 100)}%` : '';
  reviveNote.textContent = `本局第 ${used + 1} 次復活：${cost} 金幣（每局最多 ${REVIVE.costs.length} 次）${haggleNote} · 復活後 ${REVIVE.invincible} 秒無敵`;
}

function onGameOver() {
  const summary = world.summary();
  audio.stopMusic();
  // 結算：第一次死亡計入遊玩次數並入帳全部金幣；復活後再次死亡只補上新收集的金幣與分數
  const pendingCoins = Math.max(0, summary.coins - creditedCoins);
  const result = storage.submitRun({ score: summary.score, coins: pendingCoins, countRun: !runCounted });
  creditedCoins = summary.coins;
  runCounted = true;

  recordBadge.classList.toggle('hidden', !result.isNewRecord);
  overMessage.textContent = result.isNewRecord
    ? '太厲害了！刷新了你的最高紀錄！'
    : '再調整一下節奏，下一局一定會更好！';
  overScore.textContent = summary.score.toLocaleString('zh-TW');
  overDistance.textContent = `${summary.meters} m`;
  overCoins.textContent = summary.coins.toLocaleString('zh-TW');
  overBest.textContent = result.bestScore.toLocaleString('zh-TW');
  const extraBits = [];
  if (summary.maxCombo >= 5 || summary.bonusScore > 0) {
    extraBits.push(`最高連擊 ${summary.maxCombo} 枚　·　連擊／粉碎／險過加分 +${summary.bonusScore}`);
  }
  if (summary.grazes > 0) extraBits.push(`極限閃避 ${summary.grazes} 次`);
  if (summary.fevers > 0) extraBits.push(`金幣狂熱 ${summary.fevers} 次`);
  if (summary.phoenixSaves > 0) extraBits.push(`不死鳥重生 ${summary.phoenixSaves} 次`);
  if (summary.chestsOpened > 0) extraBits.push(`寶箱 ${summary.chestsOpened} 個`);
  if (summary.tunnelsDone > 0) extraBits.push(`寶藏地道 ${summary.tunnelsDone} 次`);
  if (summary.baitCoins > 0) extraBits.push(`誘惑金幣 ${summary.baitCoins} 枚`);
  if (summary.revives > 0) extraBits.push(`已復活 ${summary.revives} 次`);
  overExtra.textContent = extraBits.length
    ? extraBits.join('　·　')
    : '小提示：連續收集金幣每 5 枚加分；連擊 20 觸發金幣狂熱！';
  overWallet.textContent = `持有金幣 ${result.totalCoins.toLocaleString('zh-TW')}（可用於復活或商店）`;
  // 第十版：本局評價（S／A／B／C／D）
  const rank = summary.rank || { letter: 'D', title: '暖身中' };
  if (gradeLetter) gradeLetter.textContent = rank.letter;
  if (gradeTitle) gradeTitle.textContent = rank.title;
  if (overGrade) overGrade.dataset.grade = rank.letter;
  updateRevivePanel(summary, result.totalCoins);
  refreshMeta();
  recordCooldown = 0.5;
  setScreen('gameover');
}

// 花金幣復活：扣款成功就恢復同一局（2.2 秒無敵），不重置分數與距離
function reviveRun() {
  if (world.mode !== MODE.GAMEOVER || screen !== 'gameover') return;
  const summary = world.summary();
  const cost = reviveCostFor(summary.revives, world.talents.haggle || 0);
  if (cost === undefined) return;
  const payment = storage.spendCoins(cost);
  if (!payment.ok) {
    audio.play('ui');
    updateRevivePanel(summary, payment.state.totalCoins);
    return;
  }
  if (!world.revive()) return;
  audio.unlock();
  audio.play('revive');
  audio.startMusic();
  renderer.resetEffects();
  renderer.processEvents([{ type: 'revive' }], world);
  recordCooldown = 0;
  setScreen('none');
  updateHud();
  refreshMeta();
}

function handleEvents(events) {
  renderer.processEvents(events, world);
  for (const ev of events) {
    if (ev.type === 'gameover') {
      onGameOver();
    } else {
      if (ev.type === 'zone') showZoneToast(ev.index);
      audio.play(ev.type);
    }
  }
}

// ---------- 按鈕事件 ----------
const on = (node, type, handler) => node.addEventListener(type, handler);

on($('btn-start'), 'click', startGame);
on($('btn-restart'), 'click', startGame);
on($('btn-restart-pause'), 'click', startGame);
on($('btn-resume'), 'click', resumeGame);
on($('btn-menu'), 'click', goMenu);
on($('btn-menu-pause'), 'click', goMenu);
on(btnPause, 'click', pauseGame);
on(btnMute, 'click', toggleMute);
on(btnMuteMenu, 'click', toggleMute);
on(btnShop, 'click', openShop);
on(btnShopClose, 'click', closeShop);
for (const tabBtn of document.querySelectorAll('#shop-tabs .shop-tab')) {
  on(tabBtn, 'click', () => {
    audio.unlock();
    audio.play('ui');
    if (shopScroll) shopScroll.scrollTop = 0;
    setShopTab(tabBtn.dataset.tab);
    shopMsg.textContent = '';
    updateShopScrollHint();
  });
}
on(btnRevive, 'click', reviveRun);

// 觸控操作：左下「↑ 天花板」與「↓ 壓扁」點一下即可；右下「跳躍」按住可跳更高，空中再點可二段跳。
const touchStart = (e) => {
  e.preventDefault();
  audio.unlock();
  input.jumpDown();
  touchJump.classList.add('pressed');
};
const touchEnd = (e) => {
  e.preventDefault();
  input.jumpUp();
  touchJump.classList.remove('pressed');
};
on(touchJump, 'pointerdown', touchStart);
on(touchJump, 'pointerup', touchEnd);
on(touchJump, 'pointercancel', touchEnd);
on(touchJump, 'pointerleave', touchEnd);
const flashPressed = (node) => {
  node.classList.add('pressed');
  setTimeout(() => node.classList.remove('pressed'), 130);
};
on(touchCeiling, 'pointerdown', (e) => {
  e.preventDefault();
  audio.unlock();
  input.upDown();
  flashPressed(touchCeiling);
});
on(touchFlat, 'pointerdown', (e) => {
  e.preventDefault();
  audio.unlock();
  input.downDown();
  flashPressed(touchFlat);
});
on($('touch-controls'), 'contextmenu', (e) => e.preventDefault());

// 鍵盤快捷鍵（遊戲操作鍵由 input.js 處理）
window.addEventListener('keydown', (e) => {
  if (e.repeat) return;
  // 保留瀏覽器快捷鍵（例如 Ctrl+M、Alt+方向鍵）給瀏覽器處理
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  const code = e.code;

  if (code === 'KeyM') {
    e.preventDefault();
    toggleMute();
    return;
  }

  if (screen === 'shop') {
    if (code === 'Escape') {
      e.preventDefault();
      closeShop();
    }
    return;
  }

  if (world.mode === MODE.MENU) {
    if (screen === 'menu' && (code === 'Space' || code === 'Enter')) {
      e.preventDefault();
      startGame();
    }
  } else if (world.mode === MODE.PLAYING) {
    if (code === 'KeyP' || code === 'Escape') {
      e.preventDefault();
      pauseGame();
    }
  } else if (world.mode === MODE.PAUSED) {
    if (code === 'KeyP' || code === 'Escape' || code === 'Space' || code === 'Enter') {
      e.preventDefault();
      resumeGame();
    }
  } else if (world.mode === MODE.GAMEOVER) {
    if (code === 'Enter' || code === 'Space') {
      e.preventDefault();
      if (recordCooldown <= 0) startGame();
    } else if (code === 'KeyR') {
      e.preventDefault();
      if (recordCooldown <= 0) reviveRun();
    }
  }
});

// 切到其他分頁時自動暫停
document.addEventListener('visibilitychange', () => {
  if (document.hidden && world.mode === MODE.PLAYING) pauseGame();
});

// 螢幕尺寸／方向改變時，重新判斷商店是否需要顯示「上下滑動」提示
window.addEventListener('resize', updateShopScrollHint);
window.addEventListener('orientationchange', () => {
  setTimeout(updateShopScrollHint, 160);
});

// ---------- 主迴圈 ----------
let lastTime = performance.now();
let manualMode = false; // 除錯／截圖用：暫停自動迴圈，改由 __neonRunner.step 手動推進

function frame(now) {
  const dt = Math.min(0.05, Math.max(0, (now - lastTime) / 1000));
  lastTime = now;

  if (manualMode) {
    renderer.render(world, 0);
    requestAnimationFrame(frame);
    return;
  }

  if (recordCooldown > 0) recordCooldown = Math.max(0, recordCooldown - dt);

  if (world.mode === MODE.PLAYING) {
    const controls = input.consume();
    const events = world.update(dt, controls);
    if (events.length > 0) handleEvents(events);
    if (world.mode === MODE.PLAYING) updateHud();
  } else {
    // 非遊玩狀態時丟棄按鍵邊緣，避免在選單按空白鍵後一開局就跳起來
    input.consume();
  }

  renderer.render(world, dt);
  requestAnimationFrame(frame);
}

// ---------- 初始化 ----------
applyUpgrades();
refreshMeta();
resetHudCache();
setScreen('menu');
requestAnimationFrame(frame);

// 對外除錯／驗收用（例如在瀏覽器 Console 或自動化測試檢查狀態）
// step(dt, controls)：在背景分頁（rAF 被暫停）時也能以固定步長推進遊戲並更新畫面。
function debugStep(dt = 1 / 60, controls = {}) {
  if (world.mode === MODE.PLAYING) {
    const events = world.update(dt, controls);
    if (events.length > 0) handleEvents(events);
    if (world.mode === MODE.PLAYING) updateHud();
  }
  renderer.render(world, dt);
  return world.mode;
}

window.__neonRunner = {
  world,
  renderer,
  storage,
  startGame,
  pauseGame,
  resumeGame,
  goMenu,
  step: debugStep,
  // 進入／離開手動模式（手動模式下 requestAnimationFrame 只重畫、不推進模擬）
  setManual(value) {
    manualMode = value === true;
    lastTime = performance.now();
    input.reset();
    return manualMode;
  },
};
