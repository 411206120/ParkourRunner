import { BAIT, CEILING_Y, CHEST, COIN, COIN_RAIN, DIFFICULTY, FEVER, GRAZE, GROUND_Y, HAZARD, OBSTACLE, PLAYER, POWERUP, RANKS, REVIVE, SCORING, SPEED, TALENT, TUNNEL, VIEW, ZONE } from '../config.js';
import { aabbOverlap, clamp, randRange } from '../core/math.js';
import { Player } from './player.js';
import { Spawner } from './spawner.js';
import { zoneIndexAt, zoneLevelAt } from './zones.js';

export const MODE = Object.freeze({
  MENU: 'menu',
  PLAYING: 'playing',
  PAUSED: 'paused',
  GAMEOVER: 'gameover',
});

const MAX_DT = 1 / 30; // 單幀最大模擬時間，避免切換分頁後瞬間穿牆
const OFFSCREEN_MARGIN = 90;

// 第十版：依分數給予 S／A／B／C／D 評價
export function rankFor(score) {
  for (const r of RANKS) {
    if (score >= r.min) return { letter: r.letter, title: r.title, min: r.min };
  }
  const last = RANKS[RANKS.length - 1];
  return { letter: last.letter, title: last.title, min: last.min };
}

// 遊戲世界：純模擬邏輯（不碰 DOM / Canvas / 音效），可完整單元測試。
export class World {
  constructor({ rng = Math.random } = {}) {
    this.rng = rng;
    this.spawner = new Spawner(rng);
    // 商店永久升級（由 main.js 依存檔呼叫 setUpgrades；這裡給預設值，不隨每局重置）
    this.upgrades = { startShield: false, magnetBonus: 0, feverBonus: 0 };
    this.skin = 'default'; // 第十一版：目前穿著的時裝（只影響外觀，不隨每局重置）
    // 第十二版：天賦等級（由 main.js 依存檔呼叫 setTalents；只增加能力與容錯，不隨每局重置）
    this.talents = { greed: 0, wealth: 0, combo: 0, fever: 0, luck: 0, haggle: 0 };
    this.setup();
  }

  // 第十二版：套用天賦（每項 0..TALENT.maxLevel）；幸運星同時調整 Spawner 的道具間隔倍率
  setTalents(partial = {}) {
    for (const id of TALENT.ids) {
      const has = partial && partial[id] !== undefined;
      const raw = Number(has ? partial[id] : this.talents[id]);
      this.talents[id] = Math.max(0, Math.min(TALENT.maxLevel, Math.floor(Number.isFinite(raw) ? raw : 0)));
    }
    const scale = Math.max(0.2, 1 - TALENT.luckPerLevel * this.talents.luck);
    this.spawner.setPowerupScale(scale);
    return this.talents;
  }

  // 套用商店升級：開局護盾、磁鐵 +3 秒、金幣狂熱 +2 秒
  setUpgrades(partial = {}) {
    if (typeof partial.startShield === 'boolean') this.upgrades.startShield = partial.startShield;
    if (partial.magnetBonus !== undefined) {
      this.upgrades.magnetBonus = Math.max(0, Math.min(10, Number(partial.magnetBonus) || 0));
    }
    if (partial.feverBonus !== undefined) {
      this.upgrades.feverBonus = Math.max(0, Math.min(10, Number(partial.feverBonus) || 0));
    }
    return this.upgrades;
  }

  // 第十一版：套用時裝（由 main.js 依存檔呼叫；unknown id 由 Renderer 退回預設）
  setSkin(id) {
    this.skin = typeof id === 'string' && id ? id : 'default';
    return this.skin;
  }

  setup() {
    this.player = new Player();
    this.spawner.reset();
    this.obstacles = [];
    this.coins = [];
    this.powerups = [];
    this.chests = []; // 第十版：寶箱
    this.tunnels = []; // 第十版：地道口（地面地道／天花板地道）
    this.tunnel = null; // 第十版：正在騎乘的寶藏地道（{ scroll, lane, exitDistance }）
    this.time = 0;
    this.distance = 0;
    this.coinCount = 0;
    this.speed = SPEED.base; // 名目速度（依距離成長）
    this.effectiveSpeed = SPEED.base; // 實際捲動速度（沙漏生效時較慢）
    this.difficulty = 0;
    this.bonusScore = 0; // 連擊獎勵 + 無敵星粉碎加分
    this.combo = 0; // 目前連續收集金幣數
    this.comboTimer = 0;
    this.maxCombo = 0;
    this.shieldBreaks = 0;
    this.smashed = 0;
    this.fever = 0; // 連擊狂熱剩餘秒數（> 0 時每枚金幣再 ×2，可與雙倍金幣疊加）
    this.nextFeverAt = FEVER.threshold; // 下次觸發狂熱的連擊數（每跨過 20 的倍數觸發）
    this.fevers = 0; // 本局觸發狂熱次數
    this.grazes = 0; // 本局極限閃避次數
    this.revives = 0; // 本局已花金幣復活次數（最多 REVIVE.costs.length 次）
    this.phoenixSaves = 0; // 本局不死鳥之羽自動重生次數
    this.baitCoins = 0; // 第十版：本局吃到的誘惑金幣數
    this.chestsOpened = 0; // 第十版：本局打開的寶箱數
    this.tunnelsDone = 0; // 第十版：本局完成（進出）的寶藏地道次數
    this.coinRains = 0; // 第十版：本局金幣雨事件次數
    this.rainCooldown = COIN_RAIN.firstDelay; // 距離下一場金幣雨還剩多少 px
    this.rainTimeLeft = 0; // 金幣雨剩餘秒數
    this.rainSpawnT = 0; // 下一批金幣雨金幣的倒數
    this.zoneLevel = 0; // 已解鎖的區域層級（0,1,2,...，用來決定新圖樣與道具）
    this.zoneIndex = 0; // 目前顯示的區域（0..5 循環）
    this.mode = MODE.MENU;
    return this;
  }

  reset() {
    this.setup();
    return this;
  }

  start() {
    this.setup();
    this.mode = MODE.PLAYING;
    if (this.upgrades.startShield) this.player.shield = true; // 商店升級：開局護盾
    return this;
  }

  // 花金幣復活：由 main.js 在扣款成功後呼叫；恢復存活、給予短暫無敵並繼續同一局。
  revive() {
    if (this.mode !== MODE.GAMEOVER || this.revives >= REVIVE.costs.length) return false;
    this.player.alive = true;
    this.player.invincible = Math.max(this.player.invincible, REVIVE.invincible);
    this.revives += 1;
    this.mode = MODE.PLAYING;
    return true;
  }

  pause() {
    if (this.mode === MODE.PLAYING) this.mode = MODE.PAUSED;
    return this.mode;
  }

  resume() {
    if (this.mode === MODE.PAUSED) this.mode = MODE.PLAYING;
    return this.mode;
  }

  get meters() {
    return Math.floor(this.distance / SCORING.distanceDivisor);
  }

  get score() {
    // 第十二版：天賦「點石成金」讓每枚金幣額外 +2 分／級（Lv.5 時每枚 20 分）
    const coinValue = SCORING.coinValue + TALENT.wealthPerLevel * this.talents.wealth;
    return this.meters + this.coinCount * coinValue + this.bonusScore;
  }

  get speedKmh() {
    return Math.round(this.effectiveSpeed * 0.36);
  }

  // 受到致命一擊時的統一處理（障礙物與地形危害共用）：
  // - Player.takeHit() 會依序處理：無敵 → 破盾（|invincibleTime）→ 不死鳥之羽（原地重生、1.6 秒無敵）→ 死亡。
  // - 回傳 'ignored' | 'shieldBreak' | 'phoenix' | 'dead'。
  _resolveHit(events, x, y) {
    const result = this.player.takeHit();
    if (result === 'shieldBreak') {
      this.shieldBreaks += 1;
      events.push({ type: 'shieldBreak', x, y });
    } else if (result === 'phoenix') {
      this.phoenixSaves += 1;
      events.push({ type: 'phoenix', x, y });
    } else if (result === 'dead') {
      events.push({ type: 'hit', x, y });
      events.push({ type: 'gameover' });
      this.mode = MODE.GAMEOVER;
    }
    return result;
  }

  // 第九版：極端地形區（第五區熔岩火山＝地面岩漿；第六區雷電雲海＝天花板帶電）
  // 回傳 'lava' | 'storm' | null。
  // - 熔岩火山：在地面車道且腳底貼近地面（站著、壓扁、落地，離地 < HAZARD.lavaMargin）時碰到岩漿；
  //   跳起來（離地）或翻上天花板就安全。
  // - 雷電雲海：只要待在頭頂車道（lane === 'ceiling'，含倒立跳躍）就會觸電；按 ↓ 回到地面（含壓扁）就安全。
  // - 進入該區後的前 HAZARD.onset px 是緩衝區，不判定；無敵星／衝刺暴走／無敵時間內也免疫。
  _zoneHazard() {
    const zone = this.zoneIndex;
    if (zone !== HAZARD.lavaZone && zone !== HAZARD.stormZone) return null;
    if (this.distance % ZONE.length < HAZARD.onset) return null;
    const p = this.player;
    if (zone === HAZARD.lavaZone) {
      return p.lane === 'ground' && p.y >= GROUND_Y - HAZARD.lavaMargin ? 'lava' : null;
    }
    return p.lane === 'ceiling' ? 'storm' : null;
  }

  // 某個障礙物是否碰到玩家（坑洞看所在車道與是否貼地；其他用內縮後的 AABB）
  _hitsPlayer(o, pb) {
    if (o.type === 'pit' || o.type === 'bog') {
      // 流沙坑／林間泥沼：只有在地面車道且雙腳接近地面時才判定
      if (this.player.lane !== 'ground' || this.player.y < GROUND_Y - 6) return false;
      return pb.x + pb.w > o.x + 6 && pb.x < o.x + o.w - 6;
    }
    if (o.type === 'ceilingPit') {
      // 天花板缺口：只有在天花板車道且身體貼著天花板時才判定
      if (this.player.lane !== 'ceiling' || this.player.y > CEILING_Y + 6) return false;
      return pb.x + pb.w > o.x + 6 && pb.x < o.x + o.w - 6;
    }
    if (o.type === 'geyser' && !o.active) return false; // 沙暴噴柱休眠時無害
    const box = { x: o.x + 3, y: o.y + 3, w: o.w - 6, h: o.h - 6 };
    return aabbOverlap(pb, box);
  }

  // 動態障礙每幀更新（在物件捲動之後、碰撞判定之前呼叫）：
  // - swing  ：依時間左右擺盪（x = 錨點 + amp × sin(2πt/period + phase)）
  // - geyser ：依時間循環「預警 → 噴發 → 休眠」，噴發時才有碰撞
  // - icicle ：玩家接近時從天花板掉落、插在地面，停留一小段時間後碎裂（dead）
  _updateObstacles(dt) {
    const icicleSpec = OBSTACLE.icicle;
    // 冰柱：玩家接近第一根時，同一組（dropGroup，例如雙冰柱）一起掉落
    const triggerX = this.player.x + PLAYER.width + this.effectiveSpeed * icicleSpec.triggerTime + 12;
    const dropGroups = new Set();
    let anyDrop = false;
    for (const o of this.obstacles) {
      if (o.type !== 'icicle' || o.state !== 'hang') continue;
      if (o.x <= triggerX) {
        anyDrop = true;
        if (o.dropGroup) dropGroups.add(o.dropGroup);
      }
    }
    for (const o of this.obstacles) {
      if (o.type === 'swing') {
        const offset = o.amp * Math.sin((Math.PI * 2 * this.time) / o.period + (o.phase || 0));
        o.x = o.anchorCx - o.w / 2 + offset;
      } else if (o.type === 'geyser') {
        const period = o.period;
        const t = (((this.time + (o.phase || 0)) % period) + period) % period;
        o.phaseT = t;
        o.warning = t < o.warn;
        o.active = t >= o.warn && t < o.warn + o.activeTime;
      } else if (o.type === 'icicle') {
        if (o.state === 'hang') {
          const inGroup = o.dropGroup && dropGroups.has(o.dropGroup);
          if ((anyDrop && o.x <= triggerX) || inGroup) {
            o.state = 'fall';
            o.vy = o.fallVy ?? icicleSpec.fallVy;
          }
        } else if (o.state === 'fall') {
          o.vy += (o.gravity ?? icicleSpec.gravity) * dt;
          o.y += o.vy * dt;
          if (o.y >= o.landY) {
            o.y = o.landY;
            o.vy = 0;
            o.state = 'landed';
            o.rest = o.restTime ?? icicleSpec.rest;
          }
        } else if (o.state === 'landed') {
          o.rest -= dt;
          if (o.rest <= 0) o.dead = true;
        }
      }
    }
  }

  // 第十版：進入寶藏地道——騎乘一段充滿金幣與寶箱的「另一片地圖」，出口傳送到下一區開頭。
  _enterTunnel(gate, events) {
    const startX = VIEW.width + 80 + 150; // 從畫面右側外開始排金幣
    const items = [];
    let placed = 0;
    let cursor = 0;
    const shapes = ['wave', 'zigzag', 'arc', 'diamond', 'double', 'scatter'];
    while (placed < TUNNEL.coins) {
      const n = Math.min(TUNNEL.coins - placed, 6 + Math.floor(this.rng() * 3));
      const shape = shapes[Math.floor(this.rng() * shapes.length)];
      const baseY = 392 + this.rng() * 92; // 地面跳躍可及的高度
      const amp = 18 + this.rng() * 26;
      const step = 46;
      for (let i = 0; i < n; i++) {
        let local = cursor + i * step;
        let y;
        if (shape === 'wave') y = baseY + Math.sin(i * 0.9 + placed) * amp;
        else if (shape === 'zigzag') y = baseY + (i % 2 === 0 ? -amp : amp);
        else if (shape === 'arc') y = baseY - 36 + Math.sin((i / (n - 1 || 1)) * Math.PI) * 68;
        else if (shape === 'diamond') { local += Math.abs(i - (n - 1) / 2) * 8; y = baseY + (i % 2 === 0 ? -amp : amp); }
        else if (shape === 'double') y = baseY + (i % 2 === 0 ? -26 : 22);
        else { local += (this.rng() - 0.5) * 26; y = baseY + (this.rng() - 0.5) * 120; }
        items.push({ local, y: clamp(y, 290, GROUND_Y - 46) });
      }
      placed += n;
      cursor += n * step + 110 + this.rng() * 70;
    }
    // 把最後一枚金幣壓在「出口前一定會經過玩家」的範圍內
    const maxLocal = Math.max(...items.map((it) => it.local), 1);
    const budget = TUNNEL.rideDistance - 1400;
    const scale = maxLocal > budget ? budget / maxLocal : 1;
    this.coins = items.map((it) => ({
      x: Math.round(startX + it.local * scale),
      y: Math.round(it.y),
      r: COIN.radius,
      taken: false,
      kind: 'tunnel',
    }));
    this.obstacles = [];
    this.powerups = [];
    this.tunnels = [];
    this.chests = [];
    for (let i = 0; i < TUNNEL.chests; i++) {
      this.chests.push({
        x: startX + budget * (0.34 + i * 0.32),
        y: GROUND_Y - 118,
        w: CHEST.width,
        h: CHEST.height,
        taken: false,
      });
    }
    this.tunnel = {
      scroll: 0,
      lane: gate.lane,
      exitDistance: (Math.floor(this.distance / ZONE.length) + 1) * ZONE.length + TUNNEL.exitWarp,
    };
    // 地道是一張自己的地圖：把玩家放回地面並重置跳躍狀態
    this.player.lane = 'ground';
    this.player.flat = false;
    this.player.y = GROUND_Y;
    this.player.vy = 0;
    this.player.onGround = true;
    this.player.jumpsUsed = 0;
    this.player.buffer = 0;
    events.push({ type: 'tunnelEnter', lane: gate.lane, x: gate.x + gate.w / 2, y: gate.y + gate.h / 2 });
  }

  // 第十版：離開寶藏地道——把距離推進到下一片地圖的開頭附近，重新開始正常生成。
  _exitTunnel(events) {
    const exitDistance = this.tunnel ? this.tunnel.exitDistance : this.distance;
    if (this.distance < exitDistance) this.distance = exitDistance;
    this.tunnel = null;
    this.obstacles = [];
    this.coins = [];
    this.powerups = [];
    this.chests = [];
    this.tunnels = [];
    this.player.lane = 'ground';
    this.player.flat = false;
    this.player.y = GROUND_Y;
    this.player.vy = 0;
    this.player.onGround = true;
    this.player.jumpsUsed = 0;
    this.player.buffer = 0;
    this.spawner.reset();
    this.rainCooldown = Math.max(this.rainCooldown, 900);
    this.tunnelsDone += 1;
    this.bonusScore += TUNNEL.bonus;
    events.push({ type: 'tunnelExit', bonus: TUNNEL.bonus, x: VIEW.width / 2, y: GROUND_Y - 80 });
  }

  // 一幀模擬。回傳事件物件陣列（給音效 / 粒子 / UI 使用）。
  update(dt, controls = {}) {
    const events = [];
    if (this.mode !== MODE.PLAYING) return events;
    if (!Number.isFinite(dt) || dt <= 0) return events;
    dt = clamp(dt, 0, MAX_DT);

    this.time += dt;
    if (this.fever > 0) this.fever = Math.max(0, this.fever - dt);

    // 沙漏生效時實際捲動速度較慢（名目速度與難度不變）；
    // 衝刺暴走生效時實際捲動速度 ×1.5（無敵向前衝）
    const slowFactor = this.player.slow > 0 ? POWERUP.slow.factor : 1;
    const dashFactor = this.player.dash > 0 ? POWERUP.dash.speedFactor : 1;
    this.effectiveSpeed = this.speed * slowFactor * dashFactor;
    const dx = this.effectiveSpeed * dt;
    this.distance += dx;
    // 速度曲線（溫和，1,800m 封頂）與障礙難度 d（3,600m 才到 1）分開：
    // 速度封頂後，圖樣池仍會持續往更難、更複雜的圖樣傾斜。
    const speedProgress = clamp(this.distance / SPEED.rampDistance, 0, 1);
    this.speed = Math.min(SPEED.max, SPEED.base + (SPEED.max - SPEED.base) * speedProgress);
    this.difficulty = clamp(this.distance / DIFFICULTY.rampDistance, 0, 1);

    // 背景區域：每 12,000px（1,200 公尺）進入下一個區域（六區循環）
    const prevZone = this.zoneIndex;
    this.zoneLevel = zoneLevelAt(this.distance);
    this.zoneIndex = zoneIndexAt(this.distance, this.zoneLevel);
    if (this.zoneIndex !== prevZone) {
      events.push({ type: 'zone', index: this.zoneIndex });
    }

    // 1) 玩家物理
    const playerEvents = this.player.update(dt, controls);
    for (const type of playerEvents) events.push({ type });

    // 2) 既有物件向左捲動；動態障礙（吊鉤、沙暴噴柱、冰柱）再依時間／玩家位置更新
    for (const o of this.obstacles) {
      o.x -= dx;
      if (o.anchorCx !== undefined) o.anchorCx -= dx;
    }
    for (const c of this.coins) {
      c.x -= dx;
      // 第十版：金幣雨的金幣從天空慢慢掉到可跳躍的高度
      if (c.kind === 'rain' && c.maxY !== undefined && c.y < c.maxY) {
        c.y = Math.min(c.maxY, c.y + COIN_RAIN.fallSpeed * dt);
      }
    }
    for (const p of this.powerups) p.x -= dx;
    for (const ch of this.chests) ch.x -= dx;
    for (const t of this.tunnels) t.x -= dx;
    this._updateObstacles(dt);

    const pb = this.player.hitbox;

    // 2.5) 第十版：地道入口——要待在對應車道並穿過發光拱門才會進入寶藏地道
    if (!this.tunnel && this.player.alive) {
      for (const t of this.tunnels) {
        if (t.taken || t.lane !== this.player.lane) continue;
        const gate = { x: t.x + 10, y: t.y + 8, w: t.w - 20, h: t.h - 16 };
        if (aabbOverlap(pb, gate)) {
          this._enterTunnel(t, events);
          break;
        }
      }
    }
    const inTunnel = Boolean(this.tunnel);

    // 3) 生成新圖樣與道具（寶藏地道內是安全區：不生成障礙、不觸發極限地形）
    if (!inTunnel) {
      const blocked = [];
      if (this.player.shield) blocked.push('shield');
      if (this.player.slow > 0) blocked.push('slow');
      if (this.player.spring > 0) blocked.push('spring');
      if (this.player.double > 0) blocked.push('double');
      if (this.player.dash > 0) blocked.push('dash');
      if (this.player.feather) blocked.push('feather');
      const spawned = this.spawner.update(dt, this.effectiveSpeed, this.difficulty, {
        canSpawnPowerup: this.powerups.length === 0 && this.time > 2,
        zone: this.zoneIndex,
        zoneLevel: this.zoneLevel,
        blockedPowerups: blocked,
      });
      this.obstacles.push(...spawned.obstacles);
      this.coins.push(...spawned.coins);
      this.powerups.push(...spawned.powerups);
      if (spawned.chests) this.chests.push(...spawned.chests);
      if (spawned.tunnels) this.tunnels.push(...spawned.tunnels);

      // 3.5) 第十版：金幣雨——每隔一段距離隨機降下一陣會掉下來的金幣
      this.rainCooldown -= dx;
      if (this.rainCooldown <= 0) {
        this.rainTimeLeft = COIN_RAIN.duration;
        this.rainSpawnT = 0;
        this.rainCooldown = randRange(this.rng, COIN_RAIN.respawnMin, COIN_RAIN.respawnMax);
        this.coinRains += 1;
        events.push({ type: 'coinRain' });
      }
      if (this.rainTimeLeft > 0) {
        this.rainTimeLeft = Math.max(0, this.rainTimeLeft - dt);
        this.rainSpawnT -= dt;
        while (this.rainSpawnT <= 0) {
          this.rainSpawnT += COIN_RAIN.spawnEvery;
          const n = COIN_RAIN.batchMin + Math.floor(this.rng() * (COIN_RAIN.batchMax - COIN_RAIN.batchMin + 1));
          const volcano = this.zoneIndex === HAZARD.lavaZone;
          for (let k = 0; k < n; k++) {
            const x = VIEW.width + 40 + this.rng() * 300;
            if (volcano) {
              const y = 210 + this.rng() * 210; // 火山：金幣直接散在天花板車道可跳躍的高度
              this.coins.push({ x, y, maxY: y, r: COIN.radius, taken: false, kind: 'rain' });
            } else {
              const y = 128 + this.rng() * 90;
              const maxY = 400 + this.rng() * 140;
              this.coins.push({ x, y, maxY, r: COIN.radius, taken: false, kind: 'rain' });
            }
          }
        }
      }
    }

    // 4) 連擊計時：超過 comboWindow 秒沒吃到金幣就歸零
    if (this.comboTimer > 0) {
      this.comboTimer -= dt;
      if (this.comboTimer <= 0) {
        this.comboTimer = 0;
        this.combo = 0;
        this.nextFeverAt = FEVER.threshold;
      }
    }

    // 4.5) 極端地形區危害（岩漿地面／雷電天花板）：無敵星、衝刺暴走、無敵時間內免疫；地道內安全
    if (!inTunnel && this.player.alive) {
      const hazard = this._zoneHazard();
      const immune = this.player.star > 0 || this.player.dash > 0 || this.player.invincible > 0;
      if (hazard && !immune) {
        const hx = pb.x + pb.w / 2;
        const hy = hazard === 'lava' ? GROUND_Y - 12 : CEILING_Y + 12;
        events.push({ type: hazard, x: hx, y: hy });
        if (this._resolveHit(events, hx, hy) === 'dead') return events;
      }
    }

    // 5) 磁鐵、衝刺暴走或天賦「聚寶磁場」：把半徑內的金幣吸向玩家
    //    - 磁鐵（半徑 300px）與衝刺暴走（170px）維持原本的快速拉力；
    //    - 聚寶磁場（36px × 天賦等級，最多 180px）以較慢的 520 px/s 被動吸引。
    const greedRadius = TALENT.greedRadiusPerLevel * this.talents.greed;
    const magnetRadius = this.player.magnet > 0 ? POWERUP.magnet.radius : 0;
    const dashRadius = this.player.dash > 0 ? POWERUP.dash.coinRadius : 0;
    const strongRadius = Math.max(magnetRadius, dashRadius);
    const pullRadius = Math.max(strongRadius, greedRadius);
    if (this.player.alive && pullRadius > 0) {
      const cx = pb.x + pb.w / 2;
      const cy = pb.y + pb.h / 2;
      const strongPull = (this.player.magnet > 0 ? POWERUP.magnet.pull : POWERUP.dash.coinPull) * dt;
      const greedPull = TALENT.greedPull * dt;
      for (const c of this.coins) {
        if (c.taken) continue;
        const ddx = cx - c.x;
        const ddy = cy - c.y;
        const dist = Math.hypot(ddx, ddy);
        if (dist <= pullRadius && dist > 0.0001) {
          const pull = dist <= strongRadius ? strongPull : greedPull;
          const step = Math.min(dist, pull);
          c.x += (ddx / dist) * step;
          c.y += (ddy / dist) * step;
        }
      }
    }

    // 6) 碰撞：障礙物（無敵星可撞碎一般障礙，但不能粉碎坑洞與大型環境陷阱；護盾先破盾）
    if (this.player.alive) {
      for (const o of this.obstacles) {
        if (o.dead) continue;
        if (o.x > pb.x + pb.w || o.x + o.w < pb.x) continue;
        if (!this._hitsPlayer(o, pb)) continue;

        if (this.player.star > 0 || this.player.dash > 0) {
          // 無敵星與衝刺暴走都可撞碎一般障礙，但坑洞與大型環境陷阱（沙塵暴、冰瀑、輸送帶、泥沼）只保護、不粉碎
          if (o.type === 'pit' || o.type === 'ceilingPit' || o.indestructible) continue;
          o.dead = true;
          this.smashed += 1;
          this.bonusScore += SCORING.smashBonus;
          events.push({ type: 'smash', x: o.x + o.w / 2, y: o.y + o.h / 2, obstacle: o.type });
          continue;
        }
        if (this.player.invincible > 0) continue;

        const res = this._resolveHit(events, pb.x + pb.w / 2, pb.y + pb.h / 2);
        if (res === 'dead') return events;
      }
      if (this.obstacles.some((o) => o.dead)) {
        this.obstacles = this.obstacles.filter((o) => !o.dead);
      }
      // 6.5) 極限閃避：擦身而過但沒有真正撞到，每個障礙只獎勵一次
      this._checkGraze(pb, events);

      // 6.6) 第十版：寶箱——打開噴出 20 枚金幣（+200 分）與 +100 分
      for (const ch of this.chests) {
        if (ch.taken) continue;
        const box = { x: ch.x - ch.w / 2, y: ch.y - ch.h / 2, w: ch.w, h: ch.h };
        if (aabbOverlap(pb, box)) {
          ch.taken = true;
          this.chestsOpened += 1;
          this.coinCount += CHEST.coins;
          this.bonusScore += CHEST.bonus;
          events.push({ type: 'chest', x: ch.x, y: ch.y, coins: CHEST.coins, bonus: CHEST.bonus });
        }
      }
    }

    // 7) 碰撞：金幣（連擊每 5 枚觸發獎勵；雙倍金幣每枚 ×2；金幣狂熱 FEVER 期間再 ×2，可疊加為 ×4）
    for (const c of this.coins) {
      if (c.taken) continue;
      const box = { x: c.x - COIN.hitRadius, y: c.y - COIN.hitRadius, w: COIN.hitRadius * 2, h: COIN.hitRadius * 2 };
      if (aabbOverlap(pb, box)) {
        c.taken = true;
        const gain = (this.player.double > 0 ? POWERUP.double.multiplier : 1)
          * (this.fever > 0 ? FEVER.multiplier : 1);
        this.coinCount += gain;
        this.combo += gain;
        this.comboTimer = SCORING.comboWindow + TALENT.comboPerLevel * this.talents.combo; // 第十二版：天賦「連擊大師」延長連擊維持
        this.maxCombo = Math.max(this.maxCombo, this.combo);
        const coinEvent = { type: 'coin', x: c.x, y: c.y, combo: this.combo, gain };
        if (this.player.double > 0) coinEvent.doubled = true;
        if (this.fever > 0) coinEvent.fever = true;
        if (c.bait) coinEvent.bait = true;
        events.push(coinEvent);
        if (this.combo % SCORING.comboStep === 0) {
          const tier = Math.min(SCORING.comboMaxTier, this.combo / SCORING.comboStep);
          this.bonusScore += SCORING.comboBonus * tier;
          events.push({ type: 'combo', combo: this.combo });
        }
        // 連擊數跨過 20 的倍數 → 觸發金幣狂熱 FEVER（每跨過一次就重新計時 6 秒）
        if (this.combo >= this.nextFeverAt) {
          this.fever = FEVER.duration + this.upgrades.feverBonus + TALENT.feverPerLevel * this.talents.fever; // 商店升級「狂熱延長」+2 秒＋天賦「狂熱續航」+0.5 秒／級
          this.fevers += 1;
          this.nextFeverAt = this.combo + FEVER.threshold;
          events.push({ type: 'fever', combo: this.combo });
        }
        // 第十版：誘惑金幣（紅金色）——照常算金幣，再額外 +BAIT.bonus 分
        if (c.bait) {
          this.baitCoins += 1;
          this.bonusScore += BAIT.bonus;
          events.push({ type: 'bait', x: c.x, y: c.y, bonus: BAIT.bonus });
        }
      }
    }

    // 8) 碰撞：道具（護盾／彈簧鞋／磁鐵／時光沙漏／雙倍金幣／衝刺暴走／無敵星／不死鳥之羽）
    for (const p of this.powerups) {
      if (p.taken) continue;
      const box = { x: p.x - p.r, y: p.y - p.r, w: p.r * 2, h: p.r * 2 };
      if (aabbOverlap(pb, box)) {
        p.taken = true;
        const type = p.type || 'shield';
        if (type === 'shield') this.player.shield = true;
        else if (type === 'magnet') this.player.magnet = POWERUP.magnet.duration + this.upgrades.magnetBonus; // 商店升級「磁鐵強化」+3 秒
        else if (type === 'star') this.player.star = POWERUP.star.duration;
        else if (type === 'slow') this.player.slow = POWERUP.slow.duration;
        else if (type === 'spring') this.player.spring = POWERUP.spring.duration;
        else if (type === 'double') this.player.double = POWERUP.double.duration;
        else if (type === 'dash') this.player.dash = POWERUP.dash.duration;
        else if (type === 'feather') this.player.feather = true;
        events.push({ type, x: p.x, y: p.y });
      }
    }

    // 8.5) 第十版：寶藏地道前進與出口——出口直接把你送到下一片地圖的開頭附近
    if (this.tunnel) {
      this.tunnel.scroll += dx;
      if (this.tunnel.scroll >= TUNNEL.rideDistance) this._exitTunnel(events);
    }

    // 9) 清掉畫面外與已被撞碎的物件
    const cutoff = -OFFSCREEN_MARGIN;
    this.obstacles = this.obstacles.filter((o) => !o.dead && o.x + o.w > cutoff);
    this.coins = this.coins.filter((c) => !c.taken && c.x + c.r > cutoff);
    this.powerups = this.powerups.filter((p) => !p.taken && p.x + p.r > cutoff);
    this.chests = this.chests.filter((ch) => !ch.taken && ch.x + ch.w / 2 > cutoff);
    this.tunnels = this.tunnels.filter((t) => !t.taken && t.x + t.w > cutoff);

    return events;
  }

  // 極限閃避：障礙碰撞箱的邊緣落在「玩家碰撞箱外擴 GRAZE.range px」之內、但沒有真正重疊。
  // 每個障礙只獎勵一次；無敵星／衝刺暴走／破盾無敵期間不算（那時不是靠技巧閃過）。
  _checkGraze(pb, events) {
    if (this.player.star > 0 || this.player.dash > 0 || this.player.invincible > 0) return;
    const r = GRAZE.range;
    const grazeBox = { x: pb.x - r, y: pb.y - r, w: pb.w + r * 2, h: pb.h + r * 2 };
    for (const o of this.obstacles) {
      if (o.dead || o.grazed) continue;
      if (o.type === 'pit' || o.type === 'ceilingPit' || o.type === 'bog') continue;
      if (o.type === 'geyser' && !o.active) continue;
      const box = { x: o.x + 3, y: o.y + 3, w: o.w - 6, h: o.h - 6 };
      if (aabbOverlap(pb, box)) continue;
      if (!aabbOverlap(grazeBox, box)) continue;
      o.grazed = true;
      this.grazes += 1;
      this.bonusScore += GRAZE.bonus;
      events.push({ type: 'graze', x: o.x + o.w / 2, y: o.y + o.h / 2, bonus: GRAZE.bonus });
    }
  }

  // 結算資料
  summary() {
    return {
      score: this.score,
      meters: this.meters,
      coins: this.coinCount,
      time: this.time,
      shieldBreaks: this.shieldBreaks,
      bonusScore: this.bonusScore,
      maxCombo: this.maxCombo,
      smashed: this.smashed,
      fevers: this.fevers,
      grazes: this.grazes,
      revives: this.revives,
      phoenixSaves: this.phoenixSaves,
      baitCoins: this.baitCoins,
      chestsOpened: this.chestsOpened,
      tunnelsDone: this.tunnelsDone,
      coinRains: this.coinRains,
      rank: rankFor(this.score),
    };
  }
}
