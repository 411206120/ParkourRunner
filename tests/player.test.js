import test from 'node:test';
import assert from 'node:assert/strict';
import { CEILING_Y, GROUND_Y, PLAYER, POWERUP } from '../src/config.js';
import { Player } from '../src/game/player.js';

const DT = 1 / 120;

function run(player, seconds, controls = {}, onEvents = () => {}) {
  const steps = Math.round(seconds / DT);
  for (let i = 0; i < steps; i++) {
    const ev = player.update(DT, typeof controls === 'function' ? controls(i) : controls);
    onEvents(ev, i);
  }
}

function simulateJump({ hold = true, cutAfter = null } = {}) {
  const p = new Player();
  let maxHeight = 0;
  let landed = false;
  let events = [];
  const total = 150; // 1.25 秒
  for (let i = 0; i < total; i++) {
    const held = hold && (cutAfter === null || i < cutAfter);
    const ev = p.update(DT, i === 0 ? { jumpPressed: true, jumpHeld: held } : { jumpHeld: held });
    events = events.concat(ev);
    maxHeight = Math.max(maxHeight, p.heightAboveGround);
    if (ev.includes('land')) {
      landed = true;
      break;
    }
  }
  return { p, maxHeight, landed, events };
}

// 在天花板模擬「往地板方向跳開再被吸回天花板」的位移
function simulateCeilingJump({ hold = true, doubleAt = null } = {}) {
  const p = new Player();
  p.update(DT, { upPressed: true });
  p.update(DT, {}); // 等冷卻不影響跳躍
  let maxAway = 0;
  let reattached = false;
  const events = [];
  const total = 260;
  for (let i = 0; i < total; i++) {
    let controls = { jumpHeld: hold };
    if (i === 0 && p.onGround) controls.jumpPressed = true;
    if (doubleAt !== null && i === doubleAt) controls.jumpPressed = true;
    events.push(...p.update(DT, controls));
    maxAway = Math.max(maxAway, p.y - CEILING_Y);
    if (i > 2 && p.onGround) {
      reattached = true;
      break;
    }
  }
  return { p, maxAway, reattached, events };
}

test('初始狀態：站在地面、無護盾、存活、未壓扁', () => {
  const p = new Player();
  assert.equal(p.x, PLAYER.x);
  assert.equal(p.lane, 'ground');
  assert.equal(p.flat, false);
  assert.equal(p.y, GROUND_Y);
  assert.equal(p.onGround, true);
  assert.equal(p.alive, true);
  assert.equal(p.shield, false);
  assert.equal(p.height, PLAYER.height);
  assert.equal(p.hitbox.y, GROUND_Y - PLAYER.height + 4);
});

test('完整跳躍：會離地、達到預期高度、最後落地', () => {
  const { p, maxHeight, landed, events } = simulateJump({ hold: true });
  const theoretical = Player.maxJumpHeight();
  assert.ok(events.includes('jump'));
  assert.ok(landed, '1.25 秒內應落地');
  assert.equal(p.onGround, true);
  assert.equal(p.y, GROUND_Y);
  assert.ok(maxHeight > theoretical * 0.93 && maxHeight < theoretical * 1.02, `跳躍高度 ${maxHeight.toFixed(1)} 應接近理論值 ${theoretical.toFixed(1)}`);
});

test('短按跳躍高度明顯小於長按（可變跳躍高度）', () => {
  const full = simulateJump({ hold: true });
  const short = simulateJump({ hold: false });
  assert.ok(short.maxHeight < 60, `短按高度 ${short.maxHeight.toFixed(1)} 應小於 60`);
  assert.ok(short.maxHeight < full.maxHeight * 0.35);
});

test('放開跳躍鍵會截斷上升速度', () => {
  const full = simulateJump({ hold: true });
  const cut = simulateJump({ hold: true, cutAfter: 10 });
  assert.ok(cut.maxHeight < full.maxHeight);
  assert.ok(cut.maxHeight > 33, '已跳一小段才放開，仍應有一定高度');
});

test('二段跳：空中可再跳一次，第三次按鍵無效', () => {
  const p = new Player();
  const allEvents = [];
  const press = (pressed) => {
    const ev = p.update(DT, { jumpPressed: pressed, jumpHeld: true });
    allEvents.push(...ev);
    return ev;
  };
  press(true);
  for (let i = 0; i < 18; i++) press(false);
  const second = press(true);
  assert.ok(second.includes('doubleJump'), '第二次按下應觸發二段跳');
  for (let i = 0; i < 6; i++) press(false);
  const jumpsBefore = p.jumpsUsed;
  const third = press(true);
  assert.ok(!third.includes('doubleJump') && !third.includes('jump'));
  assert.equal(p.jumpsUsed, jumpsBefore, '跳躍次數不應超過 2');
  assert.equal(p.jumpsUsed, 2);
});

test('二段跳高度 > 單次跳躍高度，且兩者隨時間回到地面', () => {
  const p = new Player();
  let maxHeight = 0;
  for (let i = 0; i < 260; i++) {
    const controls = { jumpHeld: true };
    if (i === 0) controls.jumpPressed = true;
    if (i === 36) controls.jumpPressed = true; // 0.3 秒後二段跳
    p.update(DT, controls);
    maxHeight = Math.max(maxHeight, p.heightAboveGround);
    if (i > 36 && p.onGround) break;
  }
  assert.equal(p.onGround, true);
  assert.ok(maxHeight > Player.maxJumpHeight() + 100, `二段跳高度 ${maxHeight.toFixed(1)} 應明顯高於單跳`);
  assert.equal(p.jumpsUsed, 0, '落地後跳躍次數重置');
});

test('↓ 壓扁：高度降為 30px、會持續壓扁、冷卻中重複按無效', () => {
  const p = new Player();
  const ev = p.update(DT, { downPressed: true });
  assert.ok(ev.includes('flatten'));
  assert.equal(p.flat, true);
  assert.equal(p.height, PLAYER.flatHeight);
  assert.equal(p.lane, 'ground');
  assert.equal(p.hitbox.y, GROUND_Y - PLAYER.flatHeight + 4);
  assert.ok(p.flipCooldown > 0.2);

  run(p, 1.0);
  assert.equal(p.flat, true, '壓扁會持續，不會自動起身');
  assert.equal(p.height, PLAYER.flatHeight);

  // 冷卻結束後再按 ↓：已經壓扁，不會再觸發事件
  const again = p.update(DT, { downPressed: true });
  assert.ok(!again.includes('flatten'));
  assert.equal(p.flat, true);
});

test('壓扁狀態按 Space：站起來跳躍，落地後為站立姿態', () => {
  const p = new Player();
  p.update(DT, { downPressed: true });
  assert.equal(p.flat, true);
  run(p, 0.25);
  const ev = p.update(DT, { jumpPressed: true, jumpHeld: true });
  assert.ok(ev.includes('jump'));
  assert.equal(p.flat, false);
  assert.equal(p.lane, 'ground');
  assert.equal(p.height, PLAYER.height);
  assert.ok(p.heightAboveGround > 0);
  run(p, 1.0, { jumpHeld: true });
  assert.equal(p.onGround, true);
  assert.equal(p.flat, false, '落地後維持站立');
});

test('↑ 上天花板：變成倒立、腳底貼在天花板、身體往下懸掛', () => {
  const p = new Player();
  const ev = p.update(DT, { upPressed: true });
  assert.ok(ev.includes('flipCeiling'));
  assert.equal(p.lane, 'ceiling');
  assert.equal(p.flat, false);
  assert.equal(p.y, CEILING_Y);
  assert.equal(p.onGround, true);
  assert.equal(p.height, PLAYER.height);
  assert.equal(p.hitbox.y, CEILING_Y + 4);
  assert.equal(p.hitbox.y + p.hitbox.h, CEILING_Y + PLAYER.height);
  assert.ok(p.flipCooldown > 0.2);
  // 已在天花板貼著時再按 ↑ 不會重複觸發
  run(p, 0.3);
  const again = p.update(DT, { upPressed: true });
  assert.ok(!again.includes('flipCeiling'));
  assert.equal(p.lane, 'ceiling');
});

test('天花板跳躍：往地板方向彈開、最高位移約 212px、最後被吸回天花板', () => {
  const { p, maxAway, reattached, events } = simulateCeilingJump({ hold: true });
  const theoretical = Player.maxJumpHeight();
  assert.ok(events.includes('jump'));
  assert.ok(events.includes('land'));
  assert.ok(reattached, '應重新吸附回天花板');
  assert.equal(p.onGround, true);
  assert.equal(p.y, CEILING_Y);
  assert.equal(p.lane, 'ceiling');
  assert.ok(maxAway > theoretical * 0.93 && maxAway < theoretical * 1.02, `天花板跳躍位移 ${maxAway.toFixed(1)} 應接近 ${theoretical.toFixed(1)}`);
});

test('天花板短按跳躍：位移明顯小於長按', () => {
  const full = simulateCeilingJump({ hold: true });
  const short = simulateCeilingJump({ hold: false });
  assert.ok(short.maxAway < 60, `天花板短按位移 ${short.maxAway.toFixed(1)} 應小於 60`);
  assert.ok(short.maxAway < full.maxAway * 0.35);
});

test('天花板二段跳：可再往地板方向彈一次，最高位移明顯增加', () => {
  const { p, maxAway, reattached } = simulateCeilingJump({ hold: true, doubleAt: 36 });
  assert.ok(reattached);
  assert.equal(p.lane, 'ceiling');
  assert.equal(p.onGround, true);
  assert.ok(maxAway > Player.maxJumpHeight() + 100, `天花板二段跳位移 ${maxAway.toFixed(1)} 應 > 312`);
});

test('天花板跳躍中按 ↑：可直接吸附回天花板（冷卻結束後）', () => {
  const p = new Player();
  p.update(DT, { upPressed: true });
  run(p, 0.3); // 等 0.22 秒冷卻
  p.update(DT, { jumpPressed: true, jumpHeld: true });
  run(p, 0.15, { jumpHeld: true });
  assert.equal(p.onGround, false);
  assert.ok(p.y > CEILING_Y + 50);
  const ev = p.update(DT, { upPressed: true, jumpHeld: true });
  assert.ok(ev.includes('flipCeiling'));
  assert.equal(p.onGround, true);
  assert.equal(p.y, CEILING_Y);
  assert.equal(p.jumpsUsed, 0);
});

test('在天花板按 ↓：回到地面並壓扁', () => {
  const p = new Player();
  p.update(DT, { upPressed: true });
  run(p, 0.3);
  const ev = p.update(DT, { downPressed: true });
  assert.ok(ev.includes('flatten'));
  assert.equal(p.lane, 'ground');
  assert.equal(p.flat, true);
  assert.equal(p.y, GROUND_Y);
  assert.equal(p.onGround, true);
  assert.equal(p.height, PLAYER.flatHeight);
});

test('地面跳躍中按 ↑ 可直接翻上天花板；空中按 ↓ 可直接落地壓扁', () => {
  const p = new Player();
  p.update(DT, { jumpPressed: true, jumpHeld: true });
  run(p, 0.1, { jumpHeld: true });
  assert.equal(p.onGround, false);
  const ev = p.update(DT, { upPressed: true, jumpHeld: true });
  assert.ok(ev.includes('flipCeiling'));
  assert.equal(p.lane, 'ceiling');
  assert.equal(p.onGround, true);

  const q = new Player();
  q.update(DT, { jumpPressed: true, jumpHeld: true });
  run(q, 0.1, { jumpHeld: true });
  const ev2 = q.update(DT, { downPressed: true, jumpHeld: true });
  assert.ok(ev2.includes('flatten'));
  assert.equal(q.lane, 'ground');
  assert.equal(q.flat, true);
  assert.equal(q.onGround, true);
});

test('↑／↓ 切換共用冷卻：冷卻期間按另一個方向無效，冷卻結束後才生效', () => {
  const p = new Player();
  p.update(DT, { upPressed: true });
  assert.equal(p.lane, 'ceiling');
  const blocked = p.update(DT, { downPressed: true });
  assert.ok(!blocked.includes('flatten'), '冷卻中按 ↓ 應無效');
  assert.equal(p.lane, 'ceiling');

  run(p, PLAYER.flipCooldown + 0.02);
  const ok = p.update(DT, { downPressed: true });
  assert.ok(ok.includes('flatten'));
  assert.equal(p.lane, 'ground');
  assert.equal(p.flat, true);

  const blockedUp = p.update(DT, { upPressed: true });
  assert.ok(!blockedUp.includes('flipCeiling'), '剛壓扁後冷卻中按 ↑ 應無效');
  assert.equal(p.lane, 'ground');
  run(p, PLAYER.flipCooldown + 0.02);
  const okUp = p.update(DT, { upPressed: true });
  assert.ok(okUp.includes('flipCeiling'));
  assert.equal(p.lane, 'ceiling');
});

test('跳躍緩衝：落地前一刻按下跳躍，落地後會自動起跳', () => {
  const p = new Player();
  p.y = GROUND_Y - 10;
  p.onGround = false;
  p.coyote = 0;
  p.jumpsUsed = 2;
  p.vy = 0;
  let pressed = false;
  let jumpedAfterLanding = false;
  let landed = false;
  for (let i = 0; i < 60; i++) {
    const controls = { jumpHeld: true };
    if (!pressed && i === 0) {
      controls.jumpPressed = true;
      pressed = true;
    }
    const ev = p.update(DT, controls);
    if (ev.includes('land')) landed = true;
    if (landed && ev.includes('jump')) {
      jumpedAfterLanding = true;
      break;
    }
  }
  assert.equal(landed, true);
  assert.equal(jumpedAfterLanding, true);
});

test('護盾：第一次撞擊破盾並短暫無敵，之後才會死亡；無敵星期間免疫', () => {
  const p = new Player();
  p.shield = true;
  assert.equal(p.takeHit(), 'shieldBreak');
  assert.equal(p.shield, false);
  assert.equal(p.alive, true);
  assert.ok(p.invincible > 0);
  assert.equal(p.takeHit(), 'ignored', '無敵時間內不再受傷');

  run(p, PLAYER.invincibleTime + 0.05);
  assert.equal(p.invincible, 0);
  p.star = 1;
  assert.equal(p.takeHit(), 'ignored', '無敵星期間不受傷');
  p.star = 0;
  assert.equal(p.takeHit(), 'dead');
  assert.equal(p.alive, false);
});

test('計時型道具：磁鐵、無敵星、沙漏、彈簧鞋、雙倍金幣、衝刺暴走的剩餘時間會隨更新遞減，且不會小於 0', () => {
  const p = new Player();
  p.magnet = 7;
  p.star = 6;
  p.slow = 6;
  p.spring = 8;
  p.double = 8;
  p.dash = 4;
  run(p, 1.5);
  assert.ok(Math.abs(p.magnet - 5.5) < 0.05);
  assert.ok(Math.abs(p.star - 4.5) < 0.05);
  assert.ok(Math.abs(p.slow - 4.5) < 0.05);
  assert.ok(Math.abs(p.spring - 6.5) < 0.05);
  assert.ok(Math.abs(p.double - 6.5) < 0.05);
  assert.ok(Math.abs(p.dash - 2.5) < 0.05);
  run(p, 3.0); // 共 4.5 秒：無敵星剩 1.5、沙漏剩 1.5、衝刺暴走剩 -已歸零、磁鐵 2.5、彈簧鞋與雙倍金幣 3.5
  assert.ok(Math.abs(p.star - 1.5) < 0.05);
  assert.ok(Math.abs(p.slow - 1.5) < 0.05);
  assert.equal(p.dash, 0);
  run(p, 2.0); // 共 6.5 秒：無敵星／沙漏歸零，磁鐵剩 0.5、彈簧鞋與雙倍金幣剩 1.5
  assert.equal(p.star, 0);
  assert.equal(p.slow, 0);
  assert.equal(p.dash, 0);
  assert.ok(Math.abs(p.magnet - 0.5) < 0.05);
  assert.ok(Math.abs(p.spring - 1.5) < 0.05);
  assert.ok(Math.abs(p.double - 1.5) < 0.05);
  run(p, 2.0); // 共 8.5 秒：全部歸零
  assert.equal(p.magnet, 0);
  assert.equal(p.star, 0);
  assert.equal(p.slow, 0);
  assert.equal(p.spring, 0);
  assert.equal(p.double, 0);
  assert.equal(p.dash, 0);
  assert.equal(p.alive, true);
  p.magnet = 3;
  p.star = 2;
  p.slow = 1;
  p.spring = 4;
  p.double = 4;
  p.dash = 4;
  p.reset();
  assert.equal(p.magnet, 0);
  assert.equal(p.star, 0);
  assert.equal(p.slow, 0);
  assert.equal(p.spring, 0);
  assert.equal(p.double, 0);
  assert.equal(p.dash, 0);
  assert.equal(p.lane, 'ground');
  assert.equal(p.flat, false);
});

test('衝刺暴走：期間 takeHit() 回傳 ignored（無敵），效果結束後恢復正常受傷判定', () => {
  const p = new Player();
  p.dash = 1;
  assert.equal(p.takeHit(), 'ignored');
  assert.equal(p.alive, true);
  run(p, 1.1);
  assert.equal(p.dash, 0);
  assert.equal(p.takeHit(), 'dead');
  assert.equal(p.alive, false);
});

test('不死鳥之羽：致命一擊時消耗羽毛原地重生並獲得 1.6 秒無敵；護盾優先於羽毛；重生後再受擊才會死', () => {
  const p = new Player();
  assert.equal(p.feather, false, '預設沒有不死鳥之羽');
  p.feather = true;
  p.shield = true;
  assert.equal(p.takeHit(), 'shieldBreak');
  assert.equal(p.shield, false);
  assert.equal(p.feather, true, '護盾先擋一次，羽毛保留');
  p.invincible = 0;
  assert.equal(p.takeHit(), 'phoenix');
  assert.equal(p.alive, true);
  assert.equal(p.feather, false, '羽毛被消耗');
  assert.ok(Math.abs(p.invincible - POWERUP.feather.invincible) < 1e-9, '重生後無敵 1.6 秒');
  assert.equal(p.takeHit(), 'ignored', '重生無敵期間不再受傷');
  run(p, POWERUP.feather.invincible + 0.05);
  assert.equal(p.invincible, 0);
  assert.equal(p.takeHit(), 'dead');
  assert.equal(p.alive, false);
  p.reset();
  assert.equal(p.feather, false, 'reset 會清掉羽毛');
});

test('彈簧鞋：生效時可三段跳（空中多一次跳躍），第四次無效；效果結束後恢復二段跳', () => {
  const p = new Player();
  p.spring = 8;
  let ev = p.update(DT, { jumpPressed: true, jumpHeld: true });
  assert.ok(ev.includes('jump'), '地面起跳');
  assert.equal(p.jumpsUsed, 1);
  run(p, 0.3, { jumpHeld: true });
  ev = p.update(DT, { jumpPressed: true, jumpHeld: true });
  assert.ok(ev.includes('doubleJump'), '第一次空中跳（二段跳）');
  assert.equal(p.jumpsUsed, 2);
  run(p, 0.3, { jumpHeld: true });
  ev = p.update(DT, { jumpPressed: true, jumpHeld: true });
  assert.ok(ev.includes('doubleJump'), '彈簧鞋應允許第二次空中跳（三段跳）');
  assert.equal(p.jumpsUsed, 3);
  run(p, 0.15, { jumpHeld: true });
  ev = p.update(DT, { jumpPressed: true, jumpHeld: true });
  assert.ok(!ev.includes('doubleJump'), '第三次空中跳之後再按無效');
  assert.equal(p.jumpsUsed, 3);
  run(p, 2.5);
  assert.equal(p.onGround, true, '落地後回到地面');
  assert.equal(p.jumpsUsed, 0, '落地後跳躍次數重置');

  // 沒有彈簧鞋（或效果結束）時，空中只能再跳一次
  const q = new Player();
  q.spring = 0.05;
  q.update(DT, { jumpPressed: true, jumpHeld: true });
  run(q, 0.3, { jumpHeld: true });
  assert.equal(q.spring, 0, '彈簧鞋效果已結束');
  ev = q.update(DT, { jumpPressed: true, jumpHeld: true });
  assert.ok(ev.includes('doubleJump'));
  assert.equal(q.jumpsUsed, 2);
  run(q, 0.2, { jumpHeld: true });
  ev = q.update(DT, { jumpPressed: true, jumpHeld: true });
  assert.ok(!ev.includes('doubleJump'), '效果結束後不能再三段跳');
});
