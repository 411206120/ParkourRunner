import test from 'node:test';
import assert from 'node:assert/strict';
import { BAIT, CEILING_Y, CHEST, COIN, COIN_RAIN, FREE_COINS, GROUND_Y, OBSTACLE, PLAYER, POWERUP, SPAWN, SPEED, TUNNEL } from '../src/config.js';
import { mulberry32 } from '../src/core/math.js';
import {
  PATTERNS,
  PATTERN_IDS,
  POWERUP_IDS,
  POWERUP_TYPES,
  Spawner,
  allowedPatterns,
  buildBaitCoin,
  buildFreeCoins,
  allowedPowerups,
  pickPattern,
  pickPowerup,
} from '../src/game/spawner.js';

test('PATTERNS 結構完整：40 種圖樣都有合法障礙物、金幣與所屬區域', () => {
  assert.deepEqual([...PATTERN_IDS].sort(), [
    'bog', 'ceilingPit', 'ceilingSpike', 'ceilingWall', 'doubleCeilingSpike', 'doubleSpike', 'drone',
    'gantry', 'gate', 'geyser', 'geyserRun', 'icefall', 'icicle', 'iciclePair', 'laserGate',
    'lavaArch', 'lavaFissure', 'lavaHook', 'lavaSpikeRun', 'lavaSpire', 'lavaTwin', 'log', 'logJam',
    'logVines', 'pit', 'sandstorm', 'spike', 'splitSpike', 'squeeze', 'stormGeyser', 'stormLaser',
    'stormLogs', 'stormPit', 'stormTower', 'stormVines', 'swingHook', 'trapPit',
    'tripleSpike', 'vines', 'wall',
  ]);
  for (const id of PATTERN_IDS) {
    const p = PATTERNS[id];
    assert.equal(typeof p.label, 'string');
    assert.ok(Array.isArray(p.zones) && p.zones.length >= 1, `${id} 要指定會出現的背景區域`);
    assert.ok(p.zones.every((z) => Number.isInteger(z) && z >= 0 && z <= 5));
    const built = p.build(1000);
    assert.ok(built.obstacles.length >= 1, `${id} 應有障礙物`);
    assert.ok(built.coins.length >= 1, `${id} 應有金幣`);
    for (const o of built.obstacles) {
      assert.ok(o.w > 0 && o.h > 0);
      assert.ok(o.x >= 1000);
      assert.ok(o.y >= 0);
      if (o.type === 'pit' || o.type === 'bog') {
        assert.equal(o.y, GROUND_Y, `${o.type} 從地面開始（往下延伸的坑洞）`);
      } else {
        assert.ok(o.y + o.h <= GROUND_Y, `${id} 障礙物不可低於地面`);
      }
    }
    for (const c of built.coins) {
      assert.ok(c.y < GROUND_Y && c.y > 0, '金幣需在畫面內且高於地面');
      assert.equal(c.r, COIN.radius);
    }
  }
});

test('分區專屬：每個背景有自己的障礙圖樣，尖刺六區通用', () => {
  // 基本尖刺（單／雙／三連）六區通用
  for (const z of [0, 1, 2, 3, 4, 5]) {
    assert.ok(allowedPatterns(1, z).includes('spike'));
    assert.ok(allowedPatterns(1, z).includes('doubleSpike'));
    assert.ok(allowedPatterns(1, z).includes('tripleSpike'));
  }
  // 各區專屬（含第五版的四種地圖環境陷阱、第九版火山與雷雲各 6 種圖樣）
  const exclusive = {
    0: ['drone', 'wall', 'ceilingSpike', 'doubleCeilingSpike', 'swingHook', 'gate', 'gantry'],
    1: ['pit', 'geyser', 'geyserRun', 'ceilingWall', 'trapPit', 'splitSpike', 'sandstorm'],
    2: ['vines', 'log', 'logJam', 'logVines', 'ceilingPit', 'bog'],
    3: ['laserGate', 'icicle', 'iciclePair', 'squeeze', 'icefall'],
    4: ['lavaArch', 'lavaTwin', 'lavaFissure', 'lavaHook', 'lavaSpire', 'lavaSpikeRun'],
    5: ['stormLaser', 'stormPit', 'stormGeyser', 'stormTower', 'stormLogs', 'stormVines'],
  };
  for (const [zoneStr, ids] of Object.entries(exclusive)) {
    const zone = Number(zoneStr);
    for (const id of ids) {
      for (const other of [0, 1, 2, 3, 4, 5]) {
        if (other === zone) assert.ok(allowedPatterns(1, other).includes(id), `${id} 應出現在第 ${zone} 區`);
        else assert.ok(!allowedPatterns(1, other).includes(id), `${id} 不應出現在第 ${other} 區`);
      }
    }
  }
  // 第 1 區（d = 0）只有單尖刺與雙尖刺
  assert.deepEqual(allowedPatterns(0, 0), ['spike', 'doubleSpike']);
  assert.deepEqual([...allowedPatterns(1, 0)].sort(), ['ceilingSpike', 'doubleCeilingSpike', 'doubleSpike', 'drone', 'gantry', 'gate', 'spike', 'swingHook', 'tripleSpike', 'wall']);
  assert.deepEqual([...allowedPatterns(1, 1)].sort(), ['ceilingWall', 'doubleSpike', 'geyser', 'geyserRun', 'pit', 'sandstorm', 'spike', 'splitSpike', 'trapPit', 'tripleSpike']);
  assert.deepEqual([...allowedPatterns(1, 2)].sort(), ['bog', 'ceilingPit', 'doubleSpike', 'log', 'logJam', 'logVines', 'spike', 'tripleSpike', 'vines']);
  assert.deepEqual([...allowedPatterns(1, 3)].sort(), ['doubleSpike', 'icefall', 'icicle', 'iciclePair', 'laserGate', 'spike', 'squeeze', 'tripleSpike']);
  assert.deepEqual([...allowedPatterns(1, 4)].sort(), ['doubleSpike', 'lavaArch', 'lavaFissure', 'lavaHook', 'lavaSpikeRun', 'lavaSpire', 'lavaTwin', 'spike', 'tripleSpike']);
  assert.deepEqual([...allowedPatterns(1, 5)].sort(), ['doubleSpike', 'spike', 'stormGeyser', 'stormLaser', 'stormLogs', 'stormPit', 'stormTower', 'stormVines', 'tripleSpike']);
  // 第 5、6 區剛進場（d = 0）時只有通用尖刺
  assert.deepEqual(allowedPatterns(0, 4), ['spike', 'doubleSpike']);
  assert.deepEqual(allowedPatterns(0, 5), ['spike', 'doubleSpike']);
});

test('圖樣解鎖門檻：各區新圖樣依難度逐步解鎖', () => {
  // 月夜港灣
  assert.ok(!allowedPatterns(0.03, 0).includes('ceilingSpike'));
  assert.ok(allowedPatterns(0.04, 0).includes('ceilingSpike'));
  assert.ok(!allowedPatterns(0.05, 0).includes('drone'));
  assert.ok(allowedPatterns(0.06, 0).includes('drone'));
  assert.ok(!allowedPatterns(0.11, 0).includes('wall'));
  assert.ok(allowedPatterns(0.12, 0).includes('wall'));
  assert.ok(!allowedPatterns(0.14, 0).includes('doubleCeilingSpike'));
  assert.ok(allowedPatterns(0.15, 0).includes('doubleCeilingSpike'));
  assert.ok(!allowedPatterns(0.19, 0).includes('tripleSpike'));
  assert.ok(allowedPatterns(0.2, 0).includes('tripleSpike'));
  assert.ok(!allowedPatterns(0.23, 0).includes('swingHook'));
  assert.ok(allowedPatterns(0.24, 0).includes('swingHook'));
  assert.ok(!allowedPatterns(0.49, 0).includes('gate'));
  assert.ok(allowedPatterns(0.5, 0).includes('gate'));
  assert.ok(!allowedPatterns(0.17, 0).includes('gantry'));
  assert.ok(allowedPatterns(0.18, 0).includes('gantry'));
  // 暮色沙丘
  assert.ok(!allowedPatterns(0.07, 1).includes('sandstorm'));
  assert.ok(allowedPatterns(0.08, 1).includes('sandstorm'));
  assert.ok(allowedPatterns(0.05, 1).includes('pit'));
  assert.ok(!allowedPatterns(0.09, 1).includes('geyser'));
  assert.ok(allowedPatterns(0.1, 1).includes('geyser'));
  assert.ok(!allowedPatterns(0.21, 1).includes('ceilingWall'));
  assert.ok(allowedPatterns(0.22, 1).includes('ceilingWall'));
  assert.ok(!allowedPatterns(0.29, 1).includes('trapPit'));
  assert.ok(allowedPatterns(0.3, 1).includes('trapPit'));
  assert.ok(allowedPatterns(0.3, 1).includes('splitSpike'));
  assert.ok(!allowedPatterns(0.41, 1).includes('geyserRun'));
  assert.ok(allowedPatterns(0.42, 1).includes('geyserRun'));
  // 霧之森林
  assert.ok(allowedPatterns(0.05, 2).includes('vines'));
  assert.ok(!allowedPatterns(0.07, 2).includes('log'));
  assert.ok(allowedPatterns(0.08, 2).includes('log'));
  assert.ok(!allowedPatterns(0.34, 2).includes('ceilingPit'));
  assert.ok(allowedPatterns(0.35, 2).includes('ceilingPit'));
  assert.ok(!allowedPatterns(0.41, 2).includes('logJam'));
  assert.ok(allowedPatterns(0.42, 2).includes('logJam'));
  assert.ok(!allowedPatterns(0.49, 2).includes('logVines'));
  assert.ok(allowedPatterns(0.5, 2).includes('logVines'));
  assert.ok(!allowedPatterns(0.09, 2).includes('bog'));
  assert.ok(allowedPatterns(0.1, 2).includes('bog'));
  // 極光雪原
  assert.ok(!allowedPatterns(0.07, 3).includes('icefall'));
  assert.ok(allowedPatterns(0.08, 3).includes('icefall'));
  assert.ok(allowedPatterns(0.1, 3).includes('laserGate'));
  assert.ok(!allowedPatterns(0.19, 3).includes('icicle'));
  assert.ok(allowedPatterns(0.2, 3).includes('icicle'));
  assert.ok(!allowedPatterns(0.39, 3).includes('squeeze'));
  assert.ok(allowedPatterns(0.4, 3).includes('squeeze'));
  assert.ok(!allowedPatterns(0.41, 3).includes('iciclePair'));
  assert.ok(allowedPatterns(0.42, 3).includes('iciclePair'));
  // 熔岩火山（第 5 區，zone 4）
  assert.ok(!allowedPatterns(0.05, 4).includes('lavaArch'));
  assert.ok(allowedPatterns(0.06, 4).includes('lavaArch'));
  assert.ok(!allowedPatterns(0.13, 4).includes('lavaTwin'));
  assert.ok(allowedPatterns(0.14, 4).includes('lavaTwin'));
  assert.ok(!allowedPatterns(0.19, 4).includes('lavaFissure'));
  assert.ok(allowedPatterns(0.2, 4).includes('lavaFissure'));
  assert.ok(!allowedPatterns(0.23, 4).includes('lavaHook'));
  assert.ok(allowedPatterns(0.24, 4).includes('lavaHook'));
  assert.ok(!allowedPatterns(0.39, 4).includes('lavaSpire'));
  assert.ok(allowedPatterns(0.4, 4).includes('lavaSpire'));
  assert.ok(!allowedPatterns(0.41, 4).includes('lavaSpikeRun'));
  assert.ok(allowedPatterns(0.42, 4).includes('lavaSpikeRun'));
  // 雷電雲海（第 6 區，zone 5）
  assert.ok(!allowedPatterns(0.05, 5).includes('stormPit'));
  assert.ok(allowedPatterns(0.06, 5).includes('stormPit'));
  assert.ok(!allowedPatterns(0.07, 5).includes('stormVines'));
  assert.ok(allowedPatterns(0.08, 5).includes('stormVines'));
  assert.ok(!allowedPatterns(0.09, 5).includes('stormLaser'));
  assert.ok(allowedPatterns(0.1, 5).includes('stormLaser'));
  assert.ok(!allowedPatterns(0.11, 5).includes('stormGeyser'));
  assert.ok(allowedPatterns(0.12, 5).includes('stormGeyser'));
  assert.ok(!allowedPatterns(0.11, 5).includes('stormTower'));
  assert.ok(allowedPatterns(0.12, 5).includes('stormTower'));
  assert.ok(!allowedPatterns(0.41, 5).includes('stormLogs'));
  assert.ok(allowedPatterns(0.42, 5).includes('stormLogs'));
});

test('pickPattern 取樣分佈合理：只抽目前區域的圖樣、高難度圖樣會出現', () => {
  const rng = mulberry32(99);
  const N = 4000;
  const sample = (d, z) => {
    const counts = {};
    for (let i = 0; i < N; i++) {
      const id = pickPattern(rng, d, z);
      assert.ok(allowedPatterns(d, z).includes(id), `zone=${z} d=${d} 抽到不該出現的 ${id}`);
      counts[id] = (counts[id] ?? 0) + 1;
    }
    return counts;
  };
  const harborLow = sample(0.1, 0);
  assert.ok(harborLow.spike > harborLow.ceilingSpike, '低難度以單尖刺為主');
  assert.ok(harborLow.spike > harborLow.drone && harborLow.drone > 0);
  assert.equal(harborLow.wall ?? 0, 0);
  assert.equal(harborLow.swingHook ?? 0, 0);

  const harborHigh = sample(1, 0);
  for (const id of ['wall', 'swingHook', 'gate', 'gantry', 'doubleCeilingSpike', 'tripleSpike', 'drone', 'ceilingSpike', 'spike', 'doubleSpike']) {
    assert.ok((harborHigh[id] ?? 0) > 200, `月夜港灣高難度應抽得到 ${id}（實際 ${harborHigh[id]}）`);
  }
  assert.equal(harborHigh.pit ?? 0, 0, '月夜港灣不應出現沙丘的流沙坑');
  assert.equal(harborHigh.sandstorm ?? 0, 0, '月夜港灣不應出現沙塵暴');

  const dunes = sample(0.5, 1);
  for (const id of ['pit', 'geyser', 'geyserRun', 'ceilingWall', 'trapPit', 'splitSpike', 'sandstorm']) {
    assert.ok((dunes[id] ?? 0) > 150, `暮色沙丘應抽得到 ${id}（實際 ${dunes[id]}）`);
  }
  assert.equal(dunes.swingHook ?? 0, 0);
  assert.equal(dunes.vines ?? 0, 0);
  assert.equal(dunes.icefall ?? 0, 0);

  const forest = sample(1, 2);
  for (const id of ['vines', 'log', 'logJam', 'logVines', 'ceilingPit', 'bog']) {
    assert.ok((forest[id] ?? 0) > 250, `霧之森林應抽得到 ${id}（實際 ${forest[id]}）`);
  }
  assert.equal(forest.icicle ?? 0, 0);
  assert.equal(forest.wall ?? 0, 0);
  assert.equal(forest.gantry ?? 0, 0);

  const snow = sample(1, 3);
  for (const id of ['laserGate', 'icicle', 'iciclePair', 'squeeze', 'icefall']) {
    assert.ok((snow[id] ?? 0) > 250, `極光雪原應抽得到 ${id}（實際 ${snow[id]}）`);
  }
  assert.equal(snow.geyser ?? 0, 0);
  assert.equal(snow.log ?? 0, 0);

  const volcano = sample(1, 4);
  for (const id of ['lavaArch', 'lavaTwin', 'lavaFissure', 'lavaHook', 'lavaSpire', 'lavaSpikeRun', 'spike', 'doubleSpike', 'tripleSpike']) {
    assert.ok((volcano[id] ?? 0) > 150, `熔岩火山應抽得到 ${id}（實際 ${volcano[id]}）`);
  }
  assert.equal(volcano.stormLaser ?? 0, 0);
  assert.equal(volcano.icefall ?? 0, 0);

  const thunder = sample(1, 5);
  for (const id of ['stormLaser', 'stormPit', 'stormGeyser', 'stormTower', 'stormLogs', 'stormVines']) {
    assert.ok((thunder[id] ?? 0) > 150, `雷電雲海應抽得到 ${id}（實際 ${thunder[id]}）`);
  }
  assert.equal(thunder.lavaArch ?? 0, 0);
  assert.equal(thunder.swingHook ?? 0, 0);
});

test('pickPattern 同種子可重現', () => {
  const seq = (seed) => {
    const rng = mulberry32(seed);
    return Array.from({ length: 60 }, (_, i) => pickPattern(rng, 0.6, i % 6));
  };
  assert.deepEqual(seq(7), seq(7));
  assert.notDeepEqual(seq(7), seq(8));
});

test('第一個圖樣固定是單一尖刺', () => {
  const spawner = new Spawner(mulberry32(1));
  const spawned = [];
  let steps = 0;
  while (spawned.length === 0 && steps < 1000) {
    const out = spawner.update(1 / 120, SPEED.base, 0.9, {});
    spawned.push(...out.obstacles);
    steps++;
  }
  assert.equal(spawned.length, 1);
  assert.equal(spawned[0].type, 'spike');
  assert.equal(spawner.lastPattern, 'spike');
  assert.equal(spawned[0].x, SPAWN.x);
});

test('生成間隔（以時間計）落在設計範圍內，大型陷阱會額外補上反應距離', () => {
  // 1) gapDuration 的原始抽樣範圍
  for (const difficulty of [0, 0.5, 1]) {
    const spawner = new Spawner(mulberry32(321 + difficulty * 10));
    const minT = SPAWN.gapTimeMin.early + (SPAWN.gapTimeMin.late - SPAWN.gapTimeMin.early) * difficulty;
    const maxT = minT + SPAWN.gapTimeMax.early + (SPAWN.gapTimeMax.late - SPAWN.gapTimeMax.early) * difficulty;
    let lo = 99, hi = 0;
    for (let i = 0; i < 400; i++) {
      const t = spawner.gapDuration(difficulty);
      lo = Math.min(lo, t);
      hi = Math.max(hi, t);
    }
    assert.ok(lo >= minT - 0.01 && hi <= maxT + 0.01, `difficulty=${difficulty} gapDuration 應在 [${minT.toFixed(2)}, ${maxT.toFixed(2)}]，實際 ${lo.toFixed(3)}–${hi.toFixed(3)}`);
  }
  // 2) 實際生成：間隔至少是 minT；超寬圖樣（沙塵暴 380px、輸送帶 360px、冰瀑 340px、泥沼 260px、雙滾木 224px）
  //    會加 (寬度 − 160)px，所以最多多出 220px ÷ 速度 ≈ 0.44 秒
  for (const difficulty of [0, 0.5, 1]) {
    const rng = mulberry32(123 + difficulty * 10);
    const spawner = new Spawner(rng);
    const speed = SPEED.base + (SPEED.max - SPEED.base) * difficulty;
    const dt = 1 / 120;
    let travel = 0;
    let lastSpawnTravel = null;
    const times = [];
    for (let i = 0; i < 120 * 90; i++) {
      const before = spawner.spawnedCount;
      spawner.update(dt, speed, difficulty, { zone: i % 6 });
      travel += speed * dt;
      if (spawner.spawnedCount > before) {
        if (lastSpawnTravel !== null) times.push((travel - lastSpawnTravel) / speed);
        lastSpawnTravel = travel;
      }
    }
    assert.ok(times.length > 20, '90 秒內應生成足夠圖樣');
    const minT = SPAWN.gapTimeMin.early + (SPAWN.gapTimeMin.late - SPAWN.gapTimeMin.early) * difficulty;
    const maxT = minT + SPAWN.gapTimeMax.early + (SPAWN.gapTimeMax.late - SPAWN.gapTimeMax.early) * difficulty;
    const maxExtra = 220 / speed + 0.03;
    for (const t of times) {
      assert.ok(t >= minT - 0.03 && t <= maxT + maxExtra, `difficulty=${difficulty} 間隔 ${t.toFixed(3)}s 應在 [${(minT - 0.02).toFixed(2)}, ${(maxT + maxExtra).toFixed(2)}]`);
    }
  }
  assert.ok(SPAWN.gapTimeMin.late * SPEED.max > 500, '後期最短間隔換算距離仍足夠');
  assert.ok(SPAWN.gapTimeMin.late < SPAWN.gapTimeMin.early, '後期間隔較短');
  assert.ok(SPAWN.gapTimeMin.late * SPEED.max > 220, '最短 px 間隔大於最寬圖樣');
});

test('環境陷阱圖樣：輸送帶、沙塵暴、泥沼、冰瀑的幾何與金幣配置', () => {
  // 玩家身體範圍：天花板倒立 124–192、地面站立 532–600、地面壓扁 574–600
  const ceilBottom = CEILING_Y + 4 + (PLAYER.height - 4); // 192
  const flatTop = GROUND_Y - (PLAYER.flatHeight - 4); // 574
  const single = (PLAYER.jumpVelocity * PLAYER.jumpVelocity) / (2 * PLAYER.gravity);
  const double = single + (PLAYER.doubleJumpVelocity * PLAYER.doubleJumpVelocity) / (2 * PLAYER.gravity);

  // 月夜港灣：低空輸送帶（y 196–542，離地 58px）→ 只能壓扁或走天花板
  const g = PATTERNS.gantry.build(600);
  const gantry = g.obstacles[0];
  assert.equal(gantry.type, 'gantry');
  assert.equal(gantry.x, 600);
  assert.equal(gantry.w, OBSTACLE.gantry.w);
  assert.equal(gantry.y, 196);
  assert.equal(gantry.y + gantry.h, GROUND_Y - 58, '底部離地 58px');
  assert.equal(gantry.indestructible, true);
  assert.ok(gantry.y + 3 > ceilBottom, '倒立站姿（124–192）在輸送帶上方，不會撞到');
  assert.ok(gantry.y + gantry.h - 3 < flatTop, '底部（539）高於壓扁玩家頭頂（574）→ 壓扁鑽得過');
  assert.ok(GROUND_Y - (gantry.y + 3) > double, '需要離地 401px 才過得去 → 單跳、二段跳都跳不過');
  assert.ok(g.coins.every((c) => c.y > GROUND_Y - 40), '輸送帶金幣是給壓扁玩家的貼地金幣');

  // 暮色沙丘：沙塵暴（y 200–600）→ 只有天花板（身體 124–192）安全
  const ss = PATTERNS.sandstorm.build(600);
  const storm = ss.obstacles[0];
  assert.equal(storm.type, 'sandstorm');
  assert.equal(storm.w, OBSTACLE.sandstorm.w);
  assert.equal(storm.y, 200);
  assert.equal(storm.y + storm.h, GROUND_Y);
  assert.equal(storm.indestructible, true);
  assert.ok(CEILING_Y + 4 + (PLAYER.height - 4) < storm.y + 3, '天花板站姿（124–192）不被沙塵暴覆蓋');
  assert.ok(GROUND_Y - (storm.y + 3) > double, '需要離地 397px 才跳得過 → 二段跳 378px 也不夠');
  assert.equal(ss.coins.length, 5);
  assert.ok(ss.coins.every((c) => c.y > CEILING_Y + 20 && c.y < ceilBottom - 10), '沙塵暴金幣在天花板車道，倒立時直接吃得到');

  // 霧之森林：林間泥沼（地面寬坑 260px）
  const bg = PATTERNS.bog.build(600);
  const bog = bg.obstacles[0];
  assert.equal(bog.type, 'bog');
  assert.equal(bog.y, GROUND_Y);
  assert.equal(bog.w, OBSTACLE.bog.w);
  assert.equal(bog.indestructible, true);
  assert.ok(bog.w > OBSTACLE.pit.w, '泥沼比流沙坑更寬');
  assert.equal(bg.coins.length, 5);
  assert.ok(bg.coins.every((c) => c.y < GROUND_Y - 150), '泥沼金幣在跳躍弧線上');

  // 極光雪原：冰瀑隧道（y 120–542）→ 只能壓扁
  const ic = PATTERNS.icefall.build(600);
  const fall = ic.obstacles[0];
  assert.equal(fall.type, 'icefall');
  assert.equal(fall.y, CEILING_Y);
  assert.equal(fall.w, OBSTACLE.icefall.w);
  assert.equal(fall.y + fall.h, GROUND_Y - 58, '底部離地 58px');
  assert.equal(fall.indestructible, true);
  assert.ok(fall.y + 3 < CEILING_Y + 4, '從天花板開始 → 倒立站姿（124–192）會撞到');
  assert.ok(fall.y + fall.h - 3 < flatTop, '底部高於壓扁玩家頭頂（574）→ 壓扁鑽得過');
  assert.ok(ic.coins.every((c) => c.y > GROUND_Y - 40), '冰瀑金幣是給壓扁玩家的貼地金幣');
  assert.equal(ic.coins.length, 5);
});

test('動態障礙生成時會拿到隨機相位，雙沙暴噴柱同相位', () => {
  const spawner = new Spawner(mulberry32(2025));
  const geyserRuns = [];
  const swings = [];
  let guard = 0;
  // 直接鎖定 geyserRun 圖樣來檢查相位（用 d=1、zone=1 抽樣，直到抽到為止）
  while (geyserRuns.length < 5 && guard < 30000) {
    guard++;
    const before = spawner.spawnedCount;
    const out = spawner.update(1 / 60, 600, 1, { zone: 1, zoneLevel: 1 });
    if (spawner.spawnedCount > before && spawner.lastPattern === 'geyserRun') geyserRuns.push(out.obstacles);
  }
  assert.ok(geyserRuns.length >= 2, '應抽到數次 geyserRun');
  for (const obs of geyserRuns) {
    assert.equal(obs.length, 2);
    assert.equal(obs[0].type, 'geyser');
    assert.ok(obs[0].phase >= 0 && obs[0].phase < obs[0].period, '相位應在 [0, period) 內');
    assert.equal(obs[0].phase, obs[1].phase, '同一個 geyserRun 的兩根噴柱要同相位');
    assert.equal(obs[1].x - obs[0].x, 122);
  }
  // 不同次生成應有不同相位
  assert.ok(new Set(geyserRuns.map((o) => o[0].phase)).size > 1, '每次生成的相位應不同');
  // 擺盪吊鉤：最基本的欄位
  const hook = PATTERNS.swingHook.build(SPAWN.x).obstacles[0];
  assert.equal(hook.type, 'swing');
  assert.equal(hook.anchorCx, SPAWN.x + 100);
  assert.equal(hook.period, OBSTACLE.swing.period);
  assert.equal(hook.amp, OBSTACLE.swing.amp);
  void swings;
});

test('道具：第 0 區只會生成護盾與彈簧鞋，出現間隔已調低（稀有化），並在間隔中段生成', () => {
  const spawner = new Spawner(mulberry32(5));
  const dt = 1 / 120;
  const speed = 600;
  const orbs = [];
  let travel = 0;
  for (let i = 0; i < 120 * 120; i++) {
    const out = spawner.update(dt, speed, 0.4, { canSpawnPowerup: true, zone: 0, zoneLevel: 0 });
    travel += speed * dt;
    for (const p of out.powerups) orbs.push({ ...p, travel });
  }
  assert.ok(orbs.length >= 4, `120 秒內應生成多個道具，實際 ${orbs.length}`);
  assert.ok(orbs.every((o) => o.type === 'shield' || o.type === 'spring'), '第 0 區只會有護盾與彈簧鞋');
  const kinds = new Set(orbs.map((o) => o.type));
  assert.ok(kinds.has('shield') && kinds.has('spring'), `第 0 區應同時抽到護盾與彈簧鞋，實際 ${[...kinds]}`);
  assert.equal(orbs[0].y, GROUND_Y - POWERUP.height);
  assert.ok(orbs[0].travel >= POWERUP.firstDelay, '第一個道具不可早於 firstDelay');
  assert.ok(spawner.powerCooldown <= POWERUP.respawnMax);
  // 第六版：道具變稀有——兩個道具之間的距離至少 respawnMin，且比第五版（1,500–2,400px）明顯更長
  const gaps = orbs.slice(1).map((o, i) => o.travel - orbs[i].travel);
  assert.ok(gaps.length >= 3);
  for (const g of gaps) {
    assert.ok(g >= POWERUP.respawnMin - 1, `道具間距 ${g.toFixed(0)}px 不可短於 respawnMin`);
    assert.ok(g <= POWERUP.respawnMax + 1600, `道具間距 ${g.toFixed(0)}px 不應超過 respawnMax 加上等待生成窗口的時間`);
  }
  const avg = gaps.reduce((s, g) => s + g, 0) / gaps.length;
  assert.ok(avg >= 3800, `平均道具間距應 ≥ 3,800px（實際 ${avg.toFixed(0)}px）`);
  assert.ok(POWERUP.firstDelay >= 1500 && POWERUP.respawnMin >= 3200, '第六版應調低道具出現頻率');
});

test('canSpawnPowerup 為 false 時不會生成道具', () => {
  const spawner = new Spawner(mulberry32(5));
  for (let i = 0; i < 120 * 20; i++) {
    const out = spawner.update(1 / 120, 600, 0.3, { canSpawnPowerup: false });
    assert.equal(out.powerups.length, 0);
  }
});

test('道具池依區域層級解鎖：八種道具分三階段解鎖，後期全部都會出現', () => {
  assert.deepEqual([...allowedPowerups(0)].sort(), ['shield', 'spring']);
  assert.deepEqual([...allowedPowerups(1)].sort(), ['dash', 'double', 'magnet', 'shield', 'slow', 'spring']);
  assert.deepEqual([...allowedPowerups(1, ['shield'])].sort(), ['dash', 'double', 'magnet', 'slow', 'spring']);
  assert.deepEqual([...allowedPowerups(2)].sort(), ['dash', 'double', 'feather', 'magnet', 'shield', 'slow', 'spring', 'star']);
  assert.deepEqual(allowedPowerups(0, ['shield', 'spring']), [], '封鎖護盾與彈簧鞋後第 0 區無道具可生成');
  assert.equal(pickPowerup(mulberry32(1), 0, ['shield', 'spring']), null);
  assert.equal(POWERUP_TYPES.shield.minZone, 0);
  assert.equal(POWERUP_TYPES.spring.minZone, 0);
  assert.equal(POWERUP_TYPES.magnet.minZone, 1);
  assert.equal(POWERUP_TYPES.slow.minZone, 1);
  assert.equal(POWERUP_TYPES.double.minZone, 1);
  assert.equal(POWERUP_TYPES.dash.minZone, 1);
  assert.equal(POWERUP_TYPES.star.minZone, 2);
  assert.equal(POWERUP_TYPES.feather.minZone, 2);
  assert.equal(POWERUP_TYPES.feather.label, '不死鳥之羽');

  // Spawner 在層級 2 的區域跑 360 秒（道具已稀有化），七種未封鎖的道具都應出現
  const spawner = new Spawner(mulberry32(77));
  const counts = {};
  for (let i = 0; i < 120 * 360; i++) {
    const out = spawner.update(1 / 120, 600, 0.6, { canSpawnPowerup: true, zone: 2, zoneLevel: 2, blockedPowerups: ['shield'] });
    for (const p of out.powerups) {
      assert.notEqual(p.type, 'shield', '被封鎖的類型不應生成');
      counts[p.type] = (counts[p.type] ?? 0) + 1;
    }
  }
  for (const id of ['spring', 'magnet', 'slow', 'double', 'dash', 'star', 'feather']) {
    assert.ok((counts[id] ?? 0) > 0, `${id} 應出現，實際 ${JSON.stringify(counts)}`);
  }
  assert.equal(counts.shield ?? 0, 0);

  // 權重取樣：八種都抽得到、護盾最多、不死鳥之羽最少
  const rng = mulberry32(12345);
  const dist = {};
  for (let i = 0; i < 7000; i++) {
    const id = pickPowerup(rng, 3, []);
    dist[id] = (dist[id] ?? 0) + 1;
  }
  for (const id of POWERUP_IDS) assert.ok((dist[id] ?? 0) > 300, `${id} 應有一定比例，實際 ${dist[id]}`);
  assert.ok(dist.shield > dist.spring && dist.spring > dist.star && dist.star > dist.feather, `權重順序應為護盾 > 彈簧鞋 > 無敵星 > 不死鳥之羽，實際 ${JSON.stringify(dist)}`);
  assert.ok(dist.dash > dist.star, `衝刺暴走權重應高於無敵星，實際 ${JSON.stringify(dist)}`);
  assert.deepEqual([...POWERUP_IDS].sort(), ['dash', 'double', 'feather', 'magnet', 'shield', 'slow', 'spring', 'star']);
});

test('需要壓扁的障礙（無人機／垂掛荊棘／雷射閘）：站立會撞到、壓扁可淨空、倒立可從上方躲過', () => {
  for (const id of ['drone', 'vines', 'laserGate']) {
    const { obstacles, coins } = PATTERNS[id].build(500);
    const o = obstacles[0];
    const bottom = o.y + o.h;
    const standingTop = GROUND_Y - PLAYER.height + 4;
    const flatTop = GROUND_Y - PLAYER.flatHeight + 4;
    const ceilingBottom = CEILING_Y + PLAYER.height;
    assert.ok(bottom > standingTop, `${id}：站立時應重疊（撞到）`);
    assert.ok(bottom < flatTop, `${id}：壓扁時頭頂應低於障礙物底部（淨空）`);
    assert.ok(bottom > ceilingBottom + 200, `${id}：只在地面附近，倒立在天花板時碰不到`);
    assert.ok(coins.every((c) => c.y > GROUND_Y - 40), `${id} 下方金幣應貼近地面，鼓勵壓扁`);
  }
  assert.equal(OBSTACLE.drone.hover, 58);
  assert.equal(OBSTACLE.vines.clearance, 58);
  assert.equal(OBSTACLE.laserGate.clearance, 58);
});

test('流沙坑與天花板缺口：對稱的車道陷阱', () => {
  const { obstacles, coins } = PATTERNS.pit.build(600);
  const pit = obstacles[0];
  assert.equal(pit.type, 'pit');
  assert.equal(pit.w, OBSTACLE.pit.w);
  assert.equal(pit.y, GROUND_Y);
  assert.ok(coins.every((c) => c.y < GROUND_Y - 150), '金幣在坑洞上方弧線');

  const cp = PATTERNS.ceilingPit.build(600);
  const hole = cp.obstacles[0];
  assert.equal(hole.type, 'ceilingPit');
  assert.equal(hole.y, 0);
  assert.equal(hole.h, CEILING_Y);
  assert.equal(hole.w, OBSTACLE.ceilingPit.w);
  assert.ok(cp.coins.every((c) => c.y > 330 && c.y < 420), '天花板缺口金幣在倒立跳躍弧線上');
});

test('月夜港灣：天花板的吊鉤尖刺與擺盪吊鉤', () => {
  const cs = PATTERNS.ceilingSpike.build(600);
  assert.equal(cs.obstacles[0].y, CEILING_Y);
  assert.equal(cs.obstacles[0].h, OBSTACLE.ceilingSpike.h);
  assert.ok(cs.coins.every((c) => c.y > 330 && c.y < 420), '天花板尖刺金幣要在倒立跳躍弧線上');

  const dcs = PATTERNS.doubleCeilingSpike.build(600);
  assert.equal(dcs.obstacles.length, 2);
  assert.ok(dcs.obstacles.every((o) => o.type === 'ceilingSpike' && o.y === CEILING_Y));

  const sw = PATTERNS.swingHook.build(600);
  const hook = sw.obstacles[0];
  assert.equal(hook.type, 'swing');
  assert.equal(hook.anchorCx, 700);
  assert.equal(hook.w, OBSTACLE.swing.w);
  assert.equal(hook.amp, OBSTACLE.swing.amp);
  assert.equal(hook.period, OBSTACLE.swing.period);
  // 吊鉤球只威脅天花板車道：站立在地面（碰撞箱頂端 532）碰不到
  assert.ok(hook.y + hook.h < GROUND_Y - PLAYER.height, '吊鉤球碰不到地面站立的玩家');
  assert.ok(hook.y < CEILING_Y + PLAYER.height - 3, '吊鉤球會與倒立站在天花板的玩家重疊');
  assert.ok(sw.coins.every((c) => c.y > 330 && c.y < 420), '擺盪吊鉤金幣在倒立跳躍弧線上');

  const gate = PATTERNS.gate.build(600);
  const beam = gate.obstacles.find((o) => o.type === 'beam');
  assert.equal(beam.y + beam.h, GROUND_Y - OBSTACLE.beam.clearance);
  assert.equal(gate.obstacles.filter((o) => o.type === 'spike').length, 2);
  assert.ok(gate.coins.every((c) => c.y + c.r < beam.y), '閘門金幣在低樑上方');
});

test('暮色沙丘：沙暴噴柱與天花板岩壁', () => {
  const b = PATTERNS.geyser.build(600);
  const g = b.obstacles[0];
  assert.equal(g.type, 'geyser');
  assert.equal(g.w, OBSTACLE.geyser.w);
  assert.equal(g.h, OBSTACLE.geyser.h);
  assert.equal(g.y, GROUND_Y - OBSTACLE.geyser.h);
  assert.equal(g.period, OBSTACLE.geyser.period);
  assert.equal(g.warn, OBSTACLE.geyser.warn);
  assert.equal(g.activeTime, OBSTACLE.geyser.active);
  assert.equal(g.phase, 0);
  assert.equal(g.phaseGroup, 'geyser');

  const run = PATTERNS.geyserRun.build(600);
  assert.equal(run.obstacles.length, 2);
  assert.ok(run.obstacles.every((o) => o.type === 'geyser' && o.phaseGroup === 'geyser'));
  assert.equal(run.obstacles[1].x - run.obstacles[0].x, 122);
  assert.ok(run.coins.every((c) => c.y < GROUND_Y - 150));

  const cw = PATTERNS.ceilingWall.build(600);
  const wall = cw.obstacles[0];
  assert.equal(wall.type, 'ceilingWall');
  assert.equal(wall.y, CEILING_Y);
  assert.equal(wall.h, OBSTACLE.ceilingWall.h);
  assert.ok(wall.y + wall.h < GROUND_Y - 200, '天花板岩壁不落地');
  assert.ok(cw.coins.every((c) => c.y > GROUND_Y - 40));

  const trap = PATTERNS.trapPit.build(600);
  const pit = trap.obstacles.find((o) => o.type === 'pit');
  const trapSpikes = trap.obstacles.filter((o) => o.type === 'ceilingSpike');
  assert.ok(pit && trapSpikes.length === 2);
  assert.ok(trapSpikes.every((s) => s.x >= pit.x && s.x + s.w <= pit.x + pit.w), '天花板尖刺在坑洞正上方');

  const split = PATTERNS.splitSpike.build(600);
  const gs = split.obstacles.find((o) => o.type === 'spike');
  const cs = split.obstacles.find((o) => o.type === 'ceilingSpike');
  assert.equal(gs.x, cs.x, '地面與天花板尖刺同位置');
  assert.ok(split.coins.every((coin) => coin.y > 330 && coin.y < 390), '共用弧線金幣在兩條車道跳躍都會經過的中段');
});

test('霧之森林：滾木、雙滾木與倒木荊棘', () => {
  const lg = PATTERNS.log.build(600);
  const log = lg.obstacles[0];
  assert.equal(log.type, 'log');
  assert.equal(log.w, OBSTACLE.log.w);
  assert.equal(log.h, OBSTACLE.log.h);
  assert.equal(log.y + log.h, GROUND_Y);
  assert.ok(OBSTACLE.log.h > OBSTACLE.spike.h, '滾木比尖刺高，需要跳得更高');
  assert.ok(OBSTACLE.log.h < 150, '滾木高度在單跳可及範圍內');

  const jam = PATTERNS.logJam.build(600);
  assert.equal(jam.obstacles.length, 2);
  assert.ok(jam.obstacles.every((o) => o.type === 'log'));
  assert.equal(jam.obstacles[1].x - jam.obstacles[0].x, 114);
  const totalWidth = jam.obstacles[1].x + jam.obstacles[1].w - jam.obstacles[0].x;
  assert.equal(totalWidth, 224);

  const lv = PATTERNS.logVines.build(600);
  const log2 = lv.obstacles.find((o) => o.type === 'log');
  const vines = lv.obstacles.find((o) => o.type === 'vines');
  assert.ok(log2 && vines, '倒木荊棘要有滾木與垂掛荊棘');
  assert.equal(vines.y + vines.h, GROUND_Y - OBSTACLE.vines.clearance, '荊棘離地 58px');
  assert.ok(vines.x >= log2.x && vines.x + vines.w <= log2.x + log2.w, '荊棘在滾木正上方，跳過時要跳得剛好高');
  assert.ok(lv.coins.every((c) => c.y < GROUND_Y - 150));
});

test('極光雪原：冰柱、雙冰柱與冰壁夾層', () => {
  const ic = PATTERNS.icicle.build(600);
  const o = ic.obstacles[0];
  assert.equal(o.type, 'icicle');
  assert.equal(o.state, 'hang');
  assert.equal(o.y, CEILING_Y);
  assert.equal(o.w, OBSTACLE.icicle.w);
  assert.equal(o.h, OBSTACLE.icicle.h);
  assert.equal(o.landY, GROUND_Y - OBSTACLE.icicle.h);
  assert.ok(o.restTime > 0.5, '落地後會停留一段時間才碎裂');
  assert.equal(o.dropGroup, null);

  const pair = PATTERNS.iciclePair.build(600);
  assert.equal(pair.obstacles.length, 2);
  assert.ok(pair.obstacles.every((x) => x.type === 'icicle' && x.dropGroup === 'icePair'));
  assert.equal(pair.obstacles[1].x - pair.obstacles[0].x, 130);

  const sq = PATTERNS.squeeze.build(600);
  const tall = sq.obstacles.find((x) => x.type === 'beam');
  assert.equal(tall.y + tall.h, GROUND_Y - OBSTACLE.beamTall.clearance);
  assert.equal(tall.h, OBSTACLE.beamTall.h);
  assert.equal(sq.obstacles.filter((x) => x.type === 'ceilingSpike').length, 2);
  assert.ok(sq.coins.every((c) => c.y > GROUND_Y - 40), '夾層下方是貼地金幣（↓ 壓扁拿）');
});


test('第九版新區域圖樣：熔岩火山全是天花板路線、雷電雲海全是地面路線', () => {
  const lavaIds = ['lavaArch', 'lavaTwin', 'lavaFissure', 'lavaHook', 'lavaSpire', 'lavaSpikeRun'];
  const stormIds = ['stormLaser', 'stormPit', 'stormGeyser', 'stormTower', 'stormLogs', 'stormVines'];
  for (const id of lavaIds) {
    assert.deepEqual(PATTERNS[id].zones, [4], `${id} 只屬於熔岩火山`);
    const { obstacles, coins } = PATTERNS[id].build(800);
    assert.ok(obstacles.length >= 1);
    for (const o of obstacles) {
      assert.ok(['ceilingSpike', 'ceilingWall', 'ceilingPit', 'swing'].includes(o.type), `${id} 的障礙只能是天花板類型（實際 ${o.type}）`);
      if (o.type !== 'swing') assert.ok(o.y <= CEILING_Y, `${id} 的障礙從天花板垂下`);
    }
    assert.ok(coins.every((c) => c.y >= GROUND_Y - 380 && c.y <= GROUND_Y - 220), `${id} 的金幣在倒立跳躍弧線上（倒立跳躍可吃）`);
  }
  for (const id of stormIds) {
    assert.deepEqual(PATTERNS[id].zones, [5], `${id} 只屬於雷電雲海`);
    const { obstacles, coins } = PATTERNS[id].build(800);
    assert.ok(obstacles.length >= 1);
    for (const o of obstacles) {
      assert.ok(['laserGate', 'pit', 'geyser', 'wall', 'log', 'vines'].includes(o.type), `${id} 的障礙只能是地面可解的類型（實際 ${o.type}）`);
      if (o.type !== 'pit') assert.ok(o.y + o.h <= GROUND_Y, `${id} 的障礙不超過地面`);
    }
    assert.ok(coins.every((c) => c.y < GROUND_Y), `${id} 的金幣都在地面上方可收集`);
  }
  // 擺盪吊鉤（火山）與擺盪吊鉤（港灣）相同幾何，但屬於不同區域
  const hook = PATTERNS.lavaHook.build(1000).obstacles[0];
  assert.equal(hook.type, 'swing');
  assert.equal(hook.anchorCx, 1100);
  // 火山岩柱（lavaSpire）230px 岩柱：倒立單跳 212px 不夠、倒立二段跳 378px 可過
  const spire = PATTERNS.lavaSpire.build(1000).obstacles[0];
  assert.equal(spire.type, 'ceilingWall');
  assert.equal(spire.h, OBSTACLE.ceilingWall.h);
  assert.equal(spire.y, CEILING_Y);
});

test('第十版：隨機金幣編隊——同種子可重現、形狀與高度會抖動，火山區排在可倒立跳躍的高度', () => {
  const a = buildFreeCoins(mulberry32(99), 800, 0);
  const b = buildFreeCoins(mulberry32(99), 800, 0);
  assert.deepEqual(a, b, '同一顆種子應產生相同編隊');
  assert.ok(a.length >= 3 && a.length <= 5, `一般區域每段 3–5 枚（第十一版減量），實際 ${a.length}`);
  assert.ok(a.every((c) => c.free === true && c.taken === false && c.r === COIN.radius));
  assert.ok(a.every((c) => c.y >= 350 && c.y <= GROUND_Y - 46), '一般區域金幣在可跳躍高度');
  assert.ok(a.every((c, i) => i === 0 || c.x > a[i - 1].x), '金幣由左到右排列');
  assert.ok(a.every((c) => c.x >= 800), '不可排在起始位置左邊');
  assert.ok(new Set(a.map((c) => c.y)).size >= 3, '同一組編隊內應有高度起伏（不是一直線）');
  // 不同種子 → 至少 6 種不同的高度排列（不再是固定弧線）
  const shapes = new Set();
  for (let seed = 1; seed <= 12; seed++) shapes.add(buildFreeCoins(mulberry32(seed), 800, 0).map((c) => `${Math.round(c.x - 800)}:${c.y}`).join(','));
  assert.ok(shapes.size >= 6, `12 顆種子應至少產生 6 種不同編隊，實際 ${shapes.size}`);
  // 火山區（zone 4）：金幣全部排在安全的天花板車道可跳躍範圍
  for (let seed = 1; seed <= 10; seed++) {
    const v = buildFreeCoins(mulberry32(seed), 800, 4);
    assert.ok(v.length >= 3 && v.length <= 5);
    assert.ok(v.every((c) => c.y >= CEILING_Y + 70 && c.y <= 470), '火山區自由金幣要落在倒立跳躍可及範圍');
  }
  // 不同模式（雷雲區 5）也安全
  const storm = buildFreeCoins(mulberry32(7), 800, 5);
  assert.ok(storm.every((c) => c.y >= 350 && c.y <= GROUND_Y - 46));
});

test('第十版：誘惑金幣（bait）——紅金高分餌，一般區域貼近地面障礙、火山區貼近天花板障礙', () => {
  const spike = PATTERNS.spike.build(SPAWN.x);
  let trap = 0, skill = 0;
  for (let seed = 1; seed <= 40; seed++) {
    const coin = buildBaitCoin(mulberry32(seed), spike, 0);
    assert.ok(coin && coin.bait === true && coin.taken === false);
    assert.ok(coin.r >= COIN.radius + 1, '誘惑金幣稍微大一點');
    assert.ok(Math.abs(coin.x - (SPAWN.x + OBSTACLE.spike.w / 2)) <= 40, '放在尖刺附近');
    assert.ok(coin.y >= 150 && coin.y <= GROUND_Y - 16, '高度落在合法範圍');
    if (coin.y <= GROUND_Y - 80) skill++; else trap++;
  }
  assert.ok(trap > 0 && skill > 0, `應同時有陷阱餌與技巧餌（trap=${trap}, skill=${skill}）`);
  // 陷阱餌：貼著危險（尖刺頂端 554 → y 約 526–536，站著就可能吃到而撞刺）
  const trapCoins = Array.from({ length: 40 }, (_, i) => buildBaitCoin(mulberry32(i + 1), spike, 0)).filter((c) => c.y > GROUND_Y - 80);
  assert.ok(trapCoins.every((c) => c.y >= GROUND_Y - 80 && c.y <= GROUND_Y - 50), '陷阱餌貼近障礙上緣（站著就會碰到）');
  // 火山區：掛在天花板尖刺旁，高度接近天花板
  let nearCeil = 0;
  for (let seed = 1; seed <= 40; seed++) {
    const coin = buildBaitCoin(mulberry32(seed), PATTERNS.lavaArch.build(SPAWN.x), 4);
    assert.ok(coin && coin.bait === true);
    assert.ok(coin.y >= CEILING_Y + 12 && coin.y <= GROUND_Y - 110, '火山誘惑金幣留在可倒立跳躍的範圍');
    assert.ok(Math.abs(coin.x - (SPAWN.x + OBSTACLE.ceilingSpike.w / 2)) <= 40);
    if (coin.y < CEILING_Y + 90) nearCeil++;
  }
  assert.ok(nearCeil > 0, '火山區應有貼近天花板危險的誘惑金幣');
  // 沒有障礙就不生成
  assert.equal(buildBaitCoin(mulberry32(1), { obstacles: [] }, 0), null);
});

test('第十版：Spawner 會生成誘惑金幣、隨機金幣編隊、寶箱與地道口，車道依區域安全規則', () => {
  const spawner = new Spawner(mulberry32(31337));
  const dt = 1 / 120, speed = 640;
  const baitAts = [], freeCoins = [], chests = [], tunnels = [];
  let travel = 0;
  for (let i = 0; i < 120 * 300; i++) {
    const out = spawner.update(dt, speed, 0.6, { canSpawnPowerup: true, zone: 0, zoneLevel: 1 });
    travel += speed * dt;
    for (const c of out.coins) {
      if (c.bait) baitAts.push(travel);
      else if (c.free) freeCoins.push(travel);
    }
    for (const ch of out.chests) chests.push({ ...ch, travel });
    for (const t of out.tunnels) tunnels.push({ ...t, travel });
  }
  assert.ok(baitAts.length >= 25, `300 秒內應定期出現誘惑金幣，實際 ${baitAts.length}`);
  assert.ok(freeCoins.length >= 300, `300 秒內應經常出現隨機金幣編隊（誘惑金幣以外），實際 ${freeCoins.length}`);
  assert.ok(chests.length >= 12, `300 秒內應出現多次寶箱，實際 ${chests.length}`);
  assert.ok(tunnels.length >= 3 && tunnels.length <= 12, `300 秒內地道口約 3–12 次（第十一版大幅降低機率），實際 ${tunnels.length}`);
  for (const ch of chests) {
    assert.equal(ch.w, CHEST.width);
    assert.equal(ch.h, CHEST.height);
    assert.equal(ch.taken, false);
    assert.equal(ch.y, GROUND_Y - CHEST.rise, '一般區域寶箱要小跳才碰得到');
  }
  for (const t of tunnels) {
    assert.ok(t.lane === 'ground' || t.lane === 'ceiling');
    assert.equal(t.w, TUNNEL.width);
    assert.equal(t.h, TUNNEL.height);
    assert.equal(t.y, t.lane === 'ground' ? GROUND_Y - TUNNEL.height : CEILING_Y);
    assert.equal(t.taken, false);
  }
  const bothLanes = new Set(tunnels.map((t) => t.lane));
  assert.equal(bothLanes.size, 2, '一般區域應同時有地面地道與天花板地道');
  const tGaps = tunnels.slice(1).map((t, i) => t.travel - tunnels[i].travel);
  for (const g of tGaps) assert.ok(g >= TUNNEL.respawnMin - 1, `地道口間隔 ${g.toFixed(0)} 不可短於 respawnMin`);
  const chestGaps = chests.slice(1).map((c, i) => c.travel - chests[i].travel);
  for (const g of chestGaps) assert.ok(g >= CHEST.respawnMin - 1, `寶箱間隔 ${g.toFixed(0)} 不可短於 respawnMin`);
  // 火山區：寶箱在天花板側、地道只開天花板地道
  const lava = new Spawner(mulberry32(888));
  let lavaTunnels = 0, lavaChests = 0;
  for (let i = 0; i < 120 * 300; i++) {
    const out = lava.update(dt, speed, 0.6, { zone: 4, zoneLevel: 4 });
    for (const t of out.tunnels) { lavaTunnels++; assert.equal(t.lane, 'ceiling'); }
    for (const ch of out.chests) { lavaChests++; assert.equal(ch.y, CEILING_Y + CHEST.ceilingRise); }
  }
  assert.ok(lavaTunnels >= 2 && lavaChests >= 10, `火山區也應出現地道與寶箱（${lavaTunnels}/${lavaChests}）`);
  // 雷雲區（天花板帶電）：只開地面地道、寶箱在地面側
  const storm = new Spawner(mulberry32(999));
  let stormTunnels = 0;
  for (let i = 0; i < 120 * 300; i++) {
    const out = storm.update(dt, speed, 0.6, { zone: 5, zoneLevel: 5 });
    for (const t of out.tunnels) { stormTunnels++; assert.equal(t.lane, 'ground'); }
  }
  assert.ok(stormTunnels >= 2, `雷雲區也應出現地面地道，實際 ${stormTunnels}`);
  // 誘惑金幣不會超過 BAIT.respawnMin 間隔、加分是正的
  const bGaps = baitAts.slice(1).map((t, i) => t - baitAts[i]);
  for (const g of bGaps) assert.ok(g >= BAIT.respawnMin - 1, `誘惑金幣間隔 ${g.toFixed(0)} 不可短於 respawnMin`);
});

test('第十一版：金幣總量與地道機率調低（避免太簡單）', () => {
  // 地道：機率大幅下降、間隔拉長、長度與金幣／寶箱減少
  assert.ok(TUNNEL.chance <= 0.25, `地道機率應 ≤ 0.25，實際 ${TUNNEL.chance}`);
  assert.ok(TUNNEL.respawnMin >= 12000 && TUNNEL.respawnMax >= 18000);
  assert.ok(TUNNEL.retryMin >= 3000, '沒抽中後的重試間隔也要拉長');
  assert.ok(TUNNEL.coins <= 44 && TUNNEL.chests === 1, '地道內金幣與寶箱減少');
  assert.ok(TUNNEL.rideDistance <= 4400, '地道長度縮短');
  assert.ok(TUNNEL.firstDelay >= 4500);
  // 自由金幣：不是每段空隙都有，且每段 3–5 枚
  assert.ok(FREE_COINS.chance <= 0.7 && FREE_COINS.min === 3 && FREE_COINS.max === 5);
  // 金幣雨：更稀有、持續更短、批量更少
  assert.ok(COIN_RAIN.respawnMin >= 8500 && COIN_RAIN.duration <= 3 && COIN_RAIN.batchMax <= 2);
  // 寶箱：金幣 20 → 12、間隔拉長
  assert.ok(CHEST.coins <= 12 && CHEST.respawnMin >= 6000);
  // 誘惑金幣：間隔拉長
  assert.ok(BAIT.respawnMin >= 2400);
  // 模擬 300 秒：自由金幣編隊只佔空隙的一部分（數量明顯低於每段都給的舊版）
  const spawner = new Spawner(mulberry32(4242));
  let freeCount = 0, gaps = 0;
  for (let i = 0; i < 120 * 300; i++) {
    const before = spawner.spawnedCount;
    const out = spawner.update(1 / 120, 640, 0.6, { zone: 0, zoneLevel: 1 });
    if (spawner.spawnedCount > before) gaps++;
    for (const c of out.coins) if (c.free) freeCount++;
  }
  const perGap = freeCount / gaps;
  assert.ok(perGap < 3.2, `每個空隙平均自由金幣應明顯低於 3.2 枚（舊版約 5 枚），實際 ${perGap.toFixed(2)}`);
});

test('第十二版：幸運星——Spawner 道具間隔倍率縮短道具冷卻與首個道具距離', () => {
  const simulate = (scale, seed) => {
    const sp = new Spawner(mulberry32(seed));
    sp.setPowerupScale(scale);
    sp.reset();
    let powerups = 0, patterns = 0, firstAt = -1, dist = 0;
    const speed = 640;
    for (let i = 0; i < 120 * 240; i++) {
      const before = sp.spawnedCount;
      const out = sp.update(1 / 120, speed, 0.6, { canSpawnPowerup: true, zone: 0, zoneLevel: 1 });
      dist += speed / 120;
      if (sp.spawnedCount > before) patterns++;
      if (out.powerups.length > 0 && firstAt < 0) firstAt = dist;
      powerups += out.powerups.length;
    }
    return { powerups, patterns, firstAt };
  };
  const base = simulate(1, 777);
  const lucky = simulate(0.7, 777);
  assert.ok(lucky.powerups > base.powerups + 5, `Lv.5 幸運星（×0.7）應明顯更常出現道具（${base.powerups} → ${lucky.powerups}）`);
  assert.ok(lucky.firstAt < base.firstAt, '首個道具也因倍率更早出現');
  assert.ok(lucky.firstAt >= POWERUP.firstDelay * 0.7 - 1, '首個道具不早於 firstDelay × 倍率');
  // 倍率上下限
  const sp = new Spawner(mulberry32(1));
  assert.equal(sp.setPowerupScale(0.01), 0.2);
  assert.equal(sp.setPowerupScale(5), 1.5);
  assert.equal(sp.setPowerupScale('abc'), 1);
});
