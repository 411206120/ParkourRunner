// 公平性 / 可通過性驗證：
// 用物理模擬證明每一種障礙（地面、天花板、雙向、動態）都有「玩家做得到」的通過方式，
// 而且不該通過的方式（例如單跳越過高牆）真的過不去。
// 這是跑酷遊戲最重要的品質指標，也是第四版「分區專屬障礙」能大膽加入的前提。
import test from 'node:test';
import assert from 'node:assert/strict';
import { CEILING_Y, GROUND_Y, OBSTACLE, PLAYER, SPEED } from '../src/config.js';
import { mulberry32 } from '../src/core/math.js';
import { Player } from '../src/game/player.js';
import { MODE, World } from '../src/game/world.js';
import { PATTERNS } from '../src/game/spawner.js';

const DT = 1 / 120;
const SPEEDS = [SPEED.base, 640, SPEED.max];

function quietWorld(seed = 1) {
  const world = new World({ rng: mulberry32(seed) });
  world.start();
  world.spawner.gap = 1e9;
  world.spawner.powerCooldown = 1e9;
  return world;
}

function setNominalSpeed(world, speed) {
  // World 每幀會依距離重算速度，因此把距離設在速度曲線上對應的位置，讓速度真的等於指定值
  const d = Math.max(0, Math.min(1, (speed - SPEED.base) / (SPEED.max - SPEED.base)));
  world.distance = d * SPEED.rampDistance;
}

function obstacleBox(type, x) {
  const spec = OBSTACLE[type];
  if (type === 'spike') return { type, x, y: GROUND_Y - spec.h, w: spec.w, h: spec.h };
  if (type === 'drone') return { type, x, y: GROUND_Y - spec.hover - spec.h, w: spec.w, h: spec.h };
  if (type === 'wall') return { type, x, y: GROUND_Y - spec.h, w: spec.w, h: spec.h };
  throw new Error(`unknown obstacle ${type}`);
}

// 把一個圖樣放在玩家前方 lead px 處，執行 policy(i, world) 直到通關或死亡
function simulate(patternId, speed, { lead, policy = () => ({}), seconds = 2.4, time = 0 }) {
  const world = quietWorld();
  setNominalSpeed(world, speed);
  world.time = time;
  const built = PATTERNS[patternId].build(PLAYER.x + lead);
  world.obstacles.push(...built.obstacles);
  world.coins.push(...built.coins);
  for (let i = 0; i < Math.round(seconds / DT) && world.mode === MODE.PLAYING; i++) {
    world.update(DT, policy(i, world) || {});
  }
  return world;
}

// 地面跳躍：第 0 幀起跳並長按（lead 已事先抓好）
function groundJump(patternId, speed, lead, opts = {}) {
  return simulate(patternId, speed, {
    lead, ...opts,
    policy: (i) => ({ jumpHeld: true, jumpPressed: i === 0 }),
  });
}

// 抓時機跳躍：當最前方障礙物距離玩家前端 startAt px 時起跳（倒立或地面皆可）
// doubleDelay 不為 null 時改用「障礙距離 ≤ 速度 × 0.5 秒」起跳、doubleDelay 幀後二段跳
function timedJump(patternId, speed, { lead, gapTrigger = 100, lane = 'ground', doubleDelay = null, seconds = 2.4, time = 0 }) {
  return simulate(patternId, speed, {
    lead, seconds, time,
    policy: (i, world) => {
      const c = {};
      const p = world.player;
      if (i === 0 && lane === 'ceiling') c.upPressed = true;
      const ahead = world.obstacles.filter((o) => o.x + o.w > p.x + 8).sort((a, b) => a.x - b.x)[0];
      const startAt = doubleDelay === null ? gapTrigger : world.speed * 0.5;
      if (world._jumpedAt === undefined && ahead && ahead.x - (p.x + PLAYER.width) <= startAt) {
        world._jumpedAt = i;
        c.jumpPressed = true;
      }
      if (world._jumpedAt !== undefined && i - world._jumpedAt < 110) c.jumpHeld = true;
      if (doubleDelay !== null && world._jumpedAt !== undefined && !world._doubled && i - world._jumpedAt === doubleDelay) {
        c.jumpPressed = true;
        world._doubled = true;
      }
      return c;
    },
  });
}

function flat(patternId, speed, lead = 110) {
  return simulate(patternId, speed, {
    lead, seconds: 1.6,
    policy: (i) => (i === 0 ? { downPressed: true } : {}),
  });
}

function ceilingStay(patternId, speed, lead = 130, opts = {}) {
  return simulate(patternId, speed, {
    lead, seconds: 1.6, ...opts,
    policy: (i) => (i === 0 ? { upPressed: true } : {}),
  });
}

test('幾何檢查：跳躍高度與障礙物的關係（地面與天花板對稱）', () => {
  const single = Player.maxJumpHeight();
  const double = Player.maxDoubleJumpHeight();
  assert.ok(single > OBSTACLE.spike.h + 100, `單跳高度 ${single.toFixed(1)} 應遠高於尖刺 ${OBSTACLE.spike.h}`);
  assert.ok(single < OBSTACLE.wall.h, `單跳高度 ${single.toFixed(1)} 應低於高牆 ${OBSTACLE.wall.h}`);
  assert.ok(double > OBSTACLE.wall.h + 80, `二段跳高度 ${double.toFixed(1)} 應遠高於高牆 ${OBSTACLE.wall.h}`);
  // 天花板：跳躍高度與地面相同，障礙高度相同 → 難度對稱
  assert.ok(single > OBSTACLE.ceilingSpike.h + 100);
  assert.ok(single < OBSTACLE.ceilingWall.h);
  assert.ok(double > OBSTACLE.ceilingWall.h + 80);
  // 滾木與沙暴噴柱都比尖刺高，但單跳（212px）都跳得過
  assert.ok(single > OBSTACLE.log.h + 100, '滾木需要跳得比尖刺高，但單跳綽綽有餘');
  assert.ok(single > OBSTACLE.geyser.h + 40, '噴發中的沙暴噴柱單跳可越過');
  // 擺盪吊鉤只威脅天花板；冰柱垂在天花板、落地後只威脅地面
  assert.ok(OBSTACLE.swing.hangY + OBSTACLE.swing.h < GROUND_Y - PLAYER.height - 200, '吊鉤球碰不到地面站立的玩家');
  assert.ok(OBSTACLE.swing.hangY < CEILING_Y + PLAYER.height - 3, '吊鉤球會與倒立站姿重疊');
  assert.ok(CEILING_Y + PLAYER.height < GROUND_Y - PLAYER.height - 200, '兩條車道之間要有足夠空間');
});

test('模擬：三連尖刺在三種速度都能用單次長按跳躍通過；↑ 上天花板也能直接躲過', () => {
  for (const speed of SPEEDS) {
    const world = quietWorld();
    setNominalSpeed(world, speed);
    const spikes = [0, 54, 108].map((offset) => obstacleBox('spike', PLAYER.x + 120 + offset));
    world.obstacles.push(...spikes);
    world.update(DT, { jumpPressed: true, jumpHeld: true });
    for (let i = 0; i < 190 && world.mode === MODE.PLAYING; i++) world.update(DT, { jumpHeld: true });
    assert.equal(world.mode, MODE.PLAYING, `速度 ${speed} 時三連尖刺應可跳過`);
    assert.equal(world.player.onGround, true);
    assert.equal(ceilingStay('tripleSpike', speed, 130).mode, MODE.PLAYING, `速度 ${speed} 時 ↑ 上天花板可安全通過三連尖刺`);
  }
});

test('模擬：高牆單跳一定撞上、二段跳可通過、↑ 上天花板也可通過', () => {
  // 單跳：即使助跑距離抓到最完美的起跳點，也會撞上高牆
  let singleCleared = false;
  for (let lead = 120; lead <= 420; lead += 10) {
    const world = quietWorld();
    world.obstacles.push(obstacleBox('wall', PLAYER.x + lead));
    world.update(DT, { jumpPressed: true, jumpHeld: true });
    for (let i = 0; i < 160 && world.mode === MODE.PLAYING; i++) world.update(DT, { jumpHeld: true });
    if (world.mode === MODE.PLAYING) singleCleared = true;
  }
  assert.equal(singleCleared, false, '單段跳不應能越過高牆');

  for (const speed of SPEEDS) {
    const world = timedJump('wall', speed, { lead: 900, doubleDelay: 30, lane: 'ground', seconds: 3.6 });
    assert.equal(world.mode, MODE.PLAYING, `速度 ${speed} 時高牆應可用二段跳通過`);
    assert.equal(world.obstacles.length, 0, '高牆應已通過');
    assert.equal(ceilingStay('wall', speed, 150).mode, MODE.PLAYING, `速度 ${speed} 時 ↑ 上天花板可躲過高牆`);
  }
});

test('模擬：無人機／垂掛荊棘／雷射閘——↓ 壓扁或 ↑ 天花板可安全通過；站立會撞到', () => {
  for (const type of ['drone', 'vines', 'laserGate']) {
    for (const speed of [SPEED.base, SPEED.max]) {
      const lying = flat(type, speed, 100);
      assert.equal(lying.mode, MODE.PLAYING, `${type} @ ${speed}px/s 起跑就按 ↓ 壓扁應可通過`);
      assert.equal(lying.player.flat, true, '壓扁狀態可持久');
      assert.equal(ceilingStay(type, speed, 110).mode, MODE.PLAYING, `${type}：↑ 上天花板可安全躲過`);
      assert.equal(simulate(type, speed, { lead: 100, seconds: 0.8 }).mode, MODE.GAMEOVER, `${type}：站立不壓扁會撞到`);
    }
  }
});

test('模擬：流沙坑不跳會掉落；三種速度下長按跳躍可安全通過；↑ 上天花板也可通過', () => {
  for (const speed of SPEEDS) {
    const world = groundJump('pit', speed, 180);
    for (let i = 0; i < 100 && world.mode === MODE.PLAYING; i++) world.update(DT, {});
    assert.equal(world.mode, MODE.PLAYING, `速度 ${speed} 時流沙坑應可跳過`);
    assert.equal(world.player.onGround, true, '跳過流沙坑後應安全落地');
    assert.equal(ceilingStay('pit', speed, 150).mode, MODE.PLAYING, `速度 ${speed} 時 ↑ 上天花板可安全越過流沙坑`);
  }
  const dead = quietWorld();
  setNominalSpeed(dead, SPEED.base);
  dead.obstacles.push(...PATTERNS.pit.build(PLAYER.x + 100).obstacles);
  for (let i = 0; i < 220 && dead.mode === MODE.PLAYING; i++) dead.update(DT, {});
  assert.equal(dead.mode, MODE.GAMEOVER, '不跳會掉進流沙坑');
});

test('模擬：天花板尖刺——倒立不跳會撞到、↓ 可回地面、倒立抓時機跳開可通過', () => {
  for (const id of ['ceilingSpike', 'doubleCeilingSpike']) {
    for (const speed of SPEEDS) {
      assert.equal(ceilingStay(id, speed, 140).mode, MODE.GAMEOVER, `${id} @ ${speed}：倒立不跳會撞到`);
      const drop = simulate(id, speed, { lead: 100, policy: (i) => (i === 0 ? { downPressed: true } : {}) });
      assert.equal(drop.mode, MODE.PLAYING, `${id} @ ${speed}：按 ↓ 回地面壓扁可安全通過`);
      assert.equal(drop.player.flat, true);
      const jumped = timedJump(id, speed, { lead: 150, lane: 'ceiling', gapTrigger: 100 });
      assert.equal(jumped.mode, MODE.PLAYING, `${id} @ ${speed}：倒立時抓時機跳開可通過`);
      assert.equal(jumped.player.onGround, true, '跳開後會被吸回天花板');
    }
  }
});

test('模擬：天花板缺口——倒立不跳會掉落、倒立跳躍可越過並吸回天花板；地面不受影響', () => {
  for (const speed of [SPEED.base, SPEED.max]) {
    assert.equal(ceilingStay('ceilingPit', speed, 140).mode, MODE.GAMEOVER, `速度 ${speed}：倒立不跳會掉進天花板缺口`);
    const jumped = timedJump('ceilingPit', speed, { lead: 200, lane: 'ceiling', gapTrigger: 120 });
    assert.equal(jumped.mode, MODE.PLAYING, `速度 ${speed}：倒立跳躍可越過天花板缺口`);
    assert.equal(jumped.player.onGround, true, '越過缺口後應吸附回天花板');
    assert.equal(jumped.obstacles.length, 0, '缺口已通過並清除');
    assert.equal(simulate('ceilingPit', speed, { lead: 120, seconds: 0.8 }).mode, MODE.PLAYING, `速度 ${speed}：地面車道不受影響`);
  }
});

test('模擬：天花板岩壁——倒立單跳躲不過、倒立二段跳可過、↓ 回地面可過', () => {
  assert.ok(CEILING_Y + Player.maxJumpHeight() + 4 < CEILING_Y + OBSTACLE.ceilingWall.h - 3, '單跳最高點身體頂端仍在垂壁範圍內');
  for (const speed of [SPEED.base, SPEED.max]) {
    assert.equal(timedJump('ceilingWall', speed, { lead: 500, lane: 'ceiling', gapTrigger: 100 }).mode, MODE.GAMEOVER, `速度 ${speed}：倒立單跳不應越過天花板岩壁`);
  }
  for (const speed of SPEEDS) {
    const doubled = timedJump('ceilingWall', speed, { lead: 900, lane: 'ceiling', doubleDelay: 30, seconds: 3.6 });
    assert.equal(doubled.mode, MODE.PLAYING, `速度 ${speed}：倒立二段跳應可越過天花板岩壁`);
    assert.equal(doubled.obstacles.length, 0);
    assert.equal(simulate('ceilingWall', speed, { lead: 100, policy: (i) => (i === 0 ? { downPressed: true } : {}) }).mode, MODE.PLAYING, `速度 ${speed}：↓ 回地面可安全通過`);
    assert.equal(simulate('ceilingWall', speed, { lead: 120, seconds: 1.0 }).mode, MODE.PLAYING, `速度 ${speed}：地面站立不受天花板岩壁影響`);
  }
});

test('模擬：擺盪吊鉤（港灣）——站地面安全；倒立不跳會撞到；↓ 回地面或倒立抓時機跳開可通過', () => {
  for (const speed of SPEEDS) {
    // 站地面直走完全安全
    assert.equal(simulate('swingHook', speed, { lead: 160, seconds: 1.4 }).mode, MODE.PLAYING, `速度 ${speed}：站在地面不受吊鉤影響`);
    // 倒立不跳：掃描不同起始位置，全部撞到
    for (const lead of [120, 180, 240, 300]) {
      assert.equal(ceilingStay('swingHook', speed, lead).mode, MODE.GAMEOVER, `速度 ${speed}、lead=${lead}：倒立不跳會撞到吊鉤`);
    }
    // ↓ 回地面：安全
    for (const lead of [100, 180, 260]) {
      const drop = simulate('swingHook', speed, { lead, policy: (i) => (i === 0 ? { downPressed: true } : {}) });
      assert.equal(drop.mode, MODE.PLAYING, `速度 ${speed}：↓ 回地面可安全通過吊鉤`);
    }
    // 倒立抓時機跳開：在 4 種 lead × 4 種起跳距離中，多數組合可通過
    let cleared = 0;
    let total = 0;
    for (const lead of [150, 250, 350, 450]) {
      for (const gap of [60, 100, 140, 180]) {
        total++;
        if (timedJump('swingHook', speed, { lead, gapTrigger: gap, lane: 'ceiling', seconds: 1.8 }).mode === MODE.PLAYING) cleared++;
      }
    }
    assert.ok(cleared >= total / 2, `速度 ${speed}：倒立跳過吊鉤的可行時機應夠多（${cleared}/${total}）`);
  }
});

test('模擬：沙暴噴柱（沙丘）——噴發時站著會死、跳過或走天花板可通過；預警階段可走過去', () => {
  // time = 0.65：玩家抵達時噴柱正處於噴發（相位 0.6–1.5 秒）
  const jumpLeads = { 500: 200, 640: 220, 780: 260 };
  for (const speed of SPEEDS) {
    const activeStand = simulate('geyser', speed, { lead: 150, seconds: 1.0, time: 0.65 });
    assert.equal(activeStand.mode, MODE.GAMEOVER, `速度 ${speed}：噴發時站在地面會撞到沙暴噴柱`);
    const ceiling = ceilingStay('geyser', speed, 180, { time: 0.65 });
    assert.equal(ceiling.mode, MODE.PLAYING, `速度 ${speed}：走天花板不受沙暴噴柱影響`);
    const jumped = groundJump('geyser', speed, jumpLeads[speed], { time: 0.65 });
    assert.equal(jumped.mode, MODE.PLAYING, `速度 ${speed}：抓好時機可跳過噴發中的沙暴噴柱`);
    // 預警／休眠：time = 2.2（相位約 0.2），直接走過去安全
    const calm = simulate('geyser', speed, { lead: 100, seconds: 0.6, time: 2.2 });
    assert.equal(calm.mode, MODE.PLAYING, `速度 ${speed}：預警階段可直接通過`);
  }
  // 雙沙暴噴柱：跳過或天花板
  const runLeads = { 500: 480, 640: 200, 780: 260 };
  for (const speed of SPEEDS) {
    assert.equal(simulate('geyserRun', speed, { lead: 150, seconds: 1.0, time: 0.65 }).mode, MODE.GAMEOVER, `速度 ${speed}：雙噴柱站著會撞到`);
    assert.equal(groundJump('geyserRun', speed, runLeads[speed], { time: 0.65 }).mode, MODE.PLAYING, `速度 ${speed}：可一口氣跳過兩根同相位的噴柱`);
    assert.equal(ceilingStay('geyserRun', speed, 220, { time: 0.65 }).mode, MODE.PLAYING, `速度 ${speed}：走天花板可通過雙噴柱`);
  }
});

test('模擬：滾木／雙滾木／倒木荊棘（森林）——站著或壓扁都會撞到；跳過或上天花板可通過', () => {
  const leads = { log: 160, logJam: 130, logVines: 180 };
  for (const id of ['log', 'logJam', 'logVines']) {
    for (const speed of SPEEDS) {
      assert.equal(simulate(id, speed, { lead: 160, seconds: 0.9 }).mode, MODE.GAMEOVER, `${id} @ ${speed}：站著會撞到`);
      assert.equal(flat(id, speed, 110).mode, MODE.GAMEOVER, `${id} @ ${speed}：壓扁也過不了`);
      const jumped = groundJump(id, speed, leads[id]);
      assert.equal(jumped.mode, MODE.PLAYING, `${id} @ ${speed}：抓好時機的完整跳躍可通過`);
      assert.equal(ceilingStay(id, speed, 170).mode, MODE.PLAYING, `${id} @ ${speed}：↑ 上天花板可安全通過`);
    }
  }
});

test('模擬：冰柱（雪原）——落地後擋住地面；跳過或留天花板可通過；雙冰柱要二段跳', () => {
  const icicleLeads = { 500: 250, 640: 300, 780: 380 };
  for (const speed of SPEEDS) {
    // 單冰柱：站在地面不跳會被落地的冰柱擋住；抓好 lead 的長按跳躍可過；倒立可過
    assert.equal(simulate('icicle', speed, { lead: 500, seconds: 1.8 }).mode, MODE.GAMEOVER, `速度 ${speed}：站在地面會被落地的冰柱擋住`);
    assert.equal(groundJump('icicle', speed, icicleLeads[speed], { seconds: 2.2 }).mode, MODE.PLAYING, `速度 ${speed}：跳過落地的冰柱可通過`);
    assert.equal(ceilingStay('icicle', speed, 500, { seconds: 1.8 }).mode, MODE.PLAYING, `速度 ${speed}：倒立時冰柱先掉落，可安全通過`);
    // 雙冰柱：站著會撞到；留天花板可過；地面用二段跳（起跳後 20 幀補跳）一口氣跳過
    assert.equal(simulate('iciclePair', speed, { lead: 500, seconds: 1.8 }).mode, MODE.GAMEOVER, `速度 ${speed}：雙冰柱站著會撞到`);
    assert.equal(ceilingStay('iciclePair', speed, 500, { seconds: 1.8 }).mode, MODE.PLAYING, `速度 ${speed}：雙冰柱留天花板可通過`);
    const doubled = simulate('iciclePair', speed, {
      lead: 300, seconds: 2.6,
      policy: (i) => ({ jumpHeld: true, jumpPressed: i === 0 || i === 20 }),
    });
    assert.equal(doubled.mode, MODE.PLAYING, `速度 ${speed}：雙冰柱可用二段跳一口氣跳過`);
  }
});

test('模擬：陷阱坑與沙丘裂刺（沙丘）——地面與天花板都有危險；各自跳開可通過', () => {
  for (const speed of SPEEDS) {
    // 陷阱坑
    assert.equal(simulate('trapPit', speed, { lead: 120, seconds: 0.9 }).mode, MODE.GAMEOVER, `陷阱坑 @ ${speed}：站在地面不跳會掉坑`);
    assert.equal(flat('trapPit', speed, 110).mode, MODE.GAMEOVER, `陷阱坑 @ ${speed}：壓扁也會掉坑`);
    assert.equal(ceilingStay('trapPit', speed, 150).mode, MODE.GAMEOVER, `陷阱坑 @ ${speed}：待在天花板會撞到尖刺`);
    assert.equal(groundJump('trapPit', speed, 160).mode, MODE.PLAYING, `陷阱坑 @ ${speed}：地面長按跳躍可越過`);
    assert.equal(timedJump('trapPit', speed, { lead: 200, lane: 'ceiling', gapTrigger: 100 }).mode, MODE.PLAYING, `陷阱坑 @ ${speed}：倒立抓時機跳開也可越過`);
    // 沙丘裂刺（地面＋天花板尖刺同位置）
    assert.equal(simulate('splitSpike', speed, { lead: 120, seconds: 0.9 }).mode, MODE.GAMEOVER, `沙丘裂刺 @ ${speed}：站著會撞到`);
    assert.equal(flat('splitSpike', speed, 110).mode, MODE.GAMEOVER, `沙丘裂刺 @ ${speed}：壓扁會撞到地面尖刺`);
    assert.equal(ceilingStay('splitSpike', speed, 150).mode, MODE.GAMEOVER, `沙丘裂刺 @ ${speed}：倒立不跳會撞到天花板尖刺`);
    assert.equal(groundJump('splitSpike', speed, 160).mode, MODE.PLAYING, `沙丘裂刺 @ ${speed}：地面跳躍可越過`);
    assert.equal(timedJump('splitSpike', speed, { lead: 150, lane: 'ceiling', gapTrigger: 100 }).mode, MODE.PLAYING, `沙丘裂刺 @ ${speed}：倒立跳躍可越過`);
  }
});

test('模擬：棧橋閘門（港灣）與冰壁夾層（雪原）——站著或壓扁都會撞到；↑ 天花板或抓好時機跳過可通過', () => {
  for (const speed of SPEEDS) {
    // 閘門
    assert.equal(simulate('gate', speed, { lead: 120, seconds: 0.9 }).mode, MODE.GAMEOVER, `閘門 @ ${speed}：站著會撞到`);
    assert.equal(flat('gate', speed, 110).mode, MODE.GAMEOVER, `閘門 @ ${speed}：壓扁躲得過低樑但躲不過尖刺`);
    assert.equal(ceilingStay('gate', speed, 150).mode, MODE.PLAYING, `閘門 @ ${speed}：↑ 上天花板可安全越過`);
    assert.equal(groundJump('gate', speed, 180).mode, MODE.PLAYING, `閘門 @ ${speed}：抓好時機跳過可通過`);
    // 夾層
    assert.equal(flat('squeeze', speed, 110).mode, MODE.PLAYING, `夾層 @ ${speed}：↓ 壓扁可穿過`);
    assert.equal(simulate('squeeze', speed, { lead: 120, seconds: 0.9 }).mode, MODE.GAMEOVER, `夾層 @ ${speed}：站立會撞到高樑`);
    assert.equal(ceilingStay('squeeze', speed, 140).mode, MODE.GAMEOVER, `夾層 @ ${speed}：倒立會撞到天花板尖刺`);
    assert.equal(timedJump('squeeze', speed, { lead: 150, lane: 'ceiling', gapTrigger: 100 }).mode, MODE.PLAYING, `夾層 @ ${speed}：倒立抓時機跳開可越過`);
  }
});

test('模擬：地圖環境陷阱（港灣輸送帶、雪原冰瀑）——只能 ↓ 壓扁或（輸送帶）↑ 天花板；跳躍與二段跳都過不去', () => {
  const doubleJump = (lead, seconds) => ({
    lead, seconds,
    policy: (i) => ({ jumpPressed: i === 0 || i === 24, jumpHeld: true }),
  });
  for (const speed of SPEEDS) {
    // 低空輸送帶：站著、單跳、二段跳都會撞到；↓ 壓扁與 ↑ 天花板可過
    assert.equal(simulate('gantry', speed, { lead: 420, seconds: 1.6 }).mode, MODE.GAMEOVER, `輸送帶 @ ${speed}：站著會撞到`);
    assert.equal(groundJump('gantry', speed, 300, { seconds: 2.2 }).mode, MODE.GAMEOVER, `輸送帶 @ ${speed}：單跳會撞到`);
    assert.equal(simulate('gantry', speed, doubleJump(300, 2.4)).mode, MODE.GAMEOVER, `輸送帶 @ ${speed}：二段跳也會撞到`);
    assert.equal(flat('gantry', speed, 420).mode, MODE.PLAYING, `輸送帶 @ ${speed}：↓ 壓扁可鑽過去`);
    assert.equal(ceilingStay('gantry', speed, 420, { seconds: 2.0 }).mode, MODE.PLAYING, `輸送帶 @ ${speed}：↑ 天花板可從上方通過`);
    // 冰瀑隧道：站著、倒立、單跳、二段跳都會撞到；↓ 壓扁可鑽過去
    assert.equal(simulate('icefall', speed, { lead: 420, seconds: 1.6 }).mode, MODE.GAMEOVER, `冰瀑 @ ${speed}：站著會撞到`);
    assert.equal(ceilingStay('icefall', speed, 420, { seconds: 1.6 }).mode, MODE.GAMEOVER, `冰瀑 @ ${speed}：倒立會撞到`);
    assert.equal(groundJump('icefall', speed, 300, { seconds: 2.2 }).mode, MODE.GAMEOVER, `冰瀑 @ ${speed}：單跳會撞到`);
    assert.equal(simulate('icefall', speed, doubleJump(300, 2.4)).mode, MODE.GAMEOVER, `冰瀑 @ ${speed}：二段跳也會撞到`);
    assert.equal(flat('icefall', speed, 420).mode, MODE.PLAYING, `冰瀑 @ ${speed}：↓ 壓扁可鑽過去`);
    // 先倒立、等冷卻結束後再按 ↓ 壓扁，也能鑽過去
    const drop = simulate('icefall', speed, {
      lead: 620, seconds: 2.6,
      policy: (i) => (i === 0 ? { upPressed: true } : (i === 40 ? { downPressed: true } : {})),
    });
    assert.equal(drop.mode, MODE.PLAYING, `冰瀑 @ ${speed}：先倒立、再按 ↓ 壓扁可通過`);
  }
});

test('模擬：沙塵暴只能 ↑ 倒立（跳躍也躲不過）、泥沼要跳過或走天花板', () => {
  const bogLeads = { 500: 110, 640: 150, 780: 190 };
  for (const speed of SPEEDS) {
    // 沙塵暴：站著、壓扁、單跳、二段跳都會被捲走；↑ 天花板倒立可安全通過並收集 5 枚天花板金幣
    assert.equal(simulate('sandstorm', speed, { lead: 420, seconds: 1.6 }).mode, MODE.GAMEOVER, `沙塵暴 @ ${speed}：站著會被捲走`);
    assert.equal(simulate('sandstorm', speed, { lead: 420, seconds: 1.6, policy: (i) => (i === 0 ? { downPressed: true } : {}) }).mode, MODE.GAMEOVER, `沙塵暴 @ ${speed}：壓扁也會被捲走`);
    assert.equal(groundJump('sandstorm', speed, 300, { seconds: 2.2 }).mode, MODE.GAMEOVER, `沙塵暴 @ ${speed}：單跳躲不過`);
    assert.equal(simulate('sandstorm', speed, {
      lead: 300, seconds: 2.4,
      policy: (i) => ({ jumpPressed: i === 0 || i === 24, jumpHeld: true }),
    }).mode, MODE.GAMEOVER, `沙塵暴 @ ${speed}：二段跳也躲不過`);
    const storm = ceilingStay('sandstorm', speed, 420, { seconds: 2.2 });
    assert.equal(storm.mode, MODE.PLAYING, `沙塵暴 @ ${speed}：↑ 天花板倒立可安全通過`);
    assert.equal(storm.coinCount, 5, `沙塵暴 @ ${speed}：倒立通過可收集 5 枚天花板金幣`);
    // 泥沼：站著、壓扁都會陷進去；長按跳躍可越過（3 種速度各有可行 lead）；↑ 天花板也可過
    assert.equal(simulate('bog', speed, { lead: 420, seconds: 1.6 }).mode, MODE.GAMEOVER, `泥沼 @ ${speed}：站著會陷進去`);
    assert.equal(simulate('bog', speed, { lead: 420, seconds: 1.6, policy: (i) => (i === 0 ? { downPressed: true } : {}) }).mode, MODE.GAMEOVER, `泥沼 @ ${speed}：壓扁也會陷進去`);
    assert.equal(groundJump('bog', speed, bogLeads[speed], { seconds: 2.2 }).mode, MODE.PLAYING, `泥沼 @ ${speed}：長按跳躍可越過`);
    assert.equal(ceilingStay('bog', speed, 420, { seconds: 2.2 }).mode, MODE.PLAYING, `泥沼 @ ${speed}：↑ 天花板可安全越過`);
  }
});

// 用實際物理模擬驗證「跳躍軌跡」是否能吃到圖樣的金幣弧線。
function simulateCoinArc(patternId, { speed, lane = 'ground', doubleJumpAt = null }) {
  const p = new Player();
  if (lane === 'ceiling') {
    p.update(DT, { upPressed: true }); // 先翻上天花板
    for (let i = 0; i < 40; i++) p.update(DT, {});
  }
  const playerCenter = PLAYER.x + PLAYER.width / 2;
  const tApex = -PLAYER.jumpVelocity / PLAYER.gravity; // 單跳 0.381s 到達最高點
  const doubleApex = -PLAYER.doubleJumpVelocity / PLAYER.gravity;
  const T = doubleJumpAt === null ? tApex : doubleJumpAt + doubleApex;

  const template = PATTERNS[patternId].build(0);
  const relXs = template.coins.map((c) => c.x);
  const centerRel = (Math.min(...relXs) + Math.max(...relXs)) / 2;
  const coins = template.coins.map((c) => ({
    x: playerCenter + speed * T + (c.x - centerRel),
    y: c.y,
  }));

  const collected = new Set();
  const doubleStep = doubleJumpAt === null ? -1 : Math.round(doubleJumpAt / DT);
  for (let i = 0; i < 220 && collected.size < coins.length; i++) {
    const controls = { jumpHeld: true };
    if (i === 0) controls.jumpPressed = true;
    if (i === doubleStep) controls.jumpPressed = true;
    p.update(DT, controls);
    for (let k = 0; k < coins.length; k++) {
      const coin = coins[k];
      coin.x -= speed * DT;
      const pb = p.hitbox;
      const r = 12;
      if (
        pb.x < coin.x + r &&
        pb.x + pb.w > coin.x - r &&
        pb.y < coin.y + r &&
        pb.y + pb.h > coin.y - r
      ) {
        collected.add(k);
      }
    }
  }
  return collected.size;
}

test('金幣弧線：地面弧線的 5 枚金幣都在地面跳躍軌跡內（尖刺、坑洞、滾木、噴柱、冰柱系列）', () => {
  const ids = ['spike', 'doubleSpike', 'tripleSpike', 'pit', 'trapPit', 'splitSpike', 'log', 'logJam', 'logVines', 'geyser', 'geyserRun', 'icicle', 'iciclePair', 'bog'];
  for (const id of ids) {
    for (const speed of [SPEED.base, 640, SPEED.max]) {
      const got = simulateCoinArc(id, { speed });
      assert.equal(got, 5, `${id} @ ${speed}px/s 應可收集 5 枚，實際 ${got}`);
    }
  }
});

test('金幣弧線：天花板弧線的 5 枚金幣都在倒立跳躍軌跡內（吊鉤尖刺、擺盪吊鉤、樹冠缺口）', () => {
  const ids = ['ceilingSpike', 'doubleCeilingSpike', 'swingHook', 'ceilingPit'];
  for (const id of ids) {
    for (const speed of [SPEED.base, 640, SPEED.max]) {
      const got = simulateCoinArc(id, { speed, lane: 'ceiling' });
      assert.equal(got, 5, `${id}（倒立）@ ${speed}px/s 應可收集 5 枚，實際 ${got}`);
    }
  }
});

test('金幣弧線：貨櫃高牆上方的金幣需要二段跳才吃得到（不同時機皆可）', () => {
  for (const speed of [SPEED.base, 640, SPEED.max]) {
    for (const doubleJumpAt of [0.2, 0.32, 0.4]) {
      const got = simulateCoinArc('wall', { speed, doubleJumpAt });
      assert.equal(got, 5, `wall @ ${speed}px/s、二段跳時機 ${doubleJumpAt}s 應可收集 5 枚，實際 ${got}`);
    }
  }
});
