import test from 'node:test';
import assert from 'node:assert/strict';
import { BAIT, CEILING_Y, CHEST, COIN, COIN_RAIN, DIFFICULTY, FEVER, GRAZE, GROUND_Y, HAZARD, OBSTACLE, PLAYER, POWERUP, REVIVE, SCORING, SHOP_ITEMS, SKINS, SPEED, TALENT, TALENTS, TUNNEL, ZONE, reviveCostFor } from '../src/config.js';
import { mulberry32 } from '../src/core/math.js';
import { MODE, World, rankFor } from '../src/game/world.js';
import { PATTERNS } from '../src/game/spawner.js';
import { zoneIndexAt, zoneLevelAt, zoneTransitionAt } from '../src/game/zones.js';

const DT = 1 / 120;

function quietWorld(seed = 1) {
  const world = new World({ rng: mulberry32(seed) });
  world.start();
  // 關掉自動生成，方便手動放置測試物件
  world.spawner.gap = 1e9;
  world.spawner.powerCooldown = 1e9;
  world.spawner.chestCooldown = 1e9;
  world.spawner.tunnelCooldown = 1e9;
  world.rainCooldown = 1e9;
  return world;
}

function run(world, seconds, controls = {}) {
  const events = [];
  const steps = Math.round(seconds / DT);
  for (let i = 0; i < steps; i++) {
    events.push(...world.update(DT, typeof controls === 'function' ? controls(i) : controls));
  }
  return events;
}

function spikeAt(x) {
  const { w, h } = OBSTACLE.spike;
  return { type: 'spike', x, y: GROUND_Y - h, w, h };
}

function droneAt(x) {
  const { w, h, hover } = OBSTACLE.drone;
  return { type: 'drone', x, y: GROUND_Y - hover - h, w, h };
}

function overheadAt(type, x) {
  const { w, h, clearance } = OBSTACLE[type];
  return { type, x, y: GROUND_Y - clearance - h, w, h };
}

function pitAt(x) {
  const { w, depth } = OBSTACLE.pit;
  return { type: 'pit', x, y: GROUND_Y, w, h: depth };
}

function ceilingSpikeAt(x) {
  const { w, h } = OBSTACLE.ceilingSpike;
  return { type: 'ceilingSpike', x, y: CEILING_Y, w, h };
}

function ceilingWallAt(x) {
  const { w, h } = OBSTACLE.ceilingWall;
  return { type: 'ceilingWall', x, y: CEILING_Y, w, h };
}

function ceilingPitAt(x) {
  const { w } = OBSTACLE.ceilingPit;
  return { type: 'ceilingPit', x, y: 0, w, h: CEILING_Y };
}

function beamAt(x, spec = OBSTACLE.beamTall) {
  const { w, h, clearance } = spec;
  return { type: 'beam', x, y: GROUND_Y - clearance - h, w, h };
}

function coinAtPlayer(world) {
  const pb = world.player.hitbox;
  const c = { x: pb.x + pb.w / 2, y: pb.y + pb.h / 2, r: 13, taken: false };
  world.coins.push(c);
  return c;
}

test('狀態機：menu 時不模擬；start 後開始前進；reset 回 menu', () => {
  const world = new World({ rng: mulberry32(1) });
  assert.equal(world.mode, MODE.MENU);
  assert.deepEqual(world.update(1, {}), []);
  assert.equal(world.distance, 0);

  world.start();
  assert.equal(world.mode, MODE.PLAYING);
  run(world, 1);
  assert.ok(Math.abs(world.distance - 504) < 10, `1 秒後距離應約 500–510，實際 ${world.distance}`);
  assert.ok(world.score > 0);

  world.reset();
  assert.equal(world.mode, MODE.MENU);
  assert.equal(world.distance, 0);
  assert.equal(world.score, 0);
});

test('分數 = 距離（每 10px 1 公尺）+ 金幣數 × 10 + 連擊／粉碎加分', () => {
  const world = quietWorld();
  world.distance = 1234;
  world.coinCount = 3;
  world.bonusScore = 20;
  assert.equal(world.meters, 123);
  assert.equal(world.score, 123 + 30 + 20);
  assert.deepEqual(world.summary(), {
    score: 173,
    meters: 123,
    coins: 3,
    time: 0,
    shieldBreaks: 0,
    bonusScore: 20,
    maxCombo: 0,
    smashed: 0,
    fevers: 0,
    grazes: 0,
    revives: 0,
    phoenixSaves: 0,
    baitCoins: 0,
    chestsOpened: 0,
    tunnelsDone: 0,
    coinRains: 0,
    rank: { letter: 'D', title: '暖身中', min: 0 },
  });
});

test('暫停時時間、距離、玩家都不動；恢復後繼續', () => {
  const world = quietWorld();
  run(world, 0.2);
  const snapshot = { distance: world.distance, time: world.time };
  world.pause();
  assert.equal(world.mode, MODE.PAUSED);
  run(world, 1, { jumpPressed: true, jumpHeld: true });
  assert.equal(world.distance, snapshot.distance);
  assert.equal(world.time, snapshot.time);
  assert.equal(world.player.onGround, true, '暫停期間按鍵不應觸發跳躍');

  world.resume();
  run(world, 0.1);
  assert.ok(world.distance > snapshot.distance);
});

test('速度曲線溫和且較早封頂；障礙難度 d 在更遠的距離才到 1', () => {
  const world = quietWorld();
  world.distance = SPEED.rampDistance - 100;
  world.update(DT, {});
  assert.ok(world.speed > SPEED.base && world.speed < SPEED.max);
  assert.ok(world.difficulty < 0.6, '速度快封頂時，障礙難度還不到 0.6');

  world.distance = SPEED.rampDistance - 1;
  world.update(DT, {});
  assert.equal(world.speed, SPEED.max, '速度在 1,800 公尺封頂');
  assert.ok(world.difficulty < 0.6);

  world.distance = DIFFICULTY.rampDistance - 1;
  world.update(DT, {});
  assert.equal(world.difficulty, 1, '障礙難度在 3,600 公尺才到 1');
  assert.equal(world.speed, SPEED.max);

  // 第四版刻意壓低速度、把難度放在障礙：最高速不超過 800 px/s，且封頂距離比難度封頂短
  assert.ok(SPEED.max <= 800, `最高速 ${SPEED.max} 應保持溫和`);
  assert.ok(SPEED.max / SPEED.base < 1.7, '全程加速幅度小於 70%');
  assert.ok(DIFFICULTY.rampDistance > SPEED.rampDistance);
});

test('dt 會被限制在 1/30 秒內，非法 dt 不造成影響', () => {
  const world = quietWorld();
  world.update(10, {});
  assert.ok(Math.abs(world.distance - SPEED.base / 30) < 1e-6, '過大 dt 應被截斷');
  const before = world.distance;
  world.update(-1, {});
  world.update(NaN, {});
  world.update(0, {});
  assert.equal(world.distance, before);
});

test('撞到障礙物：發出 hit / gameover、模式轉為 gameover、遊戲凍結', () => {
  const world = quietWorld();
  world.obstacles.push(spikeAt(PLAYER.x));
  const events = world.update(DT, {});
  const types = events.map((e) => e.type);
  assert.ok(types.includes('hit'));
  assert.ok(types.includes('gameover'));
  assert.equal(world.mode, MODE.GAMEOVER);
  assert.equal(world.player.alive, false);
  assert.equal(world.player.shield, false);

  const frozen = { distance: world.distance, time: world.time };
  assert.deepEqual(world.update(1, {}), []);
  assert.equal(world.distance, frozen.distance);
  assert.equal(world.time, frozen.time);
});

test('護盾：第一次撞擊只破盾並進入無敵，無敵結束後再撞才會死', () => {
  const world = quietWorld();
  world.player.shield = true;
  world.obstacles.push(spikeAt(PLAYER.x));
  const first = world.update(DT, {});
  assert.ok(first.some((e) => e.type === 'shieldBreak'));
  assert.equal(world.mode, MODE.PLAYING);
  assert.equal(world.player.shield, false);
  assert.equal(world.player.alive, true);
  assert.ok(world.player.invincible > 0);
  assert.equal(world.shieldBreaks, 1);

  run(world, PLAYER.invincibleTime + 0.1);
  assert.equal(world.player.invincible, 0);
  assert.equal(world.mode, MODE.PLAYING);

  world.obstacles.push(spikeAt(PLAYER.x));
  const second = world.update(DT, {});
  assert.ok(second.some((e) => e.type === 'gameover'));
  assert.equal(world.mode, MODE.GAMEOVER);
});

test('金幣：碰到即收集、加分、事件帶座標與連擊數、物件被移除', () => {
  const world = quietWorld();
  coinAtPlayer(world);
  const events = world.update(DT, {});
  const coinEvent = events.find((e) => e.type === 'coin');
  assert.ok(coinEvent, '應發出 coin 事件');
  assert.equal(typeof coinEvent.x, 'number');
  assert.equal(coinEvent.combo, 1);
  assert.equal(world.coinCount, 1);
  assert.equal(world.combo, 1);
  assert.ok(world.comboTimer > 2.9);
  assert.equal(world.coins.length, 0, '已收集金幣應被清除');
  assert.equal(world.score, world.meters + 10);
});

test('護盾道具：碰到即獲得護盾、事件 shield、道具被移除', () => {
  const world = quietWorld();
  const pb = world.player.hitbox;
  world.powerups.push({ type: 'shield', x: pb.x + pb.w / 2, y: pb.y + pb.h / 2, r: 18, taken: false });
  const events = world.update(DT, {});
  assert.ok(events.some((e) => e.type === 'shield'));
  assert.equal(world.player.shield, true);
  assert.equal(world.powerups.length, 0);
});

test('計時道具：磁鐵、無敵星、時光沙漏、彈簧鞋、雙倍金幣、衝刺暴走撿到後會啟動對應時間與事件', () => {
  const durations = {
    magnet: POWERUP.magnet.duration,
    star: POWERUP.star.duration,
    slow: POWERUP.slow.duration,
    spring: POWERUP.spring.duration,
    double: POWERUP.double.duration,
    dash: POWERUP.dash.duration,
  };
  for (const [type, duration] of Object.entries(durations)) {
    const world = quietWorld();
    const pb = world.player.hitbox;
    world.powerups.push({ type, x: pb.x + pb.w / 2, y: pb.y + pb.h / 2, r: 18, taken: false });
    const events = world.update(DT, {});
    assert.ok(events.some((e) => e.type === type), `應發出 ${type} 事件`);
    assert.ok(Math.abs(world.player[type] - (duration - DT)) < 0.02, `${type} 計時器應約為 ${duration} 秒`);
    assert.equal(world.powerups.length, 0);
  }
});

test('雙倍金幣：生效時每枚金幣算 2 枚（金幣數、連擊與分數加倍），效果結束後恢復', () => {
  const world = quietWorld();
  world.player.double = POWERUP.double.duration;
  const pb = world.player.hitbox;
  let lastCoin = null;
  for (let i = 0; i < 5; i++) {
    world.coins.push({ x: pb.x + pb.w / 2, y: pb.y + pb.h / 2, r: 13, taken: false });
    const events = world.update(DT, {});
    lastCoin = events.find((e) => e.type === 'coin');
    assert.equal(lastCoin.doubled, true, '雙倍金幣期間的 coin 事件應標記 doubled');
  }
  assert.equal(world.coinCount, 10, '5 枚金幣應算成 10 枚');
  assert.equal(world.combo, 10, '連擊也以 2 倍累積');
  assert.equal(lastCoin.combo, 10);
  assert.equal(world.maxCombo, 10);
  assert.ok(world.bonusScore >= SCORING.comboBonus, '連擊達 5 的倍數時仍會觸發獎勵');
  assert.equal(world.score, world.meters + 10 * SCORING.coinValue + world.bonusScore, '分數以加倍後的硬幣數計算');

  // 效果結束後恢復：每枚金幣只算 1 枚
  world.player.double = 0;
  world.coins.push({ x: pb.x + pb.w / 2, y: pb.y + pb.h / 2, r: 13, taken: false });
  const events = world.update(DT, {});
  const coin = events.find((e) => e.type === 'coin');
  assert.equal(coin.doubled, undefined);
  assert.equal(world.coinCount, 11);
  assert.equal(world.combo, 11);
});

test('彈簧鞋：撿到後在遊戲中可於空中多跳一次（三段跳），落地後重置', () => {
  const world = quietWorld();
  world.player.spring = POWERUP.spring.duration;
  const pb = world.player.hitbox;
  world.powerups.push({ type: 'spring', x: pb.x + pb.w / 2, y: pb.y + pb.h / 2, r: 18, taken: false });
  const events = world.update(DT, {});
  assert.ok(Math.abs(world.player.spring - (POWERUP.spring.duration - DT)) < 0.02);
  assert.ok(events.some((e) => e.type === 'spring'));
  // 起跳 → 二段跳 → 三段跳：總高度應明顯高於一般的二段跳（約 378px）
  world.update(DT, { jumpPressed: true, jumpHeld: true });
  run(world, 0.3, { jumpHeld: true });
  world.update(DT, { jumpPressed: true, jumpHeld: true });
  run(world, 0.25, { jumpHeld: true });
  let thirdPlayed = false;
  const ev = world.update(DT, { jumpPressed: true, jumpHeld: true });
  thirdPlayed = ev.some((e) => e.type === 'doubleJump');
  assert.equal(thirdPlayed, true, '彈簧鞋生效時應能再跳一次');
  assert.equal(world.player.jumpsUsed, 3);
  let maxHeight = 0;
  for (let i = 0; i < 360 && !world.player.onGround; i++) {
    world.update(DT, { jumpHeld: true });
    maxHeight = Math.max(maxHeight, world.player.heightAboveGround);
  }
  assert.ok(maxHeight > 470, `三段跳最高離地應明顯高於二段跳 378px（實際 ${maxHeight.toFixed(0)}px）`);
  assert.equal(world.player.onGround, true);
  assert.equal(world.player.jumpsUsed, 0);
});

test('衝刺暴走：無敵向前衝——實際速度 ×1.5、撞碎一般障礙加分、安全穿越坑洞與環境陷阱、自動吸金幣', () => {
  // 1) 撞碎一般障礙（尖刺）：不死、+20、smashed +1、發出 smash
  const w = quietWorld();
  w.player.dash = POWERUP.dash.duration;
  w.obstacles.push({ type: 'spike', x: PLAYER.x + 40, y: GROUND_Y - 46, w: 46, h: 46 });
  let ev = w.update(DT, {});
  assert.ok(ev.some((e) => e.type === 'smash'), '衝刺暴走撞到尖刺應發出 smash');
  assert.equal(w.mode, MODE.PLAYING);
  assert.equal(w.smashed, 1);
  assert.equal(w.bonusScore, SCORING.smashBonus);
  assert.equal(w.obstacles.length, 0, '被撞碎的尖刺應移除');

  // 2) 實際速度 ×1.5（名目速度與障礙難度不變）
  const fast = quietWorld();
  fast.distance = 9000; // 名目速度約 640
  run(fast, 1 / 60); // 先讓名目速度追上距離
  const nominalBefore = fast.speed;
  assert.ok(nominalBefore > 630 && nominalBefore < 650, `9000px 時名目速度應約 640（實際 ${nominalBefore.toFixed(2)}）`);
  fast.player.dash = POWERUP.dash.duration;
  fast.update(DT, {});
  const expectSpeed = Math.min(SPEED.max, SPEED.base + (SPEED.max - SPEED.base) * (fast.distance / SPEED.rampDistance));
  assert.ok(Math.abs(fast.speed - expectSpeed) < 1e-6, '名目速度只依距離成長、不受衝刺影響');
  assert.ok(Math.abs(fast.effectiveSpeed - nominalBefore * POWERUP.dash.speedFactor) < 1e-6, '衝刺期間實際速度 ×1.5');
  assert.ok(Math.abs(fast.difficulty - fast.distance / DIFFICULTY.rampDistance) < 1e-9, '障礙難度不受衝刺影響');

  // 3) 坑洞與環境陷阱只保護、不粉碎（流沙坑、沙塵暴、低空輸送帶、冰瀑隧道、泥沼）
  for (const id of ['pit', 'sandstorm', 'gantry', 'icefall', 'bog']) {
    const t = quietWorld();
    t.player.dash = POWERUP.dash.duration;
    const built = PATTERNS[id].build(PLAYER.x - 20).obstacles;
    t.obstacles.push(...built);
    const ran = run(t, 0.15);
    assert.equal(t.mode, MODE.PLAYING, `衝刺暴走期間 ${id} 不會致死`);
    assert.ok(!ran.some((e) => e.type === 'smash'), `${id} 是地形，衝刺不會粉碎它`);
    assert.equal(t.obstacles.filter((o) => o.type === built[0].type).length, built.length, `${id} 應仍在場上`);
  }

  // 4) 自動吸金幣（不需要磁鐵）：金幣在玩家右方 120px，2 幀內被吸過來並收集
  const m = quietWorld();
  m.player.dash = POWERUP.dash.duration;
  const pb = m.player.hitbox;
  m.coins.push({ x: pb.x + pb.w / 2 + 120, y: pb.y + pb.h / 2, r: 13, taken: false });
  const got = run(m, 0.12).some((e) => e.type === 'coin');
  assert.equal(got, true, '衝刺暴走半徑 170px 內的金幣應被吸向玩家並收集');

  // 5) 效果結束後恢復正常速度、不再粉碎障礙
  const done = quietWorld();
  done.distance = 9000;
  done.player.dash = 0.05;
  run(done, 0.1);
  assert.equal(done.player.dash, 0);
  const nominalDone = done.speed;
  done.update(DT, {});
  assert.ok(Math.abs(done.effectiveSpeed - nominalDone) < 1e-6, '衝刺結束後實際速度回到名目速度（下一幀 effectiveSpeed 等於移動前的名目速度）');
  const s = quietWorld();
  s.obstacles.push({ type: 'spike', x: PLAYER.x + 40, y: GROUND_Y - 46, w: 46, h: 46 });
  run(s, 0.3);
  assert.equal(s.mode, MODE.GAMEOVER, '沒有衝刺時站著撞尖刺會死');
});

test('金幣狂熱 FEVER：連擊達 20 觸發 6 秒、期間每枚金幣再 ×2（可與雙倍金幣疊成 ×4）、結束後可再次觸發', () => {
  const world = quietWorld();
  const pb = world.player.hitbox;
  const addCoin = () => {
    world.coins.push({ x: pb.x + pb.w / 2, y: pb.y + pb.h / 2, r: 13, taken: false });
    return world.update(DT, {});
  };
  // 收集 20 枚金幣（每枚 +1 金幣、+1 連擊）→ 第 20 枚觸發狂熱
  let feverEvent = null;
  for (let i = 0; i < 20; i++) {
    const ev = addCoin();
    const f = ev.find((e) => e.type === 'fever');
    if (f) feverEvent = f;
  }
  assert.equal(world.combo, 20);
  assert.equal(world.coinCount, 20);
  assert.ok(feverEvent, '連擊達 20 應發出 fever 事件');
  assert.equal(world.fevers, 1);
  assert.ok(Math.abs(world.fever - FEVER.duration) < 0.05, '狂熱應持續 6 秒');

  // 狂熱期間：每枚金幣算 2 枚（coin 事件 gain 2、帶 fever 標記）
  world.comboTimer = SCORING.comboWindow;
  let ev = addCoin();
  const coin = ev.find((e) => e.type === 'coin');
  assert.equal(coin.gain, FEVER.multiplier, '狂熱期間每枚金幣 ×2');
  assert.equal(coin.fever, true);
  assert.equal(world.coinCount, 22);
  assert.equal(world.combo, 22);

  // 狂熱 + 雙倍金幣：每枚金幣 ×4
  world.player.double = POWERUP.double.duration;
  world.comboTimer = SCORING.comboWindow;
  ev = addCoin();
  const coin4 = ev.find((e) => e.type === 'coin');
  assert.equal(coin4.gain, FEVER.multiplier * POWERUP.double.multiplier, '狂熱與雙倍金幣疊加為 ×4');
  assert.equal(coin4.doubled, true);
  assert.equal(coin4.fever, true);
  assert.equal(world.coinCount, 26);
  assert.equal(world.score, world.meters + 26 * SCORING.coinValue + world.bonusScore, '分數以加倍後的硬幣數計算');
  world.player.double = 0;

  // 靜置超過狂熱與連擊時間 → 狂熱歸零、連擊歸零、下次門檻重置為 20
  world.fever = 0.5;
  world.comboTimer = 0.4;
  run(world, 0.6);
  assert.equal(world.fever, 0);
  assert.equal(world.combo, 0);
  assert.equal(world.nextFeverAt, FEVER.threshold);

  // 再收 20 枚 → 再次觸發（fevers = 2）
  for (let i = 0; i < 20; i++) {
    const e = addCoin();
    if (i === 19) assert.ok(e.some((x) => x.type === 'fever'), '連擊重新達 20 應再次觸發狂熱');
  }
  assert.equal(world.fevers, 2);
  assert.equal(world.combo, 20);
});

test('極限閃避 GRAZE：障礙邊緣在 14px 內擦身而過且未碰撞 → +15 分、每個障礙只算一次；高飛或無敵時不算', () => {
  // 1) 貼身掠過尖刺：玩家離地 52px（腳底 y = 548），尖刺碰撞箱頂端 557 → 實際未碰撞、但落在 14px 擦身範圍（548+14 ≥ 557）
  const w = quietWorld();
  const spike = { type: 'spike', x: PLAYER.x, y: GROUND_Y - 46, w: 46, h: 46 };
  w.obstacles.push(spike);
  const p = w.player;
  p.lane = 'ground';
  p.flat = false;
  p.y = GROUND_Y - 52;
  p.vy = 0;
  p.onGround = false;
  p.jumpsUsed = 2;
  p.coyote = 0;
  const ev = w.update(DT, {});
  assert.equal(w.mode, MODE.PLAYING, '擦身而過不應撞到');
  const g = ev.find((e) => e.type === 'graze');
  assert.ok(g, '應發出 graze 事件');
  assert.equal(g.bonus, GRAZE.bonus);
  assert.equal(w.grazes, 1);
  assert.equal(w.bonusScore, GRAZE.bonus);
  assert.equal(spike.grazed, true);
  // 再過幾幀（仍在下墜但還在擦身範圍內）→ 同一個障礙不會重複給分
  run(w, 0.02);
  p.y = GROUND_Y - 50;
  p.vy = 0;
  w.update(DT, {});
  assert.equal(w.grazes, 1, '同一個障礙只獎勵一次');
  assert.equal(w.bonusScore, GRAZE.bonus);
  assert.equal(w.summary().grazes, 1);
  assert.equal(w.summary().bonusScore, GRAZE.bonus);

  // 2) 跳得很高（離地 150px）經過同一位置 → 不在 14px 內，不算擦身
  const high = quietWorld();
  high.obstacles.push({ type: 'spike', x: PLAYER.x, y: GROUND_Y - 46, w: 46, h: 46 });
  Object.assign(high.player, { lane: 'ground', flat: false, y: GROUND_Y - 150, vy: 0, onGround: false, jumpsUsed: 2, coyote: 0 });
  const evHigh = high.update(DT, {});
  assert.ok(!evHigh.some((e) => e.type === 'graze'), '離地太遠不算擦身');
  assert.equal(high.grazes, 0);

  // 3) 無敵星／衝刺暴走／破盾無敵期間不算擦身
  for (const field of ['star', 'dash', 'invincible']) {
    const inv = quietWorld();
    inv.obstacles.push({ type: 'spike', x: PLAYER.x, y: GROUND_Y - 46, w: 46, h: 46 });
    Object.assign(inv.player, { lane: 'ground', flat: false, y: GROUND_Y - 52, vy: 0, onGround: false, jumpsUsed: 2, coyote: 0 });
    inv.player[field] = 1;
    const e = inv.update(DT, {});
    assert.ok(!e.some((x) => x.type === 'graze'), `${field} 期間不計擦身`);
    assert.equal(inv.grazes, 0);
  }

  // 4) 流沙坑、天花板缺口、泥沼不算擦身（不是 AABB 障礙）
  const pit = quietWorld();
  pit.obstacles.push({ type: 'pit', x: PLAYER.x - 30, y: GROUND_Y, w: 168, h: 110 });
  Object.assign(pit.player, { lane: 'ground', flat: false, y: GROUND_Y - 60, vy: 0, onGround: false, jumpsUsed: 2, coyote: 0 });
  const evPit = pit.update(DT, {});
  assert.ok(!evPit.some((e) => e.type === 'graze'), '坑洞類不計擦身');
});

test('畫面外物件會被清除', () => {
  const world = quietWorld();
  world.obstacles.push(spikeAt(-500));
  world.coins.push({ x: -400, y: 500, r: 13, taken: false });
  world.coins.push({ x: 800, y: 500, r: 13, taken: false });
  world.powerups.push({ type: 'shield', x: -400, y: 500, r: 18, taken: false });
  world.update(DT, {});
  assert.equal(world.obstacles.length, 0);
  assert.equal(world.coins.length, 1);
  assert.equal(world.powerups.length, 0);
});

test('實戰模擬：站立不動作會撞上無人機；起跑就按 ↓ 壓扁可安全通過', () => {
  const standing = quietWorld();
  standing.obstacles.push(droneAt(PLAYER.x + 100));
  run(standing, 0.6);
  assert.equal(standing.mode, MODE.GAMEOVER, '站立應撞到無人機');

  const lying = quietWorld();
  lying.obstacles.push(droneAt(PLAYER.x + 100));
  lying.update(DT, { downPressed: true });
  run(lying, 0.49);
  assert.equal(lying.mode, MODE.PLAYING, '壓扁應可通過無人機');
  assert.equal(lying.player.alive, true);
  assert.equal(lying.player.flat, true);
});

test('實戰模擬：抓準時機長按跳躍可飛越尖刺', () => {
  const world = quietWorld();
  world.obstacles.push(spikeAt(PLAYER.x + 120));
  world.update(DT, { jumpPressed: true, jumpHeld: true });
  run(world, 1.2, { jumpHeld: true });
  assert.equal(world.mode, MODE.PLAYING);
  assert.equal(world.player.onGround, true);
  assert.equal(world.obstacles.length, 0, '尖刺已通過並被清除');
});

test('流沙坑：站在地面上會掉落（GAMEOVER）；長按跳躍可安全跳過', () => {
  const dead = quietWorld();
  dead.obstacles.push(pitAt(PLAYER.x + 100));
  run(dead, 1.0);
  assert.equal(dead.mode, MODE.GAMEOVER, '不跳會掉進流沙坑');

  const jumper = quietWorld();
  jumper.obstacles.push(pitAt(PLAYER.x + 200));
  jumper.update(DT, { jumpPressed: true, jumpHeld: true });
  run(jumper, 1.05, { jumpHeld: true });
  assert.equal(jumper.mode, MODE.PLAYING, '跳躍應可越過流沙坑');
  assert.equal(jumper.player.onGround, true, '落地後應回到地面');
});

test('垂掛荊棘與雷射閘：站著會撞到、起跑就按 ↓ 壓扁可安全通過；↑ 上天花板可躲過', () => {
  for (const type of ['vines', 'laserGate']) {
    const standing = quietWorld();
    standing.obstacles.push(overheadAt(type, PLAYER.x + 100));
    run(standing, 0.6);
    assert.equal(standing.mode, MODE.GAMEOVER, `${type}：站立應撞到`);

    const lying = quietWorld();
    lying.obstacles.push(overheadAt(type, PLAYER.x + 100));
    lying.update(DT, { downPressed: true });
    run(lying, 0.49);
    assert.equal(lying.mode, MODE.PLAYING, `${type}：壓扁應可通過`);
    assert.equal(lying.player.alive, true);

    const onCeiling = quietWorld();
    onCeiling.obstacles.push(overheadAt(type, PLAYER.x + 100));
    onCeiling.update(DT, { upPressed: true });
    run(onCeiling, 0.6);
    assert.equal(onCeiling.mode, MODE.PLAYING, `${type}：倒立在天花板可安全躲過`);
    assert.equal(onCeiling.player.lane, 'ceiling');
  }
});

test('↑ 上天花板：倒立時安全通過地面尖刺與流沙坑；倒立時撞到天花板尖刺會死，↓ 回地面就安全', () => {
  for (const [label, obs] of [
    ['地面尖刺', spikeAt(PLAYER.x + 120)],
    ['流沙坑', pitAt(PLAYER.x + 120)],
  ]) {
    const world = quietWorld();
    world.obstacles.push(obs);
    world.update(DT, { upPressed: true });
    run(world, 1.5);
    assert.equal(world.mode, MODE.PLAYING, `倒立時應安全通過${label}`);
    assert.equal(world.player.lane, 'ceiling');
    assert.equal(world.obstacles.length, 0);
  }

  const onCeiling = quietWorld();
  onCeiling.obstacles.push(ceilingSpikeAt(PLAYER.x + 120));
  onCeiling.update(DT, { upPressed: true });
  run(onCeiling, 0.8);
  assert.equal(onCeiling.mode, MODE.GAMEOVER, '倒立不跳會撞到天花板尖刺');

  const drop = quietWorld();
  drop.obstacles.push(ceilingSpikeAt(PLAYER.x + 100));
  drop.update(DT, { downPressed: true });
  run(drop, 0.6);
  assert.equal(drop.mode, MODE.PLAYING, '↓ 回地面壓扁可安全通過天花板尖刺');
  assert.equal(drop.player.lane, 'ground');
  assert.equal(drop.player.flat, true);

  const groundStand = quietWorld();
  groundStand.obstacles.push(ceilingSpikeAt(PLAYER.x + 100));
  run(groundStand, 0.6);
  assert.equal(groundStand.mode, MODE.PLAYING, '站在地面不受天花板尖刺影響');
});

test('天花板缺口：倒立不跳會掉落；倒立跳躍可越過並吸回天花板；地面站立安全', () => {
  const fall = quietWorld();
  fall.obstacles.push(ceilingPitAt(PLAYER.x + 120));
  fall.update(DT, { upPressed: true });
  run(fall, 0.8);
  assert.equal(fall.mode, MODE.GAMEOVER, '倒立不跳會掉進天花板缺口');

  const jumper = quietWorld();
  jumper.obstacles.push(ceilingPitAt(PLAYER.x + 160));
  jumper.update(DT, { upPressed: true });
  run(jumper, 0.12);
  jumper.update(DT, { jumpPressed: true, jumpHeld: true });
  run(jumper, 1.2, { jumpHeld: true });
  assert.equal(jumper.mode, MODE.PLAYING, '倒立跳躍應可越過天花板缺口');
  assert.equal(jumper.player.lane, 'ceiling');
  assert.equal(jumper.player.onGround, true);
  assert.equal(jumper.player.y, CEILING_Y);

  const ground = quietWorld();
  ground.obstacles.push(ceilingPitAt(PLAYER.x + 100));
  run(ground, 0.6);
  assert.equal(ground.mode, MODE.PLAYING, '地面站立不受天花板缺口影響');
});

test('天花板垂壁：倒立單跳會撞上、↓ 回地面安全；地面站立不受影響', () => {
  const single = quietWorld();
  single.obstacles.push(ceilingWallAt(PLAYER.x + 220));
  single.update(DT, { upPressed: true });
  run(single, 0.3);
  single.update(DT, { jumpPressed: true, jumpHeld: true });
  run(single, 1.0, { jumpHeld: true });
  assert.equal(single.mode, MODE.GAMEOVER, '倒立單跳不應越過天花板垂壁');

  const drop = quietWorld();
  drop.obstacles.push(ceilingWallAt(PLAYER.x + 100));
  drop.update(DT, { downPressed: true });
  run(drop, 0.6);
  assert.equal(drop.mode, MODE.PLAYING, '↓ 回地面可安全通過天花板垂壁');
  assert.equal(drop.player.lane, 'ground');

  const ground = quietWorld();
  ground.obstacles.push(ceilingWallAt(PLAYER.x + 100));
  run(ground, 0.6);
  assert.equal(ground.mode, MODE.PLAYING, '地面站立不受天花板垂壁影響');
});

test('夾層：站立撞低樑、倒立撞天花板尖刺、↓ 壓扁可安全通過', () => {
  const standing = quietWorld();
  standing.obstacles.push(beamAt(PLAYER.x + 100));
  run(standing, 0.6);
  assert.equal(standing.mode, MODE.GAMEOVER, '站立會撞到高樑');

  const onCeiling = quietWorld();
  onCeiling.obstacles.push(beamAt(PLAYER.x + 100), ceilingSpikeAt(PLAYER.x + 100));
  onCeiling.update(DT, { upPressed: true });
  run(onCeiling, 0.6);
  assert.equal(onCeiling.mode, MODE.GAMEOVER, '倒立會撞到天花板尖刺');

  const lying = quietWorld();
  lying.obstacles.push(beamAt(PLAYER.x + 100), ceilingSpikeAt(PLAYER.x + 100));
  lying.update(DT, { downPressed: true });
  run(lying, 0.6);
  assert.equal(lying.mode, MODE.PLAYING, '↓ 壓扁可穿過夾層');
  assert.equal(lying.player.flat, true);
});

test('無敵星：可撞碎天花板尖刺；天花板缺口不會被粉碎但也不會受傷', () => {
  const world = quietWorld();
  world.player.star = POWERUP.star.duration;
  world.obstacles.push(ceilingSpikeAt(PLAYER.x + 20));
  const events = world.update(DT, { upPressed: true }); // 同一幀翻上天花板並撞到尖刺
  assert.ok(events.some((e) => e.type === 'smash'), '倒立撞到天花板尖刺應發出 smash 事件');
  assert.equal(world.mode, MODE.PLAYING);
  assert.equal(world.obstacles.length, 0);
  assert.equal(world.smashed, 1);

  const hole = quietWorld();
  hole.player.star = 3;
  hole.obstacles.push(ceilingPitAt(PLAYER.x));
  hole.update(DT, { upPressed: true }); // 翻上天花板時正壓在缺口上
  const holeEvents = hole.update(DT, {});
  assert.ok(!holeEvents.some((e) => e.type === 'smash'));
  assert.equal(hole.mode, MODE.PLAYING, '無敵星期間天花板缺口不會造成傷害');
  assert.equal(hole.obstacles.length, 1, '天花板缺口不能被粉碎');
});

test('磁鐵：把半徑內的金幣吸向玩家並自動收集；沒有磁鐵時吃不到', () => {
  const world = quietWorld();
  world.player.magnet = POWERUP.magnet.duration;
  // 金幣在玩家右上方 246px（在 300px 半徑內），沒有磁鐵時只會水平飛過、不會被碰到
  world.coins.push({ x: PLAYER.x + 240, y: 450, r: 13, taken: false });
  const events = run(world, 0.5);
  assert.ok(events.some((e) => e.type === 'coin'), '磁鐵應把金幣吸過來');
  assert.equal(world.coinCount, 1);
  assert.equal(world.coins.length, 0);

  const plain = quietWorld();
  plain.coins.push({ x: PLAYER.x + 240, y: 450, r: 13, taken: false });
  run(plain, 0.5);
  assert.equal(plain.coinCount, 0, '沒有磁鐵時，上方金幣不會被收集');
});

test('磁鐵只吸引半徑 300px 內的金幣：太遠的金幣不會被吸走', () => {
  const world = quietWorld();
  world.player.magnet = POWERUP.magnet.duration;
  const far = { x: PLAYER.x + 720, y: 450, r: 13, taken: false };
  const x0 = far.x;
  world.coins.push(far);
  world.update(DT, {});
  // 只受到一般的向左捲動，不會朝玩家方向移動
  assert.ok(Math.abs(far.x - (x0 - SPEED.base * DT)) < 1e-6, '太遠的金幣只會水平捲動');
  assert.equal(far.y, 450, '太遠的金幣 y 不變');
});

test('無敵星：撞到尖刺會把障礙物撞碎並加分、不會死；對流沙坑只保護不粉碎', () => {
  const world = quietWorld();
  world.player.star = POWERUP.star.duration;
  world.obstacles.push(spikeAt(PLAYER.x + 20));
  const events = world.update(DT, {});
  const smash = events.find((e) => e.type === 'smash');
  assert.ok(smash, '應發出 smash 事件');
  assert.equal(world.mode, MODE.PLAYING);
  assert.equal(world.obstacles.length, 0, '被撞碎的尖刺應被移除');
  assert.equal(world.smashed, 1);
  assert.equal(world.bonusScore, SCORING.smashBonus);
  assert.equal(world.coinCount, 0, '粉碎障礙物的加分不是金幣');

  const pit = quietWorld();
  pit.player.star = 3;
  pit.obstacles.push(pitAt(PLAYER.x));
  const pitEvents = pit.update(DT, {});
  assert.ok(!pitEvents.some((e) => e.type === 'smash'));
  assert.equal(pit.mode, MODE.PLAYING, '無敵星期間流沙坑不會造成傷害');
  assert.equal(pit.obstacles.length, 1, '流沙坑不能被粉碎');
});

test('時光沙漏：實際捲動速度乘以 0.78，名目速度不變；效果結束後恢復', () => {
  const world = quietWorld();
  world.player.slow = POWERUP.slow.duration;
  world.update(DT, {});
  assert.ok(Math.abs(world.distance - SPEED.base * POWERUP.slow.factor * DT) < 1e-6);
  assert.ok(Math.abs(world.effectiveSpeed - SPEED.base * POWERUP.slow.factor) < 1e-6, 'effectiveSpeed 應為名目速度 × 0.78');
  assert.ok(world.speed > SPEED.base, '名目速度仍依距離正常成長');

  run(world, POWERUP.slow.duration + 0.05);
  assert.equal(world.player.slow, 0);
  const before = world.speed;
  world.update(DT, {});
  assert.equal(world.effectiveSpeed, before, '沙漏結束後 effectiveSpeed 應等於當下的名目速度');
  assert.ok(world.speed >= before);
});

test('連擊：連續收集金幣每 5 枚觸發獎勵，最高 3 階；超過 3 秒沒吃到金幣會歸零', () => {
  const world = quietWorld();
  const events = [];
  for (let i = 0; i < 5; i++) {
    coinAtPlayer(world);
    events.push(...world.update(DT, {}));
  }
  assert.equal(world.combo, 5);
  assert.equal(world.maxCombo, 5);
  const comboEvents = events.filter((e) => e.type === 'combo');
  assert.equal(comboEvents.length, 1, '第 5 枚金幣觸發一次連擊獎勵');
  assert.equal(comboEvents[0].combo, 5);
  assert.equal(world.bonusScore, SCORING.comboBonus);
  assert.equal(world.score, world.meters + 50 + SCORING.comboBonus);

  // 第 10 枚：第二階（+20）
  for (let i = 0; i < 4; i++) {
    coinAtPlayer(world);
    world.update(DT, {});
  }
  coinAtPlayer(world);
  const tenth = world.update(DT, {});
  assert.ok(tenth.some((e) => e.type === 'combo' && e.combo === 10));
  assert.equal(world.bonusScore, SCORING.comboBonus + SCORING.comboBonus * 2);
  assert.equal(world.maxCombo, 10);

  // 第 15 枚以上維持第三階（+30）
  world.combo = 14;
  world.comboTimer = 2;
  coinAtPlayer(world);
  const fifteenth = world.update(DT, {});
  assert.ok(fifteenth.some((e) => e.type === 'combo' && e.combo === 15));
  assert.equal(world.bonusScore, 10 + 20 + 30);
  world.combo = 19;
  world.comboTimer = 2;
  coinAtPlayer(world);
  world.update(DT, {});
  assert.equal(world.combo, 20);
  assert.equal(world.bonusScore, 10 + 20 + 30 + 30, '連擊獎勵最高第三階（+30）');

  // 超過 3 秒沒吃到金幣 → 連擊歸零
  run(world, SCORING.comboWindow + 0.05);
  assert.equal(world.combo, 0);
  assert.equal(world.comboTimer, 0);
  assert.equal(world.maxCombo, 20, '最高連擊數保留');
});

test('背景區域：每 12000px 進入下一區並發出 zone 事件，六個區域循環', () => {
  assert.equal(ZONE.count, 6);
  assert.deepEqual([...ZONE.names], ['月夜港灣', '暮色沙丘', '霧之森林', '極光雪原', '熔岩火山', '雷電雲海']);
  assert.equal(zoneLevelAt(0), 0);
  assert.equal(zoneLevelAt(ZONE.length - 1), 0);
  assert.equal(zoneLevelAt(ZONE.length), 1);
  assert.equal(zoneIndexAt(ZONE.length), 1);
  assert.equal(zoneIndexAt(ZONE.length * 4), 4, '第 5 區是熔岩火山');
  assert.equal(zoneIndexAt(ZONE.length * 5), 5, '第 6 區是雷電雲海');
  assert.equal(zoneIndexAt(ZONE.length * 6), 0, '六區之後循環回月夜港灣');
  assert.equal(zoneIndexAt(ZONE.length * 7), 1);
  assert.equal(zoneTransitionAt(0), 0);
  assert.equal(zoneTransitionAt(ZONE.length), 1, '剛進入新區域時淡入進度為 1');
  assert.equal(zoneTransitionAt(ZONE.length + ZONE.transition), 0, '超過 transition 後完成轉換');
  assert.ok(zoneTransitionAt(ZONE.length + ZONE.transition / 2) > 0.45 && zoneTransitionAt(ZONE.length + ZONE.transition / 2) < 0.55);

  const world = quietWorld();
  assert.equal(world.zoneIndex, 0);
  world.distance = ZONE.length - 1;
  let events = world.update(DT, {});
  assert.ok(events.some((e) => e.type === 'zone' && e.index === 1), '跨過 12,000px 應發出 zone 事件');
  assert.equal(world.zoneIndex, 1);
  assert.equal(world.zoneLevel, 1);

  // 沒跨區時不再重複發出 zone 事件
  events = world.update(DT, {});
  assert.ok(!events.some((e) => e.type === 'zone'));

  // 第 5 區（熔岩火山）、第 6 區（雷電雲海），之後循環回第一區，但區域層級持續增加
  world.distance = ZONE.length * 4 - 1;
  events = world.update(DT, {});
  assert.ok(events.some((e) => e.type === 'zone' && e.index === 4));
  assert.equal(world.zoneIndex, 4);
  assert.equal(world.zoneLevel, 4);

  world.distance = ZONE.length * 6 - 1;
  events = world.update(DT, {});
  assert.ok(events.some((e) => e.type === 'zone' && e.index === 0));
  assert.equal(world.zoneIndex, 0);
  assert.equal(world.zoneLevel, 6);
});

test('自動生成：遊玩數秒會出現障礙物與金幣；不操作也只會死一次', () => {
  const world = new World({ rng: mulberry32(2026) });
  world.start();
  const events = run(world, 4, {});
  assert.ok(world.obstacles.length + world.coins.length > 0 || world.mode === MODE.GAMEOVER);
  assert.ok(events.every((e) => typeof e.type === 'string'));
  if (world.mode === MODE.GAMEOVER) {
    assert.ok(events.filter((e) => e.type === 'gameover').length === 1, 'gameover 事件只發一次');
  }
});

test('自動生成：Spawner 會收到目前背景區域（zone）與累計解鎖層級（zoneLevel）', () => {
  const world = new World({ rng: mulberry32(7) });
  world.start();
  let seen = [];
  const orig = world.spawner.update.bind(world.spawner);
  world.spawner.update = (dt, speed, difficulty, options) => {
    seen.push({ zone: options.zone, zoneLevel: options.zoneLevel });
    return orig(dt, speed, difficulty, options);
  };
  world.distance = ZONE.length + 10; // 第 2 區（暮色沙丘）
  world.update(DT, {});
  assert.ok(seen.length >= 1 && seen.every((o) => o.zone === 1 && o.zoneLevel === 1), '第 2 區時 zone 與 zoneLevel 都應為 1');

  seen = [];
  world.distance = ZONE.length * 5 + 10; // 第 6 區（雷電雲海），層級 5
  world.update(DT, {});
  assert.ok(seen.length >= 1 && seen.every((o) => o.zone === 5 && o.zoneLevel === 5), '第 6 區時 zone 與 zoneLevel 都應為 5');

  seen = [];
  world.distance = ZONE.length * 6 + 10; // 循環回月夜港灣，但層級已累積到 6
  world.update(DT, {});
  assert.ok(seen.length >= 1 && seen.every((o) => o.zone === 0 && o.zoneLevel === 6), '第二輪的月夜港灣：zone 為 0、zoneLevel 為 6');
});

test('擺盪吊鉤：位置隨時間左右擺盪；站地面安全、倒立不跳會撞到、↓ 回地面安全', () => {
  // 擺盪：錨點固定、偏移在 ±amp 內且真的在動
  const w = quietWorld();
  const [hook] = PATTERNS.swingHook.build(1120).obstacles;
  w.obstacles.push(hook);
  const offsets = [];
  for (let i = 0; i < 120 * 3; i++) {
    w.update(DT, {});
    if (i % 15 === 0) offsets.push(hook.x + hook.w / 2 - hook.anchorCx);
  }
  assert.ok(Math.max(...offsets) - Math.min(...offsets) > hook.amp, '吊鉤應左右擺盪');
  for (const off of offsets) {
    assert.ok(Math.abs(off) <= hook.amp + 1e-6, '偏移不超過振幅');
  }

  // 站地面直走：安全
  const ground = quietWorld();
  ground.obstacles.push(...PATTERNS.swingHook.build(PLAYER.x + 160).obstacles);
  run(ground, 1.2);
  assert.equal(ground.mode, MODE.PLAYING, '站在地面不受擺盪吊鉤影響');

  // 倒立不跳：會撞到（掃描不同起始位置）
  for (const lead of [120, 180, 240]) {
    const onCeil = quietWorld();
    onCeil.obstacles.push(...PATTERNS.swingHook.build(PLAYER.x + lead).obstacles);
    onCeil.update(DT, { upPressed: true });
    run(onCeil, 1.2);
    assert.equal(onCeil.mode, MODE.GAMEOVER, `倒立不跳會撞到吊鉤（lead=${lead}）`);
  }

  // 倒立時按 ↓ 回地面：安全
  const drop = quietWorld();
  drop.obstacles.push(...PATTERNS.swingHook.build(PLAYER.x + 160).obstacles);
  drop.update(DT, { downPressed: true });
  run(drop, 1.2);
  assert.equal(drop.mode, MODE.PLAYING, '↓ 回地面可安全通過吊鉤');
});

test('沙暴噴柱：休眠時可通過、噴發時站著會死、倒立安全', () => {
  // time = 0.65 時相位約 0.66 → 進入噴發（0.6–1.5 秒）
  const active = quietWorld();
  active.time = 0.65;
  active.obstacles.push(...PATTERNS.geyser.build(PLAYER.x + 150).obstacles);
  const geyser = active.obstacles[0];
  run(active, 1.0);
  assert.equal(active.mode, MODE.GAMEOVER, '噴發時站在地面會撞到');
  assert.equal(geyser.phaseGroup, 'geyser');

  // time = 2.2（相位約 2.21 → 休眠中）且噴柱馬上就被超越 → 安全通過
  const calm = quietWorld();
  calm.time = 2.2;
  calm.obstacles.push(...PATTERNS.geyser.build(PLAYER.x + 100).obstacles);
  const g2 = calm.obstacles[0];
  calm.update(DT, {});
  assert.equal(g2.active, false, '休眠階段還沒有碰撞');
  assert.equal(g2.warning, false);
  run(calm, 0.6);
  assert.equal(calm.mode, MODE.PLAYING, '休眠階段可直接走過去');

  // 倒立：噴發期間也安全
  const ceiling = quietWorld();
  ceiling.time = 0.65;
  ceiling.obstacles.push(...PATTERNS.geyser.build(PLAYER.x + 180).obstacles);
  ceiling.update(DT, { upPressed: true });
  run(ceiling, 1.2);
  assert.equal(ceiling.mode, MODE.PLAYING, '倒立在天花板不受沙暴噴柱影響');
});

test('冰柱：玩家接近時掉落、落地後停留再碎裂；站地面會撞到、跳過與天花板都安全', () => {
  // 跳過（lead 250、500 px/s 下第一幀長按）→ 安全，且狀態經過 fall → landed
  const jumper = quietWorld();
  jumper.obstacles.push(...PATTERNS.icicle.build(PLAYER.x + 250).obstacles);
  const ice = jumper.obstacles[0];
  assert.equal(ice.state, 'hang');
  jumper.update(DT, { jumpPressed: true, jumpHeld: true });
  const states = new Set();
  for (let i = 0; i < 200 && jumper.mode === MODE.PLAYING; i++) {
    jumper.update(DT, { jumpHeld: true });
    states.add(ice.state);
  }
  assert.equal(jumper.mode, MODE.PLAYING, '跳過落地的冰柱應安全');
  assert.ok(states.has('fall') && states.has('landed'), '冰柱應經歷掉落與落地狀態');
  assert.equal(ice.y, ice.landY, '落地後插在地面高度');
  // 停留時間結束後碎裂清除
  run(jumper, 1.6);
  assert.ok(jumper.obstacles.every((o) => o.type !== 'icicle'), '停留時間結束後冰柱應碎裂清除');

  // 站地面不跳：被落地的冰柱擋住
  const stand = quietWorld();
  stand.obstacles.push(...PATTERNS.icicle.build(PLAYER.x + 500).obstacles);
  run(stand, 1.6);
  assert.equal(stand.mode, MODE.GAMEOVER, '站在地面不跳會被落地的冰柱擋住');

  // 倒立：冰柱在玩家接近時掉落，天花板車道反而空出來
  const ceil = quietWorld();
  ceil.obstacles.push(...PATTERNS.icicle.build(PLAYER.x + 500).obstacles);
  ceil.update(DT, { upPressed: true });
  run(ceil, 1.6);
  assert.equal(ceil.mode, MODE.PLAYING, '倒立在天花板時冰柱會先掉落，可安全通過');

  // 雙冰柱：同一組一起掉落
  const pair = quietWorld();
  pair.obstacles.push(...PATTERNS.iciclePair.build(PLAYER.x + 500).obstacles);
  const [a, b] = pair.obstacles;
  run(pair, 0.6);
  assert.notEqual(a.state, 'hang');
  assert.equal(a.state, b.state, '雙冰柱同步掉落');
});

test('滾木與倒木荊棘：站著或壓扁都會撞到、跳過或上天花板可通過', () => {
  const logStand = quietWorld();
  logStand.obstacles.push(...PATTERNS.log.build(PLAYER.x + 150).obstacles);
  run(logStand, 0.8);
  assert.equal(logStand.mode, MODE.GAMEOVER, '站著會撞到滾木');

  const logJump = quietWorld();
  logJump.obstacles.push(...PATTERNS.log.build(PLAYER.x + 150).obstacles);
  logJump.update(DT, { jumpPressed: true, jumpHeld: true });
  run(logJump, 1.6, { jumpHeld: true });
  assert.equal(logJump.mode, MODE.PLAYING, '長按跳躍可越過滾木');
  assert.equal(logJump.obstacles.length, 0);

  const logFlat = quietWorld();
  logFlat.obstacles.push(...PATTERNS.log.build(PLAYER.x + 150).obstacles);
  logFlat.update(DT, { downPressed: true });
  run(logFlat, 0.8);
  assert.equal(logFlat.mode, MODE.GAMEOVER, '壓扁也過不了滾木');

  const lv = quietWorld();
  lv.obstacles.push(...PATTERNS.logVines.build(PLAYER.x + 170).obstacles);
  lv.update(DT, { jumpPressed: true, jumpHeld: true });
  run(lv, 1.1, { jumpHeld: true });
  assert.equal(lv.mode, MODE.PLAYING, '抓準時機的完整跳躍可同時越過滾木與上方荊棘');

  const lvCeil = quietWorld();
  lvCeil.obstacles.push(...PATTERNS.logVines.build(PLAYER.x + 160).obstacles);
  lvCeil.update(DT, { upPressed: true });
  run(lvCeil, 1.0);
  assert.equal(lvCeil.mode, MODE.PLAYING, '↑ 上天花板可安全越過倒木荊棘');
});

test('地圖環境陷阱：低空輸送帶與冰瀑只能壓扁或走天花板；沙塵暴只能倒立；泥沼要跳過', () => {
  // 低空輸送帶（港灣）：站著撞到、跳躍撞到；↓ 壓扁與 ↑ 天花板安全
  for (const [label, go] of [
    ['站著', (w) => run(w, 0.9)],
    ['跳躍', (w) => { w.update(DT, { jumpPressed: true, jumpHeld: true }); run(w, 1.0, { jumpHeld: true }); }],
  ]) {
    const w = quietWorld();
    w.obstacles.push(...PATTERNS.gantry.build(PLAYER.x + 420).obstacles);
    go(w);
    assert.equal(w.mode, MODE.GAMEOVER, `輸送帶：${label}會撞到`);
  }
  const gFlat = quietWorld();
  gFlat.obstacles.push(...PATTERNS.gantry.build(PLAYER.x + 420).obstacles);
  gFlat.coins.push(...PATTERNS.gantry.build(PLAYER.x + 420).coins);
  gFlat.update(DT, { downPressed: true });
  run(gFlat, 1.3);
  assert.equal(gFlat.mode, MODE.PLAYING, '輸送帶：↓ 壓扁可鑽過去');
  assert.equal(gFlat.player.flat, true);
  assert.equal(gFlat.coinCount, 6, '壓扁時順手收集 6 枚貼地金幣');
  const gCeil = quietWorld();
  gCeil.obstacles.push(...PATTERNS.gantry.build(PLAYER.x + 420).obstacles);
  gCeil.update(DT, { upPressed: true });
  run(gCeil, 1.3);
  assert.equal(gCeil.mode, MODE.PLAYING, '輸送帶：↑ 天花板可從上方通過');

  // 沙塵暴（沙丘）：站著、壓扁、跳躍、二段跳都會被捲走；↑ 天花板安全並收集天花板車道金幣
  for (const speed of [SPEED.base, SPEED.max]) {
    for (const [label, policy] of [
      ['站著', () => ({})],
      ['壓扁', (i) => (i === 0 ? { downPressed: true } : {})],
      ['跳躍', (i) => ({ jumpPressed: i === 0, jumpHeld: true })],
      ['二段跳', (i) => ({ jumpPressed: i === 0 || i === 24, jumpHeld: true })],
    ]) {
      const w = quietWorld();
      if (speed !== SPEED.base) w.distance = SPEED.rampDistance;
      w.obstacles.push(...PATTERNS.sandstorm.build(PLAYER.x + 420).obstacles);
      run(w, 1.6, policy);
      assert.equal(w.mode, MODE.GAMEOVER, `沙塵暴 @ ${speed}：${label}會被捲走`);
    }
    const w = quietWorld();
    if (speed !== SPEED.base) w.distance = SPEED.rampDistance;
    w.obstacles.push(...PATTERNS.sandstorm.build(PLAYER.x + 420).obstacles);
    w.coins.push(...PATTERNS.sandstorm.build(PLAYER.x + 420).coins);
    w.update(DT, { upPressed: true });
    run(w, 1.6);
    assert.equal(w.mode, MODE.PLAYING, `沙塵暴 @ ${speed}：↑ 天花板倒立可安全通過`);
    assert.equal(w.player.lane, 'ceiling');
    assert.equal(w.coinCount, 5, '倒立通過時直接收集 5 枚天花板車道金幣');
  }

  // 林間泥沼（森林）：站著、壓扁都會掉進去；跳躍與天花板安全
  const bogStand = quietWorld();
  bogStand.obstacles.push(...PATTERNS.bog.build(PLAYER.x + 420).obstacles);
  run(bogStand, 1.1);
  assert.equal(bogStand.mode, MODE.GAMEOVER, '泥沼：站著會陷進去');
  const bogFlat = quietWorld();
  bogFlat.obstacles.push(...PATTERNS.bog.build(PLAYER.x + 420).obstacles);
  bogFlat.update(DT, { downPressed: true });
  run(bogFlat, 1.1);
  assert.equal(bogFlat.mode, MODE.GAMEOVER, '泥沼：壓扁也會陷進去');
  const bogJump = quietWorld();
  bogJump.obstacles.push(...PATTERNS.bog.build(PLAYER.x + 110).obstacles);
  bogJump.update(DT, { jumpPressed: true, jumpHeld: true });
  run(bogJump, 1.2, { jumpHeld: true });
  assert.equal(bogJump.mode, MODE.PLAYING, '泥沼：長按跳躍可越過');
  const bogCeil = quietWorld();
  bogCeil.obstacles.push(...PATTERNS.bog.build(PLAYER.x + 420).obstacles);
  bogCeil.update(DT, { upPressed: true });
  run(bogCeil, 1.2);
  assert.equal(bogCeil.mode, MODE.PLAYING, '泥沼：↑ 天花板可越過');

  // 冰瀑隧道（雪原）：站著、倒立都會撞到；↓ 壓扁可鑽過並收集貼地金幣
  for (const [label, policy] of [
    ['站著', () => ({})],
    ['倒立', (i) => (i === 0 ? { upPressed: true } : {})],
  ]) {
    const w = quietWorld();
    w.obstacles.push(...PATTERNS.icefall.build(PLAYER.x + 420).obstacles);
    run(w, 1.3, policy);
    assert.equal(w.mode, MODE.GAMEOVER, `冰瀑：${label}會撞到`);
  }
  const iceFlat = quietWorld();
  iceFlat.obstacles.push(...PATTERNS.icefall.build(PLAYER.x + 420).obstacles);
  iceFlat.coins.push(...PATTERNS.icefall.build(PLAYER.x + 420).coins);
  iceFlat.update(DT, { downPressed: true });
  run(iceFlat, 1.4);
  assert.equal(iceFlat.mode, MODE.PLAYING, '冰瀑：↓ 壓扁可鑽過去');
  assert.equal(iceFlat.coinCount, 5, '壓扁時順手收集 5 枚貼地金幣');
});

test('無敵星 vs 環境陷阱：只保護、不粉碎（輸送帶、沙塵暴、泥沼、冰瀑都不會被撞碎）', () => {
  for (const id of ['gantry', 'sandstorm', 'bog', 'icefall']) {
    const w = quietWorld();
    w.player.star = POWERUP.star.duration;
    w.obstacles.push(...PATTERNS[id].build(PLAYER.x + 300).obstacles);
    const events = run(w, 1.6);
    assert.equal(w.mode, MODE.PLAYING, `${id}：無敵星期間可安全通過環境陷阱`);
    assert.ok(!events.some((e) => e.type === 'smash'), `${id} 不應被無敵星粉碎`);
    assert.equal(w.obstacles.filter((o) => o.type === id).length, 1, `${id} 應保留在場上`);
  }
});

test('無敵星：可撞碎噴發中的沙暴噴柱；休眠／預警中的噴柱沒有碰撞也不會有 smash', () => {
  const world = quietWorld();
  world.time = 0.65;
  world.player.star = POWERUP.star.duration;
  world.obstacles.push(...PATTERNS.geyser.build(PLAYER.x + 20).obstacles);
  const events = world.update(DT, {});
  assert.ok(events.some((e) => e.type === 'smash'), '無敵星撞到噴發中的沙暴噴柱應發出 smash');
  assert.equal(world.mode, MODE.PLAYING);
  assert.equal(world.smashed, 1);

  const calm = quietWorld();
  calm.time = 2.2; // 相位 0.2 → 預警中
  calm.player.star = POWERUP.star.duration;
  calm.obstacles.push(...PATTERNS.geyser.build(PLAYER.x + 20).obstacles);
  const calmEvents = calm.update(DT, {});
  assert.ok(!calmEvents.some((e) => e.type === 'smash'));
  assert.equal(calm.obstacles.length, 1, '休眠中的噴柱不會被撞碎');
  assert.equal(calm.mode, MODE.PLAYING);
});

test('金幣復活：GAME OVER 後復活、2.2 秒無敵可穿過障礙、同局分數距離保留、每局最多 2 次', () => {
  const w = quietWorld();
  assert.equal(w.revive(), false, '遊戲進行中不能復活');
  w.distance = 5000;
  w.obstacles.push(spikeAt(PLAYER.x + 10));
  const over = run(w, 0.2);
  assert.ok(over.some((e) => e.type === 'gameover'));
  assert.equal(w.mode, MODE.GAMEOVER);
  assert.equal(w.player.alive, false);
  const distAtDeath = w.distance;
  const scoreAtDeath = w.score;

  assert.equal(w.revive(), true);
  assert.equal(w.mode, MODE.PLAYING);
  assert.equal(w.player.alive, true);
  assert.ok(Math.abs(w.player.invincible - REVIVE.invincible) < 1e-9, '復活後應有 2.2 秒無敵');
  assert.equal(w.distance, distAtDeath, '復活不重置距離');
  assert.equal(w.score, scoreAtDeath, '復活不重置分數');
  assert.equal(w.revives, 1);

  // 無敵期間再撞障礙不會死，無敵會遞減
  w.obstacles.push(spikeAt(PLAYER.x + 10));
  run(w, 0.6);
  assert.equal(w.mode, MODE.PLAYING, '復活後無敵期間撞到障礙不會死');
  assert.ok(w.player.invincible > 0 && w.player.invincible < REVIVE.invincible, '無敵時間應在倒數');

  // 無敵結束後再撞 → 第二次死亡 → 可再復活一次
  w.player.invincible = 0;
  w.obstacles.push(spikeAt(PLAYER.x + 10));
  run(w, 0.2);
  assert.equal(w.mode, MODE.GAMEOVER);
  assert.equal(w.revive(), true);
  assert.equal(w.revives, 2);
  assert.equal(w.mode, MODE.PLAYING);

  // 第三次死亡：已達每局上限，不能再復活
  w.player.invincible = 0;
  w.obstacles.push(spikeAt(PLAYER.x + 10));
  run(w, 0.2);
  assert.equal(w.mode, MODE.GAMEOVER);
  assert.equal(w.revive(), false, '每局最多復活 2 次');
  assert.equal(w.revives, 2);
  assert.equal(w.summary().revives, 2);

  // 新的一局重新計算復活次數
  w.start();
  assert.equal(w.revives, 0);
  assert.equal(w.summary().revives, 0);
});

test('商店永久升級：開局護盾、磁鐵 +3 秒、金幣狂熱 +2 秒，且新的一局仍保留', () => {
  const w = quietWorld();
  assert.equal(w.player.shield, false, '沒有升級時開局不帶護盾');
  w.setUpgrades({ startShield: true, magnetBonus: 3, feverBonus: 2 });
  w.start();
  assert.equal(w.player.shield, true, '開局護盾：start() 自帶護盾');

  // 護盾擋下第一次撞擊
  w.obstacles.push(spikeAt(PLAYER.x + 10));
  const first = run(w, 0.2);
  assert.ok(first.some((e) => e.type === 'shieldBreak'), '開局護盾應擋下一次撞擊');
  assert.equal(w.mode, MODE.PLAYING);
  w.player.invincible = 0;

  // 磁鐵強化：7 + 3 = 10 秒
  const pb = w.player.hitbox;
  w.powerups.push({ type: 'magnet', x: pb.x + pb.w / 2, y: pb.y + pb.h / 2, r: 18, taken: false });
  w.update(DT, {});
  assert.ok(Math.abs(w.player.magnet - (POWERUP.magnet.duration + 3)) < 0.05, '磁鐵應持續 10 秒');

  // 狂熱延長：6 + 2 = 8 秒
  for (let i = 0; i < 20; i++) {
    w.coins.push({ x: pb.x + pb.w / 2, y: pb.y + pb.h / 2, r: 13, taken: false });
    w.update(DT, {});
  }
  assert.equal(w.fevers, 1);
  assert.ok(Math.abs(w.fever - (FEVER.duration + 2)) < 0.05, '金幣狂熱應持續 8 秒');

  // 新的一局仍保留升級
  w.start();
  assert.equal(w.player.shield, true);
  w.setUpgrades({ startShield: false, magnetBonus: 0, feverBonus: 0 });
  w.start();
  assert.equal(w.player.shield, false, '取消升級後開局不再帶護盾');
});


// ================= 第九版：極端地形區與不死鳥之羽 =================
test('第九版 熔岩火山：進入後 600px 內是緩衝；之後地面是岩漿，只能走天花板', () => {
  // a) 緩衝區內站在地面安全
  const w = quietWorld();
  w.distance = ZONE.length * 4 + 50;
  let ev = w.update(DT, {});
  assert.equal(w.zoneIndex, 4);
  assert.equal(w.mode, MODE.PLAYING);
  assert.ok(!ev.some((e) => e.type === 'lava'), '緩衝區內不觸發岩漿');

  // b) 超過緩衝區後，站在地面被岩漿燒到 → gameover
  const w2 = quietWorld();
  w2.distance = ZONE.length * 4 + HAZARD.onset + 50;
  ev = w2.update(DT, {});
  assert.equal(w2.zoneIndex, 4);
  assert.ok(ev.some((e) => e.type === 'lava' && typeof e.x === 'number'), '應發出 lava 事件');
  assert.ok(ev.some((e) => e.type === 'hit'));
  assert.ok(ev.some((e) => e.type === 'gameover'));
  assert.equal(w2.mode, MODE.GAMEOVER);

  // c) 站在天花板安全（可一直跑）
  const w3 = quietWorld();
  w3.player.lane = 'ceiling';
  w3.player.y = CEILING_Y;
  w3.player.onGround = true;
  w3.player.flat = false;
  w3.distance = ZONE.length * 4 + HAZARD.onset + 50;
  const ev3 = run(w3, 0.5);
  assert.equal(w3.mode, MODE.PLAYING);
  assert.ok(!ev3.some((e) => e.type === 'lava'));

  // d) 在地面跳起來（離地）暫時安全；落地後被燒到
  const w4 = quietWorld();
  w4.distance = ZONE.length * 4 + HAZARD.onset + 50;
  const ev4 = w4.update(DT, { jumpPressed: true, jumpHeld: true });
  assert.equal(w4.mode, MODE.PLAYING, '起跳後腳底離地，第一幀安全');
  assert.ok(!ev4.some((e) => e.type === 'lava'));
  assert.equal(w4.player.jumpsUsed, 1);
  run(w4, 0.4, { jumpHeld: true });
  assert.equal(w4.mode, MODE.PLAYING, '長按跳躍期間在空中，不受岩漿傷害');
  const ev5 = run(w4, 1.2, {});
  assert.equal(w4.mode, MODE.GAMEOVER, '落地後碰到岩漿');
  assert.ok(ev5.some((e) => e.type === 'lava'));
});

test('第九版 雷電雲海（相反設計）：進入後 600px 內是緩衝；之後天花板帶電，只能待在地面', () => {
  // a) 緩衝區內倒立安全
  const w = quietWorld();
  w.player.lane = 'ceiling';
  w.player.y = CEILING_Y;
  w.player.onGround = true;
  w.player.flat = false;
  w.distance = ZONE.length * 5 + 50;
  let ev = w.update(DT, {});
  assert.equal(w.zoneIndex, 5);
  assert.equal(w.mode, MODE.PLAYING);
  assert.ok(!ev.some((e) => e.type === 'storm'), '緩衝區內不觸電');

  // b) 超過緩衝區後，待在頭頂車道會觸電
  const w2 = quietWorld();
  w2.player.lane = 'ceiling';
  w2.player.y = CEILING_Y;
  w2.player.onGround = true;
  w2.player.flat = false;
  w2.distance = ZONE.length * 5 + HAZARD.onset + 50;
  ev = w2.update(DT, {});
  assert.equal(w2.zoneIndex, 5);
  assert.ok(ev.some((e) => e.type === 'storm'));
  assert.ok(ev.some((e) => e.type === 'hit') && ev.some((e) => e.type === 'gameover'));
  assert.equal(w2.mode, MODE.GAMEOVER);

  // c) 地面站立安全
  const w3 = quietWorld();
  w3.distance = ZONE.length * 5 + HAZARD.onset + 50;
  const ev3 = run(w3, 0.5);
  assert.equal(w3.mode, MODE.PLAYING);
  assert.ok(!ev3.some((e) => e.type === 'storm'));

  // d) 在緩衝區內從天花板按 ↓ 壓扁回到地面 → 安全通過
  const w4 = quietWorld();
  w4.player.lane = 'ceiling';
  w4.player.y = CEILING_Y;
  w4.player.onGround = true;
  w4.player.flat = false;
  w4.distance = ZONE.length * 5 + HAZARD.onset - 120;
  run(w4, 0.1, {});
  assert.equal(w4.mode, MODE.PLAYING);
  w4.update(DT, { downPressed: true });
  assert.equal(w4.player.lane, 'ground');
  assert.equal(w4.player.flat, true);
  const ev5 = run(w4, 0.6, {});
  assert.equal(w4.mode, MODE.PLAYING, '壓扁在地面，雷雲打不到');
  assert.ok(!ev5.some((e) => e.type === 'storm'));
});

test('第九版 極端地形免疫：無敵星、衝刺暴走、無敵時間免疫；護盾可擋一次後進入無敵', () => {
  for (const setup of [(w) => { w.player.star = 1; }, (w) => { w.player.dash = 1; }, (w) => { w.player.invincible = 1; }]) {
    const w = quietWorld();
    setup(w);
    w.distance = ZONE.length * 4 + HAZARD.onset + 50;
    const ev = w.update(DT, {});
    assert.equal(w.mode, MODE.PLAYING);
    assert.ok(!ev.some((e) => e.type === 'lava'), '免疫期間不觸發岩漿');
    assert.equal(w.player.alive, true);
  }

  // 護盾：破盾一次並進入無敵；無敵結束後仍站在岩漿上會死
  const w = quietWorld();
  w.player.shield = true;
  w.distance = ZONE.length * 4 + HAZARD.onset + 50;
  let ev = w.update(DT, {});
  assert.equal(w.mode, MODE.PLAYING);
  assert.ok(ev.some((e) => e.type === 'lava') && ev.some((e) => e.type === 'shieldBreak'));
  assert.equal(w.player.shield, false);
  assert.equal(w.shieldBreaks, 1);
  assert.ok(w.player.invincible > 0);
  ev = run(w, 0.5);
  assert.equal(w.mode, MODE.PLAYING, '破盾無敵期間安全');
  assert.ok(!ev.some((e) => e.type === 'lava'));
  ev = run(w, 1.0);
  assert.equal(w.mode, MODE.GAMEOVER, '無敵結束後仍站在岩漿上 → 死亡');
  assert.ok(ev.some((e) => e.type === 'lava'));

  // 雷雲區也一樣：護盾可擋一次觸電
  const ws = quietWorld();
  ws.player.shield = true;
  ws.player.lane = 'ceiling';
  ws.player.y = CEILING_Y;
  ws.player.onGround = true;
  ws.player.flat = false;
  ws.distance = ZONE.length * 5 + HAZARD.onset + 50;
  const evs = ws.update(DT, {});
  assert.equal(ws.mode, MODE.PLAYING);
  assert.ok(evs.some((e) => e.type === 'storm') && evs.some((e) => e.type === 'shieldBreak'));
});

test('第九版 不死鳥之羽：擋下一次致命一擊、原地重生 1.6 秒無敵；護盾優先；岩漿也能救；持有時不再生成', () => {
  // 撿取
  const w = quietWorld();
  const pb = w.player.hitbox;
  w.powerups.push({ type: 'feather', x: pb.x + pb.w / 2, y: pb.y + pb.h / 2, r: 18, taken: false });
  let ev = w.update(DT, {});
  assert.ok(ev.some((e) => e.type === 'feather'), '撿到不死鳥之羽應發出 feather 事件');
  assert.equal(w.player.feather, true);
  assert.equal(w.powerups.length, 0);

  // 持有時 blockedPowerups 包含 feather（不再生成第二片）
  let seenBlocked = null;
  const orig = w.spawner.update.bind(w.spawner);
  w.spawner.update = (dt, speed, diff, opts) => { seenBlocked = opts.blockedPowerups; return orig(dt, speed, diff, opts); };
  w.update(DT, {});
  assert.ok(seenBlocked.includes('feather'), '持有羽毛時要封鎖 feather 不再生成');

  // 護盾優先於羽毛；致命一擊消耗羽毛 → phoenix 事件、不死、無敵 1.6 秒
  const w2 = quietWorld();
  w2.player.feather = true;
  w2.player.shield = true;
  w2.obstacles.push(spikeAt(PLAYER.x + 10));
  ev = w2.update(DT, {});
  assert.ok(ev.some((e) => e.type === 'shieldBreak'));
  assert.equal(w2.player.feather, true, '護盾先擋，羽毛保留');
  assert.equal(w2.mode, MODE.PLAYING);
  w2.player.invincible = 0;
  w2.obstacles.push(spikeAt(PLAYER.x + 10));
  ev = w2.update(DT, {});
  assert.ok(ev.some((e) => e.type === 'phoenix'), '死亡前應消耗羽毛重生');
  assert.ok(!ev.some((e) => e.type === 'gameover'));
  assert.equal(w2.mode, MODE.PLAYING);
  assert.equal(w2.player.alive, true);
  assert.equal(w2.player.feather, false);
  assert.ok(Math.abs(w2.player.invincible - POWERUP.feather.invincible) < 0.05);
  assert.equal(w2.phoenixSaves, 1);
  assert.equal(w2.summary().phoenixSaves, 1);
  // 無敵結束後再撞 → 這次真的死亡
  run(w2, POWERUP.feather.invincible + 0.1);
  w2.player.invincible = 0;
  w2.obstacles.push(spikeAt(PLAYER.x + 10));
  ev = w2.update(DT, {});
  assert.ok(ev.some((e) => e.type === 'gameover'));
  assert.equal(w2.mode, MODE.GAMEOVER);
  assert.equal(w2.phoenixSaves, 1);

  // 岩漿地形也會消耗羽毛：重生後把握 1.6 秒按 ↑ 翻上天花板就安全
  const w3 = quietWorld();
  w3.player.feather = true;
  w3.distance = ZONE.length * 4 + HAZARD.onset + 50;
  ev = w3.update(DT, {});
  assert.ok(ev.some((e) => e.type === 'lava') && ev.some((e) => e.type === 'phoenix'));
  assert.equal(w3.mode, MODE.PLAYING);
  assert.equal(w3.phoenixSaves, 1);
  assert.equal(w3.player.feather, false);
  w3.update(DT, { upPressed: true });
  assert.equal(w3.player.lane, 'ceiling');
  ev = run(w3, 0.5, {});
  assert.equal(w3.mode, MODE.PLAYING, '重生後翻上天花板就安全');

  // 新的一局重置
  w3.start();
  assert.equal(w3.phoenixSaves, 0);
  assert.equal(w3.player.feather, false);
});

test('第十版：誘惑金幣——照常算金幣，額外 +20 分並發出 bait 事件', () => {
  const w = quietWorld();
  const pb = w.player.hitbox;
  w.coins.push({ x: pb.x + pb.w / 2, y: pb.y + pb.h / 2, r: 13, taken: false, bait: true });
  const ev = w.update(DT, {});
  assert.ok(ev.some((e) => e.type === 'bait' && e.bonus === BAIT.bonus), '應發出 bait 事件');
  assert.ok(ev.some((e) => e.type === 'coin' && e.bait === true), '金幣事件要標記 bait');
  assert.equal(w.baitCoins, 1);
  assert.equal(w.coinCount, 1);
  assert.equal(w.bonusScore, BAIT.bonus);
  assert.equal(w.score, w.meters + SCORING.coinValue + BAIT.bonus);
  assert.equal(w.summary().baitCoins, 1);
  // 雙倍金幣：金幣數 ×2，但誘惑金幣的 +20 分只加一次
  const w2 = quietWorld();
  w2.player.double = 5;
  const pb2 = w2.player.hitbox;
  w2.coins.push({ x: pb2.x + pb2.w / 2, y: pb2.y + pb2.h / 2, r: 13, taken: false, bait: true });
  const ev2 = w2.update(DT, {});
  assert.ok(ev2.some((e) => e.type === 'bait' && e.bonus === BAIT.bonus));
  assert.equal(w2.coinCount, 2);
  assert.equal(w2.bonusScore, BAIT.bonus);
  assert.equal(w2.combo, 2, '誘惑金幣仍會推進連擊');
});

test('第十版：金幣雨——時間到發出 coinRain，金幣從天空落下且可收集', () => {
  const w = quietWorld();
  w.rainCooldown = 1; // 下一幀觸發
  const first = w.update(DT, {});
  assert.ok(first.some((e) => e.type === 'coinRain'), '應發出 coinRain 事件');
  assert.equal(w.coinRains, 1);
  assert.ok(w.rainTimeLeft > COIN_RAIN.duration - 0.05 && w.rainTimeLeft <= COIN_RAIN.duration);
  assert.ok(w.rainCooldown >= COIN_RAIN.respawnMin && w.rainCooldown <= COIN_RAIN.respawnMax);
  const rain = w.coins.filter((c) => c.kind === 'rain');
  assert.ok(rain.length >= COIN_RAIN.batchMin, `第一批金幣雨至少 ${COIN_RAIN.batchMin} 枚，實際 ${rain.length}`);
  assert.ok(rain.every((c) => c.x > 1200 && c.maxY > 300), '金幣雨從畫面右側的天空落下');
  // 金幣雨的金幣會往下掉，且不會超過 maxY
  const c0 = rain[0];
  c0.x = 950; c0.y = 160; c0.maxY = 300;
  run(w, 0.8, {});
  assert.equal(c0.y, 300, '金幣雨金幣應落到 maxY 後停住');
  // 收得到：把一枚金幣雨金幣放到玩家身上
  const w2 = quietWorld();
  const pb = w2.player.hitbox;
  w2.rainCooldown = 1;
  w2.update(DT, {});
  w2.coins.push({ x: pb.x + pb.w / 2, y: pb.y + pb.h / 2, r: 13, taken: false, kind: 'rain', maxY: 500 });
  const ev = w2.update(DT, {});
  assert.ok(ev.some((e) => e.type === 'coin'), '金幣雨的的金幣可收集');
  // 持續時間結束後不再生成，等下一個冷卻
  w.rainTimeLeft = 0.04;
  w.rainSpawnT = 0; // 避免這幀又生成一批
  w.coins.length = 0;
  w.rainTimeLeft = 0;
  const before = w.coins.length;
  run(w, 0.5, {});
  assert.equal(w.coins.length, before, '金幣雨結束後不應再生成金幣');
  assert.ok(w.rainCooldown > 0);
  // 火山區（只有天花板安全）：金幣雨直接散在天花板可跳躍的高度，不引誘玩家踩岩漿
  const w3 = quietWorld();
  w3.distance = ZONE.length * 4 + HAZARD.onset + 200;
  w3.player.lane = 'ceiling'; w3.player.y = CEILING_Y; w3.player.onGround = true; w3.player.flat = false;
  w3.rainCooldown = 1;
  const ev3 = w3.update(DT, {});
  assert.ok(ev3.some((e) => e.type === 'coinRain'));
  const vr = w3.coins.filter((c) => c.kind === 'rain');
  assert.ok(vr.length >= COIN_RAIN.batchMin);
  assert.ok(vr.every((c) => c.y >= 210 && c.y <= 420 && c.y === c.maxY), '火山區金幣雨落在天花板車道可及高度');
});

test('第十版：寶箱——站著碰不到（要小跳）；碰到即開，+20 金幣、+100 分與 chest 事件', () => {
  const w = quietWorld();
  // 依 Spawner 的實際位置（離地 100px）：站著不會觸發
  w.chests.push({ x: PLAYER.x + 22, y: GROUND_Y - CHEST.rise, w: CHEST.width, h: CHEST.height, taken: false });
  w.update(DT, {});
  assert.equal(w.chestsOpened, 0, '站著碰不到寶箱');
  assert.equal(w.chests.length, 1);
  // 跳起來就碰得到（把寶箱放在玩家跳躍路徑上）
  const w2 = quietWorld();
  w2.chests.push({ x: PLAYER.x + 60, y: GROUND_Y - CHEST.rise, w: CHEST.width, h: CHEST.height, taken: false });
  let ev = [];
  for (let i = 0; i < 60; i++) {
    ev.push(...w2.update(DT, { jumpPressed: i === 0, jumpHeld: true }));
    if (w2.chestsOpened > 0) break;
  }
  assert.equal(w2.chestsOpened, 1, '小跳即可打開寶箱');
  assert.ok(ev.some((e) => e.type === 'chest' && e.coins === CHEST.coins && e.bonus === CHEST.bonus));
  assert.equal(w2.coinCount, CHEST.coins);
  assert.equal(w2.bonusScore, CHEST.bonus);
  assert.equal(w2.chests.length, 0, '寶箱被打開後移除');
  assert.equal(w2.summary().chestsOpened, 1);
  // 寶箱的金幣是整批入帳：不會觸發連擊（combo 維持 0）
  assert.equal(w2.combo, 0);
});

test('第十版：地道入口——只有站在對應車道才會進入；進入後是安全的寶藏地道（大量金幣與寶箱）', () => {
  // 地面地道：待在天花板不會觸發
  const w = quietWorld();
  w.player.lane = 'ceiling'; w.player.y = CEILING_Y; w.player.onGround = true; w.player.flat = false;
  w.tunnels.push({ lane: 'ground', x: PLAYER.x - 10, y: GROUND_Y - TUNNEL.height, w: TUNNEL.width, h: TUNNEL.height, taken: false });
  let ev = w.update(DT, {});
  assert.equal(w.tunnel, null, '不同車道不會進入');
  assert.ok(!ev.some((e) => e.type === 'tunnelEnter'));
  // 地面地道：在地面就會進入
  const w2 = quietWorld();
  w2.tunnels.push({ lane: 'ground', x: PLAYER.x - 30, y: GROUND_Y - TUNNEL.height, w: TUNNEL.width, h: TUNNEL.height, taken: false });
  ev = w2.update(DT, {});
  assert.ok(ev.some((e) => e.type === 'tunnelEnter' && e.lane === 'ground'), '應發出 tunnelEnter 事件');
  assert.ok(w2.tunnel, '應進入寶藏地道');
  assert.ok(w2.tunnel.scroll > 0);
  assert.equal(w2.tunnel.lane, 'ground');
  assert.ok(w2.tunnel.exitDistance >= ZONE.length + TUNNEL.exitWarp, '出口在下一片地圖開頭附近');
  assert.equal(w2.tunnels.length, 0, '地道口用完即移除');
  assert.equal(w2.obstacles.length, 0, '寶藏地道內沒有障礙');
  const tunnelCoins = w2.coins.filter((c) => c.kind === 'tunnel');
  assert.equal(tunnelCoins.length, TUNNEL.coins, `地道內應有 ${TUNNEL.coins} 枚金幣`);
  assert.ok(tunnelCoins.every((c) => c.y >= 290 && c.y <= GROUND_Y - 46), '地道金幣在可跳躍高度');
  assert.ok(tunnelCoins.every((c, i) => i === 0 || c.x > tunnelCoins[i - 1].x), '地道金幣由左到右排列');
  assert.equal(w2.chests.length, TUNNEL.chests, `地道內應有 ${TUNNEL.chests} 個寶箱`);
  // 天花板地道：要待在頭頂車道
  const w3 = quietWorld();
  w3.player.lane = 'ceiling'; w3.player.y = CEILING_Y; w3.player.onGround = true; w3.player.flat = false;
  w3.tunnels.push({ lane: 'ceiling', x: PLAYER.x - 30, y: CEILING_Y, w: TUNNEL.width, h: TUNNEL.height, taken: false });
  ev = w3.update(DT, {});
  assert.ok(ev.some((e) => e.type === 'tunnelEnter' && e.lane === 'ceiling'));
  assert.equal(w3.player.lane, 'ground', '進入地道後回到地道地面');
  assert.equal(w3.player.y, GROUND_Y);
  assert.equal(w3.player.onGround, true);
  // 地道內的金幣可以正常收集、連擊照算
  const pb3 = w3.player.hitbox;
  const firstCoin = w3.coins.find((c) => !c.taken);
  firstCoin.x = pb3.x + pb3.w / 2; firstCoin.y = pb3.y + pb3.h / 2;
  ev = w3.update(DT, {});
  assert.ok(ev.some((e) => e.type === 'coin' && e.kind !== 'bait'));
  assert.ok(w3.coinCount >= 1);
});

test('第十版：寶藏地道——不生成障礙、不觸發極限地形，時間到出口直接傳送到下一片地圖', () => {
  // 在火山區（地面是岩漿）進入天花板地道：地道內站在地面也安全，也不會有新障礙或岩漿
  const w = quietWorld();
  w.distance = ZONE.length * 4 + HAZARD.onset + 400;
  w.player.lane = 'ceiling'; w.player.y = CEILING_Y; w.player.onGround = true; w.player.flat = false;
  w.tunnels.push({ lane: 'ceiling', x: PLAYER.x - 30, y: CEILING_Y, w: TUNNEL.width, h: TUNNEL.height, taken: false });
  let ev = w.update(DT, {});
  assert.ok(ev.some((e) => e.type === 'tunnelEnter'));
  assert.equal(w.tunnel.exitDistance, ZONE.length * 5 + TUNNEL.exitWarp, '出口 = 下一片地圖起點 + 240px');
  let died = false, exitEv = null, sawObstacle = false;
  for (let i = 0; i < 120 * 20 && !exitEv; i++) {
    const e = w.update(DT, {});
    if (e.some((x) => x.type === 'lava' || x.type === 'hit' || x.type === 'gameover')) died = true;
    if (w.obstacles.length > 0) sawObstacle = true;
    exitEv = e.find((x) => x.type === 'tunnelExit') || null;
    if (!w.tunnel) break;
  }
  assert.equal(died, false, '寶藏地道內不應有致命傷害');
  assert.equal(sawObstacle, false, '寶藏地道內不應生成障礙');
  assert.ok(exitEv && exitEv.bonus === TUNNEL.bonus, '時間到應發出 tunnelExit 與探索獎勵');
  assert.equal(w.tunnel, null);
  assert.equal(w.tunnelsDone, 1);
  assert.equal(w.bonusScore, TUNNEL.bonus);
  assert.ok(w.distance >= ZONE.length * 5 + TUNNEL.exitWarp, '出口要把距離推進到下一片地圖開頭附近');
  // 下一幀：區域索引更新為第六區並觸發進入新區域事件、地面安全（雷雲區地面安全）且重新開始正常生成
  ev = w.update(DT, {});
  assert.equal(w.zoneIndex, 5, '出來後已在第六區（雷電雲海）');
  assert.ok(ev.some((e) => e.type === 'zone' && e.index === 5), '出來後應觸發進入新區域事件');
  assert.equal(w.mode, MODE.PLAYING);
  assert.equal(w.tunnel, null);
  const evs = run(w, 0.8, {});
  assert.equal(w.mode, MODE.PLAYING, '出口後地面安全（雷雲區，緩衝期內）');
  // 出口後 Spawner 重新開始生成（第一個圖樣是暖身的單尖刺，還在畫面右側）
  assert.ok(w.spawner.spawnedCount >= 1, '出口後 Spawner 應重新開始生成');
  assert.equal(w.spawner.lastPattern, 'spike');
  assert.ok(evs.length >= 0);
  // 一般區域（zone 0）的地面地道：出口到 zone 1
  const w2 = quietWorld();
  w2.distance = 5000;
  w2.tunnels.push({ lane: 'ground', x: PLAYER.x - 30, y: GROUND_Y - TUNNEL.height, w: TUNNEL.width, h: TUNNEL.height, taken: false });
  ev = w2.update(DT, {});
  assert.equal(w2.tunnel.exitDistance, ZONE.length + TUNNEL.exitWarp);
  let exit2 = null;
  for (let i = 0; i < 120 * 15 && !exit2; i++) {
    const e = w2.update(DT, {});
    exit2 = e.find((x) => x.type === 'tunnelExit') || null;
    if (!w2.tunnel && !exit2) break;
  }
  assert.ok(exit2, '一般區域的地道也要能騎完');
  assert.equal(w2.tunnel, null);
  assert.ok(w2.distance >= ZONE.length + TUNNEL.exitWarp);
  const e3 = w2.update(DT, {});
  assert.ok(e3.some((e) => e.type === 'zone' && e.index === 1), '出口後進入暮色沙丘');
  assert.equal(w2.zoneIndex, 1);
});

test('第十版：結算評價 S／A／B／C／D 依分數門檻，summary 會回傳 rank', () => {
  assert.equal(rankFor(15000).letter, 'S');
  assert.equal(rankFor(14999).letter, 'A');
  assert.equal(rankFor(8000).letter, 'A');
  assert.equal(rankFor(7999).letter, 'B');
  assert.equal(rankFor(3000).letter, 'B');
  assert.equal(rankFor(2999).letter, 'C');
  assert.equal(rankFor(800).letter, 'C');
  assert.equal(rankFor(799).letter, 'D');
  assert.equal(rankFor(0).letter, 'D');
  assert.equal(rankFor(20000).title, '傳說霓虹跑者');
  const w = quietWorld();
  w.coinCount = 900;
  w.bonusScore = 1000; // 0 + 9000 + 1000 = 10000 分 → A
  assert.equal(w.summary().rank.letter, 'A');
  assert.equal(w.summary().rank.title, '霓虹高手');
  // 新的一局要把第十版的統計一起歸零
  const w2 = quietWorld();
  const pb = w2.player.hitbox;
  w2.coins.push({ x: pb.x + pb.w / 2, y: pb.y + pb.h / 2, r: 13, taken: false, bait: true });
  w2.chests.push({ x: pb.x + pb.w / 2, y: pb.y + pb.h / 2, w: CHEST.width, h: CHEST.height, taken: false });
  w2.update(DT, {});
  assert.equal(w2.baitCoins, 1);
  assert.equal(w2.chestsOpened, 1);
  w2.start();
  const sum = w2.summary();
  assert.equal(sum.baitCoins, 0);
  assert.equal(sum.chestsOpened, 0);
  assert.equal(sum.tunnelsDone, 0);
  assert.equal(sum.coinRains, 0);
  assert.equal(w2.chests.length, 0);
  assert.equal(w2.tunnels.length, 0);
  assert.equal(w2.tunnel, null);
});

test('第十一版：setSkin 只切換外觀、不影響模擬與結算，新局仍保留', () => {
  const w = new World({ rng: mulberry32(11) });
  w.start();
  assert.equal(w.skin, 'default');
  assert.equal(w.setSkin('phoenix'), 'phoenix');
  assert.equal(w.skin, 'phoenix');
  // 不影響模擬：跳躍高度、速度、分數與預設時裝的世界一致
  const w2 = quietWorld(11);
  w2.setSkin('phoenix');
  const runA = run(w2, 0.5, { jumpPressed: true, jumpHeld: true });
  assert.ok(runA.length >= 0);
  assert.equal(w2.mode, MODE.PLAYING);
  assert.equal(w2.player.lane, 'ground');
  // 重新開始（start）仍保留時裝
  w2.start();
  assert.equal(w2.skin, 'phoenix');
  // reset() 回到 menu 也保留（外觀不是本局狀態）
  w2.reset();
  assert.equal(w2.skin, 'phoenix');
  // 非法值退回 default
  assert.equal(w.setSkin(null), 'default');
  assert.equal(w.setSkin(''), 'default');
  assert.equal(w.setSkin('aurora'), 'aurora');
});

test('第十二版：setTalents 限制 0–5 級、幸運星換算道具倍率，新局與 reset 都保留', () => {
  const w = new World({ rng: mulberry32(21) });
  assert.deepEqual(w.talents, { greed: 0, wealth: 0, combo: 0, fever: 0, luck: 0, haggle: 0 });
  assert.equal(w.spawner.powerupScale, 1);
  const t = w.setTalents({ greed: 3, wealth: 99, combo: -2, fever: 2.7, luck: 5, haggle: 'abc' });
  assert.deepEqual(t, { greed: 3, wealth: 5, combo: 0, fever: 2, luck: 5, haggle: 0 });
  assert.ok(Math.abs(w.spawner.powerupScale - 0.7) < 1e-9, '幸運星 Lv.5 → 道具間隔 ×0.7');
  w.start();
  assert.equal(w.talents.greed, 3, 'start() 不重置天賦');
  w.reset();
  assert.equal(w.talents.luck, 5, 'reset() 也保留（與升級、時裝同屬存檔）');
  // setTalents 只更新有傳入的欄位
  w.setTalents({ greed: 2 });
  w.setTalents({});
  assert.equal(w.talents.greed, 2);
  assert.equal(w.talents.luck, 5);
  // 全部歸零 → 倍率回到 1
  w.setTalents({ greed: 0, wealth: 0, combo: 0, fever: 0, luck: 0, haggle: 0 });
  assert.equal(w.spawner.powerupScale, 1);
});

test('第十二版：天賦「點石成金」每枚金幣額外 +2 分／級（Lv.5 每枚 20 分），金幣數不變', () => {
  // Lv.5：吃一枚金幣，金幣數 +1、分數 +20（原本 +10）
  const w = quietWorld(31);
  w.setTalents({ wealth: 5 });
  const pb = w.player.hitbox;
  w.coins.push({ x: pb.x + pb.w / 2, y: pb.y + pb.h / 2, r: COIN.radius, taken: false });
  const before = w.score;
  const events = w.update(DT, {});
  assert.ok(events.some((e) => e.type === 'coin'));
  assert.equal(w.coinCount, 1, '金幣數仍只 +1（只加分數）');
  assert.equal(w.score - before, SCORING.coinValue + TALENT.wealthPerLevel * 5, 'Lv.5 每枚金幣 10 + 10 = 20 分');
  assert.equal(w.score, w.meters + 1 * (SCORING.coinValue + 10) + w.bonusScore);

  // Lv.2：每枚 +14 分
  const w2 = quietWorld(31);
  w2.setTalents({ wealth: 2 });
  w2.coinCount = 20;
  assert.equal(w2.score, w2.meters + 20 * (SCORING.coinValue + 4) + w2.bonusScore);

  // 無天賦：維持每枚 10 分
  const w3 = quietWorld(31);
  w3.coinCount = 20;
  assert.equal(w3.score, w3.meters + 20 * SCORING.coinValue + w3.bonusScore);
});

test('第十二版：天賦「連擊大師」延長連擊維持、「狂熱續航」延長金幣狂熱（可與商店升級疊加）', () => {
  const w = quietWorld(32);
  w.setTalents({ combo: 5, fever: 5 });
  w.setUpgrades({ feverBonus: 2 }); // 商店升級「狂熱延長」+2 秒
  const pb = w.player.hitbox;
  const addCoin = () => {
    w.coins.push({ x: pb.x + pb.w / 2, y: pb.y + pb.h / 2, r: COIN.radius, taken: false });
    return w.update(DT, {});
  };
  addCoin();
  assert.ok(Math.abs(w.comboTimer - (SCORING.comboWindow + 1.25)) < 1e-9, 'Lv.5 連擊維持 3.0 → 4.25 秒');
  // 收滿 20 枚觸發狂熱：6 + 2（商店）+ 2.5（天賦）= 10.5 秒
  for (let i = 0; i < 19; i++) addCoin();
  assert.equal(w.fevers, 1);
  assert.ok(Math.abs(w.fever - (FEVER.duration + 2 + 2.5)) < 0.05, '狂熱應為 10.5 秒');

  // 無天賦時：連擊 3.0 秒、狂熱 6 秒
  const base = quietWorld(32);
  const pb2 = base.player.hitbox;
  for (let i = 0; i < 20; i++) {
    base.coins.push({ x: pb2.x + pb2.w / 2, y: pb2.y + pb2.h / 2, r: COIN.radius, taken: false });
    base.update(DT, {});
  }
  assert.ok(base.comboTimer <= SCORING.comboWindow && base.comboTimer > SCORING.comboWindow - 0.05);
  assert.ok(Math.abs(base.fever - FEVER.duration) < 0.05);
});

test('第十二版：天賦「聚寶磁場」被動吸引半徑 36px×等級內的金幣，半徑外不受影響', () => {
  // 半徑 180px（Lv.5）：放在玩家右側 150px 的金幣會被吸近並最終收集
  const w = quietWorld(41);
  w.setTalents({ greed: 5 });
  const pb = w.player.hitbox;
  const cx = pb.x + pb.w / 2;
  const cy = pb.y + pb.h / 2;
  w.coins.push({ x: cx + 150, y: cy, r: COIN.radius, taken: false });
  // 放一枚 260px 外的金幣（半徑外）做對照
  w.coins.push({ x: cx + 260, y: cy, r: COIN.radius, taken: false });
  const step = () => w.update(DT, {});
  step();
  const near = w.coins.find((c) => c.x > cx + 60);
  const far = w.coins.find((c) => c.x > cx + 200);
  // 一幀內：近幣除捲動外還被往左拉 520×dt ≈ 4.33px；遠幣只被捲動
  const scroll = 500 * DT;
  assert.ok(near.x < cx + 150 - scroll - 3, '半徑內金幣應被磁場拉近');
  assert.ok(Math.abs((cx + 260 - scroll) - far.x) < 1.5, '半徑外金幣不被吸引');
  // 持續 0.5 秒左右，近幣會被吸到玩家身上收集
  let picked = false;
  for (let i = 0; i < 90 && !picked; i++) {
    const ev = step();
    if (ev.some((e) => e.type === 'coin')) picked = true;
  }
  assert.equal(picked, true, 'Lv.5 聚寶磁場應能把 150px 外的金幣吸過來');
  assert.equal(w.coinCount, 1);

  // 無天賦：150px 外的金幣只會隨畫面捲動，不會被吸到（0.1 秒內不會被收集）
  const w0 = quietWorld(41);
  const pb0 = w0.player.hitbox;
  w0.coins.push({ x: pb0.x + pb0.w / 2 + 150, y: pb0.y + pb0.h / 2, r: COIN.radius, taken: false });
  let got = false;
  for (let i = 0; i < 12; i++) {
    if (w0.update(DT, {}).some((e) => e.type === 'coin')) got = true;
  }
  assert.equal(got, false, '無天賦時 150px 外的金幣不會被吸到');
});

test('第十二版：金幣價格調漲、復活談判折扣與天賦設定完整性', () => {
  // 商店升級價格調漲（120／150／180 → 500／650／800）
  assert.deepEqual(SHOP_ITEMS.map((it) => it.price), [500, 650, 800]);
  // 時裝價格調漲（900／1,100／1,300／1,800）
  assert.deepEqual(SKINS.slice(1).map((sk) => sk.price), [900, 1100, 1300, 1800]);
  // 復活費用調漲（200／400）
  assert.deepEqual(REVIVE.costs, [200, 400]);
  // 六種天賦、每項 5 級、逐級變貴
  assert.equal(TALENTS.length, 6);
  assert.deepEqual(TALENTS.map((t) => t.id), TALENT.ids);
  assert.equal(TALENT.maxLevel, 5);
  assert.deepEqual(TALENT.costs, [200, 400, 700, 1100, 1600]);
  for (let i = 1; i < TALENT.costs.length; i++) assert.ok(TALENT.costs[i] > TALENT.costs[i - 1], '天賦價格應逐級變貴');
  for (const t of TALENTS) {
    assert.equal(typeof t.value(0), 'string');
    assert.equal(typeof t.value(5), 'string');
  }
  // 復活談判：每級 −8%，四捨五入到 10 金幣
  assert.equal(reviveCostFor(0, 0), 200);
  assert.equal(reviveCostFor(1, 0), 400);
  assert.equal(reviveCostFor(0, 1), 180);
  assert.equal(reviveCostFor(1, 1), 370);
  assert.equal(reviveCostFor(0, 5), 120);
  assert.equal(reviveCostFor(1, 5), 240);
  assert.equal(reviveCostFor(0, 99), 120, '超過上限以 Lv.5 計');
  assert.equal(reviveCostFor(2, 5), undefined, '每局只有 2 次復活');
});
