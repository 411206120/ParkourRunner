import { BAIT, CEILING_Y, CHEST, COIN, FREE_COINS, GROUND_Y, HAZARD, OBSTACLE, POWERUP, SPAWN, TUNNEL } from '../config.js';
import { clamp, lerp, randRange } from '../core/math.js';

// ---------- 圖樣小工具 ----------
function arcCoins(centerX, offsets, heights) {
  return offsets.map((dx, i) => ({
    x: centerX + dx,
    y: GROUND_Y - heights[i],
    r: COIN.radius,
    taken: false,
  }));
}

// 貼地金幣：鼓勵玩家壓扁（或在地面）通過
function lowCoins(centerX, offsets) {
  return offsets.map((dx) => ({
    x: centerX + dx,
    y: GROUND_Y - 22,
    r: COIN.radius,
    taken: false,
  }));
}

// 天花板車道金幣：倒立站在天花板時身體（y 124–192）直接吃得到，鼓勵玩家用天花板通過
function ceilingCoins(centerX, offsets) {
  return offsets.map((dx) => ({
    x: centerX + dx,
    y: CEILING_Y + 46,
    r: COIN.radius,
    taken: false,
  }));
}

function spike(x) {
  const { w, h } = OBSTACLE.spike;
  return { type: 'spike', x, y: GROUND_Y - h, w, h };
}

function ceilingSpike(x) {
  const { w, h } = OBSTACLE.ceilingSpike;
  return { type: 'ceilingSpike', x, y: CEILING_Y, w, h };
}

// 地面上的低空障礙（離地 clearance，需壓扁、上天花板或跳過）
function overheadObstacle(type, x, spec) {
  return { type, x, y: GROUND_Y - spec.clearance - spec.h, w: spec.w, h: spec.h };
}

function pitObstacle(x) {
  const { w, depth } = OBSTACLE.pit;
  return { type: 'pit', x, y: GROUND_Y, w, h: depth };
}

function wallObstacle(x) {
  const { w, h } = OBSTACLE.wall;
  return { type: 'wall', x, y: GROUND_Y - h, w, h };
}

// ---------- 第四版新增的動態／主題障礙 ----------
// 月夜港灣：擺盪吊鉤——從天花板垂下、左右擺盪的吊鉤球（只在空中，站地面安全）
function swingObstacle(anchorCx, phase = 0) {
  const spec = OBSTACLE.swing;
  return {
    type: 'swing',
    x: anchorCx - spec.w / 2,
    anchorCx,
    y: spec.hangY,
    w: spec.w,
    h: spec.h,
    amp: spec.amp,
    period: spec.period,
    phase,
  };
}

// 暮色沙丘：沙暴噴柱——地面噴口定時預警後噴出沙柱（休眠時可通過）
function geyserObstacle(x) {
  const spec = OBSTACLE.geyser;
  return {
    type: 'geyser',
    x,
    y: GROUND_Y - spec.h,
    w: spec.w,
    h: spec.h,
    warn: spec.warn,
    activeTime: spec.active,
    period: spec.period,
    phase: 0,
    phaseGroup: 'geyser', // Spawner 會給同一個圖樣裡的噴柱同一個隨機相位
  };
}

// 霧之森林：滾木——地面上 110×68 的橫向圓木，要跳過去或上天花板
function logObstacle(x) {
  const spec = OBSTACLE.log;
  return { type: 'log', x, y: GROUND_Y - spec.h, w: spec.w, h: spec.h };
}

// 極光雪原：冰柱——垂在天花板，玩家接近時掉落並插在地面，一段時間後碎裂
function icicleObstacle(x, dropGroup = null) {
  const spec = OBSTACLE.icicle;
  return {
    type: 'icicle',
    x,
    y: CEILING_Y,
    w: spec.w,
    h: spec.h,
    state: 'hang', // 'hang' → 'fall' → 'landed' → 碎裂（dead）
    landY: GROUND_Y - spec.h,
    restTime: spec.rest,
    rest: 0,
    vy: 0,
    triggerTime: spec.triggerTime,
    fallVy: spec.fallVy,
    gravity: spec.gravity,
    dropGroup,
  };
}

// ---------- 第五版新增：與地圖連動的大型環境陷阱（不可被無敵星撞碎）----------
// 月夜港灣：低空輸送帶——佔 y = topY..(GROUND_Y − clearance)，只能壓扁或走天花板
function gantryObstacle(x) {
  const s = OBSTACLE.gantry;
  return {
    type: 'gantry',
    x,
    y: s.topY,
    w: s.w,
    h: GROUND_Y - s.clearance - s.topY,
    indestructible: true,
  };
}

// 暮色沙丘：沙塵暴——從地面籠罩到 topY，只有天花板倒立（y 124–192）是安全的
function sandstormObstacle(x) {
  const s = OBSTACLE.sandstorm;
  return {
    type: 'sandstorm',
    x,
    y: s.topY,
    w: s.w,
    h: GROUND_Y - s.topY,
    indestructible: true,
  };
}

// 霧之森林：林間泥沼——地面上的寬泥坑（判定同流沙坑：地面車道且貼地才命中）
function bogObstacle(x) {
  const s = OBSTACLE.bog;
  return { type: 'bog', x, y: GROUND_Y, w: s.w, h: s.depth, indestructible: true };
}

// 極光雪原：冰瀑隧道——從天花板垂到離地 clearance，只有壓扁（30px）鑽得過去
function icefallObstacle(x) {
  const s = OBSTACLE.icefall;
  return {
    type: 'icefall',
    x,
    y: CEILING_Y,
    w: s.w,
    h: GROUND_Y - s.clearance - CEILING_Y,
    indestructible: true,
  };
}

// 金幣弧線高度（離地 px）
const ARC_HEIGHTS = [205, 220, 225, 220, 205]; // 地面單跳頂點（尖刺、石坑、滾木、噴柱…）
const CEILING_ARC_HEIGHTS = [240, 225, 220, 225, 240]; // 天花板倒立跳躍頂點
const SHARED_ARC_HEIGHTS = [244, 236, 232, 236, 244]; // 地面與天花板跳躍都吃得到的中央弧線
const WALL_ARC_HEIGHTS = [355, 360, 365, 360, 355]; // 需要二段跳

const ALL_ZONES = [0, 1, 2, 3, 4, 5];
const OFF5 = [-72, -36, 0, 36, 72];
const OFF5_WIDE = [-84, -42, 0, 42, 84];
const OFF5_WIDER = [-104, -52, 0, 52, 104];

// 每種「關卡圖樣」：
// - zones：會出現在哪些背景區域（0 月夜港灣、1 暮色沙丘、2 霧之森林、3 極光雪原、4 熔岩火山、5 雷電雲海）。
//   基本尖刺六區通用，其餘障礙都是各區專屬，讓每個背景玩起來不一樣。
// - minDifficulty：全域難度 d（0..1，3,600 公尺到 1）低於門檻時不會抽到，避免前期太難。
// - weight(d)：隨著難度 d 改變的抽樣權重。
export const PATTERNS = {
  // ================= 通用：地面尖刺 =================
  spike: {
    label: '單一尖刺（跳／↑ 天花板）',
    zones: ALL_ZONES, minDifficulty: 0,
    weight: (d) => 2.6 - 1.3 * d,
    build(x) {
      return { obstacles: [spike(x)], coins: arcCoins(x + OBSTACLE.spike.w / 2, OFF5, ARC_HEIGHTS) };
    },
  },
  doubleSpike: {
    label: '雙尖刺（跳／↑ 天花板）',
    zones: ALL_ZONES, minDifficulty: 0,
    weight: (d) => 1.8 - 0.3 * d,
    build(x) {
      return { obstacles: [spike(x), spike(x + 54)], coins: arcCoins(x + 50, OFF5_WIDE, ARC_HEIGHTS) };
    },
  },
  tripleSpike: {
    label: '三連尖刺（跳／↑ 天花板）',
    zones: ALL_ZONES, minDifficulty: 0.2,
    weight: (d) => 0.2 + 1.5 * d,
    build(x) {
      return {
        obstacles: [spike(x), spike(x + 54), spike(x + 108)],
        coins: arcCoins(x + 77, OFF5_WIDER, ARC_HEIGHTS),
      };
    },
  },

  // ================= 月夜港灣：貨櫃碼頭（吊鉤、貨櫃、無人機）=================
  drone: {
    label: '巡邏無人機（↓ 壓扁／↑ 天花板）',
    zones: [0], minDifficulty: 0.06,
    weight: (d) => 1.3 + 0.3 * d,
    build(x) {
      const spec = OBSTACLE.drone;
      return {
        obstacles: [overheadObstacle('drone', x, { w: spec.w, h: spec.h, clearance: spec.hover })],
        coins: lowCoins(x + spec.w / 2, [-32, -10, 12, 34]),
      };
    },
  },
  wall: {
    label: '貨櫃高牆（↑ 天花板，或二段跳）',
    zones: [0], minDifficulty: 0.12,
    weight: (d) => 0.3 + 1.5 * d,
    build(x) {
      const { w } = OBSTACLE.wall;
      return { obstacles: [wallObstacle(x)], coins: arcCoins(x + w / 2, [-80, -40, 0, 40, 80], WALL_ARC_HEIGHTS) };
    },
  },
  ceilingSpike: {
    label: '天花板吊鉤尖刺（↓ 回地面，或倒立跳開）',
    zones: [0], minDifficulty: 0.04,
    weight: (d) => 1.3 - 0.2 * d,
    build(x) {
      const { w } = OBSTACLE.ceilingSpike;
      return { obstacles: [ceilingSpike(x)], coins: arcCoins(x + w / 2, OFF5, CEILING_ARC_HEIGHTS) };
    },
  },
  doubleCeilingSpike: {
    label: '雙吊鉤尖刺（↓ 回地面，或倒立跳開）',
    zones: [0], minDifficulty: 0.15,
    weight: (d) => 0.8 + 0.4 * d,
    build(x) {
      return {
        obstacles: [ceilingSpike(x), ceilingSpike(x + 54)],
        coins: arcCoins(x + 50, OFF5_WIDE, CEILING_ARC_HEIGHTS),
      };
    },
  },
  swingHook: {
    label: '擺盪吊鉤（站地面安全；在天花板要抓時機跳開，或 ↓ 回地面）',
    zones: [0], minDifficulty: 0.24,
    weight: (d) => 0.9 + 1.2 * d,
    build(x) {
      const anchor = x + 100;
      return {
        obstacles: [swingObstacle(anchor)],
        // 倒立跳開時（身體會降到 336–404px）收集的弧線金幣
        coins: arcCoins(anchor, OFF5, CEILING_ARC_HEIGHTS),
      };
    },
  },
  gate: {
    label: '棧橋閘門：低樑＋雙尖刺（↑ 天花板或抓好時機跳過）',
    zones: [0], minDifficulty: 0.5,
    weight: (d) => 0.2 + 1.3 * d,
    build(x) {
      const spec = OBSTACLE.beam;
      return {
        obstacles: [overheadObstacle('beam', x, spec), spike(x), spike(x + 54)],
        coins: arcCoins(x + 52, OFF5_WIDE, ARC_HEIGHTS),
      };
    },
  },
  gantry: {
    label: '低空輸送帶（↓ 壓扁鑽過去，或 ↑ 上天花板；站著、跳躍都會撞到）',
    zones: [0], minDifficulty: 0.18,
    weight: (d) => 0.7 + 0.9 * d,
    build(x) {
      const spec = OBSTACLE.gantry;
      return {
        obstacles: [gantryObstacle(x)],
        coins: lowCoins(x + spec.w / 2, [-110, -66, -22, 22, 66, 110]),
      };
    },
  },

  // ================= 暮色沙丘：流沙與沙暴 =================
  pit: {
    label: '流沙坑（跳／↑ 天花板）',
    zones: [1], minDifficulty: 0.05,
    weight: () => 1.6,
    build(x) {
      const { w } = OBSTACLE.pit;
      return { obstacles: [pitObstacle(x)], coins: arcCoins(x + w / 2, OFF5, ARC_HEIGHTS) };
    },
  },
  geyser: {
    label: '沙暴噴柱（休眠時可通過；噴發時跳過或走天花板）',
    zones: [1], minDifficulty: 0.1,
    weight: (d) => 1.1 + 0.4 * d,
    build(x) {
      const spec = OBSTACLE.geyser;
      return { obstacles: [geyserObstacle(x)], coins: arcCoins(x + spec.w / 2, OFF5, ARC_HEIGHTS) };
    },
  },
  geyserRun: {
    label: '雙沙暴噴柱（同相位；一起跳過或走天花板）',
    zones: [1], minDifficulty: 0.42,
    weight: (d) => 0.3 + 1.5 * d,
    build(x) {
      const spec = OBSTACLE.geyser;
      return {
        obstacles: [geyserObstacle(x), geyserObstacle(x + 122)],
        coins: arcCoins(x + spec.w / 2 + 61, OFF5_WIDER, ARC_HEIGHTS),
      };
    },
  },
  ceilingWall: {
    label: '天花板岩壁（↓ 回地面，或倒立二段跳）',
    zones: [1], minDifficulty: 0.22,
    weight: (d) => 0.6 + 1.2 * d,
    build(x) {
      const { w, h } = OBSTACLE.ceilingWall;
      return {
        obstacles: [{ type: 'ceilingWall', x, y: CEILING_Y, w, h }],
        coins: lowCoins(x + w / 2, [-30, -10, 10, 30]),
      };
    },
  },
  trapPit: {
    label: '陷阱坑：流沙坑＋上方天花板尖刺（跳過坑洞，別待在天花板）',
    zones: [1], minDifficulty: 0.3,
    weight: (d) => 0.3 + 1.4 * d,
    build(x) {
      const { w } = OBSTACLE.pit;
      return {
        obstacles: [pitObstacle(x), ceilingSpike(x + 20), ceilingSpike(x + 74)],
        coins: arcCoins(x + w / 2, OFF5, ARC_HEIGHTS),
      };
    },
  },
  splitSpike: {
    label: '沙丘裂刺：地面尖刺＋天花板尖刺（兩條車道都要跳）',
    zones: [1], minDifficulty: 0.3,
    weight: (d) => 0.5 + 1.2 * d,
    build(x) {
      return {
        obstacles: [spike(x), ceilingSpike(x)],
        coins: arcCoins(x + OBSTACLE.spike.w / 2, OFF5, SHARED_ARC_HEIGHTS),
      };
    },
  },
  sandstorm: {
    label: '沙塵暴（只能 ↑ 天花板倒立通過；在地面、壓扁或跳躍都會被捲走）',
    zones: [1], minDifficulty: 0.08,
    weight: (d) => 0.9 + 0.9 * d,
    build(x) {
      const spec = OBSTACLE.sandstorm;
      return {
        obstacles: [sandstormObstacle(x)],
        coins: ceilingCoins(x + spec.w / 2, [-110, -55, 0, 55, 110]),
      };
    },
  },

  // ================= 霧之森林：荊棘與滾木 =================
  vines: {
    label: '垂掛荊棘（↓ 壓扁／↑ 天花板）',
    zones: [2], minDifficulty: 0.05,
    weight: (d) => 1.4 + 0.2 * d,
    build(x) {
      const spec = OBSTACLE.vines;
      return { obstacles: [overheadObstacle('vines', x, spec)], coins: lowCoins(x + spec.w / 2, [-30, -10, 10, 30]) };
    },
  },
  log: {
    label: '滾木（跳過；或 ↑ 天花板）',
    zones: [2], minDifficulty: 0.08,
    weight: (d) => 1.3 + 0.3 * d,
    build(x) {
      return { obstacles: [logObstacle(x)], coins: arcCoins(x + OBSTACLE.log.w / 2, OFF5_WIDE, ARC_HEIGHTS) };
    },
  },
  logJam: {
    label: '雙滾木（一口氣跳過兩根滾木）',
    zones: [2], minDifficulty: 0.42,
    weight: (d) => 0.3 + 1.4 * d,
    build(x) {
      return {
        obstacles: [logObstacle(x), logObstacle(x + 114)],
        coins: arcCoins(x + OBSTACLE.log.w / 2 + 57, OFF5_WIDE, ARC_HEIGHTS),
      };
    },
  },
  logVines: {
    label: '倒木荊棘：滾木上方有垂掛荊棘（要跳得剛好高，或 ↑ 天花板）',
    zones: [2], minDifficulty: 0.5,
    weight: (d) => 0.4 + 1.3 * d,
    build(x) {
      const spec = OBSTACLE.vines;
      return {
        obstacles: [logObstacle(x), overheadObstacle('vines', x + 7, spec)],
        coins: arcCoins(x + OBSTACLE.log.w / 2, OFF5_WIDE, ARC_HEIGHTS),
      };
    },
  },
  ceilingPit: {
    label: '樹冠缺口（↓ 回地面，或倒立時跳過）',
    zones: [2], minDifficulty: 0.35,
    weight: (d) => 0.4 + 1.2 * d,
    build(x) {
      const { w } = OBSTACLE.ceilingPit;
      return {
        obstacles: [{ type: 'ceilingPit', x, y: 0, w, h: CEILING_Y }],
        coins: arcCoins(x + w / 2, OFF5, CEILING_ARC_HEIGHTS),
      };
    },
  },
  bog: {
    label: '林間泥沼（寬泥坑：長按跳過，或 ↑ 天花板；不能走在上面）',
    zones: [2], minDifficulty: 0.1,
    weight: (d) => 0.8 + 0.9 * d,
    build(x) {
      const spec = OBSTACLE.bog;
      return {
        obstacles: [bogObstacle(x)],
        coins: arcCoins(x + spec.w / 2, OFF5_WIDE, ARC_HEIGHTS),
      };
    },
  },

  // ================= 極光雪原：冰柱與雷射 =================
  laserGate: {
    label: '雷射閘（↓ 壓扁／↑ 天花板）',
    zones: [3], minDifficulty: 0.1,
    weight: (d) => 1.4 + 0.2 * d,
    build(x) {
      const spec = OBSTACLE.laserGate;
      return {
        obstacles: [overheadObstacle('laserGate', x, { w: spec.w, h: spec.h, clearance: spec.clearance })],
        coins: lowCoins(x + spec.w / 2, [-36, -18, 0, 18, 36]),
      };
    },
  },
  icicle: {
    label: '冰柱：接近時掉落（落地後跳過；留天花板也可）',
    zones: [3], minDifficulty: 0.2,
    weight: (d) => 1.2 + 0.4 * d,
    build(x) {
      const spec = OBSTACLE.icicle;
      return { obstacles: [icicleObstacle(x + 20)], coins: arcCoins(x + 20 + spec.w / 2, OFF5, ARC_HEIGHTS) };
    },
  },
  iciclePair: {
    label: '雙冰柱：接連掉落（落地後一口氣跳過）',
    zones: [3], minDifficulty: 0.42,
    weight: (d) => 0.4 + 1.3 * d,
    build(x) {
      const spec = OBSTACLE.icicle;
      return {
        obstacles: [icicleObstacle(x, 'icePair'), icicleObstacle(x + 130, 'icePair')],
        coins: arcCoins(x + spec.w / 2 + 65, OFF5_WIDE, ARC_HEIGHTS),
      };
    },
  },
  squeeze: {
    label: '冰壁夾層：高樑＋天花板尖刺（↓ 壓扁最安全）',
    zones: [3], minDifficulty: 0.4,
    weight: (d) => 0.4 + 1.4 * d,
    build(x) {
      const spec = OBSTACLE.beamTall;
      return {
        obstacles: [overheadObstacle('beam', x, spec), ceilingSpike(x), ceilingSpike(x + 54)],
        coins: lowCoins(x + 52, [-34, -12, 10, 32]),
      };
    },
  },
  icefall: {
    label: '冰瀑隧道（只能 ↓ 壓扁鑽過去；站著、倒立或跳躍都會撞到）',
    zones: [3], minDifficulty: 0.08,
    weight: (d) => 0.8 + 1.0 * d,
    build(x) {
      const spec = OBSTACLE.icefall;
      return {
        obstacles: [icefallObstacle(x)],
        coins: lowCoins(x + spec.w / 2, [-80, -40, 0, 40, 80]),
      };
    },
  },

  // ================= 熔岩火山（第九版）：地面全是岩漿，所有圖樣都只能走天花板完成 =================
  lavaArch: {
    label: '火成岩尖刺（倒立時跳開；地面是岩漿）',
    zones: [4], minDifficulty: 0.06,
    weight: (d) => 1.4 - 0.2 * d,
    build(x) {
      return { obstacles: [ceilingSpike(x)], coins: arcCoins(x + OBSTACLE.ceilingSpike.w / 2, OFF5, CEILING_ARC_HEIGHTS) };
    },
  },
  lavaTwin: {
    label: '雙火成岩尖刺（倒立時一口氣跳開）',
    zones: [4], minDifficulty: 0.14,
    weight: (d) => 0.9 + 0.3 * d,
    build(x) {
      return {
        obstacles: [ceilingSpike(x), ceilingSpike(x + 54)],
        coins: arcCoins(x + 50, OFF5_WIDE, CEILING_ARC_HEIGHTS),
      };
    },
  },
  lavaFissure: {
    label: '天花板熔岩裂縫（倒立跳過，別讓頭頂碰到裂縫）',
    zones: [4], minDifficulty: 0.2,
    weight: (d) => 0.8 + 0.5 * d,
    build(x) {
      const { w } = OBSTACLE.ceilingPit;
      return {
        obstacles: [{ type: 'ceilingPit', x, y: 0, w, h: CEILING_Y }],
        coins: arcCoins(x + w / 2, OFF5, CEILING_ARC_HEIGHTS),
      };
    },
  },
  lavaHook: {
    label: '熔岩擺盪吊鉤（天花板要抓時機跳開；地面是岩漿，不能往下躲）',
    zones: [4], minDifficulty: 0.24,
    weight: (d) => 0.9 + 0.8 * d,
    build(x) {
      const anchor = x + 100;
      return {
        obstacles: [swingObstacle(anchor, 0)],
        coins: arcCoins(anchor, OFF5, CEILING_ARC_HEIGHTS),
      };
    },
  },
  lavaSpire: {
    label: '火山岩柱（倒立二段跳越過 230px 岩柱）',
    zones: [4], minDifficulty: 0.4,
    weight: (d) => 0.4 + 1.2 * d,
    build(x) {
      const { w, h } = OBSTACLE.ceilingWall;
      return {
        obstacles: [{ type: 'ceilingWall', x, y: CEILING_Y, w, h }],
        coins: arcCoins(x + w / 2, OFF5_WIDE, CEILING_ARC_HEIGHTS),
      };
    },
  },
  lavaSpikeRun: {
    label: '三連火成岩尖刺（倒立長跳一口氣越過）',
    zones: [4], minDifficulty: 0.42,
    weight: (d) => 0.3 + 1.4 * d,
    build(x) {
      return {
        obstacles: [ceilingSpike(x), ceilingSpike(x + 54), ceilingSpike(x + 108)],
        coins: arcCoins(x + 77, OFF5_WIDER, CEILING_ARC_HEIGHTS),
      };
    },
  },

  // ================= 雷電雲海（第九版）：天花板帶電，所有圖樣都只能在地面完成（不能按 ↑）=================
  stormLaser: {
    label: '高壓電閘（↓ 壓扁鑽過；別按 ↑ 去碰雷雲）',
    zones: [5], minDifficulty: 0.1,
    weight: (d) => 1.3 + 0.2 * d,
    build(x) {
      const spec = OBSTACLE.laserGate;
      return {
        obstacles: [overheadObstacle('laserGate', x, { w: spec.w, h: spec.h, clearance: spec.clearance })],
        coins: lowCoins(x + spec.w / 2, [-36, -18, 0, 18, 36]),
      };
    },
  },
  stormPit: {
    label: '雷坑（跳過；地面是唯一安全車道）',
    zones: [5], minDifficulty: 0.06,
    weight: (d) => 1.3 - 0.2 * d,
    build(x) {
      const { w } = OBSTACLE.pit;
      return { obstacles: [pitObstacle(x)], coins: arcCoins(x + w / 2, OFF5, ARC_HEIGHTS) };
    },
  },
  stormGeyser: {
    label: '蒸氣噴柱（休眠時可通過；噴發時跳過）',
    zones: [5], minDifficulty: 0.12,
    weight: (d) => 1.0 + 0.4 * d,
    build(x) {
      const spec = OBSTACLE.geyser;
      return { obstacles: [geyserObstacle(x)], coins: arcCoins(x + spec.w / 2, OFF5, ARC_HEIGHTS) };
    },
  },
  stormTower: {
    label: '避雷高塔（二段跳越過；按 ↑ 會觸電）',
    zones: [5], minDifficulty: 0.12,
    weight: (d) => 0.4 + 1.4 * d,
    build(x) {
      const { w } = OBSTACLE.wall;
      return { obstacles: [wallObstacle(x)], coins: arcCoins(x + w / 2, [-80, -40, 0, 40, 80], WALL_ARC_HEIGHTS) };
    },
  },
  stormLogs: {
    label: '焦木雙連（一口氣跳過兩根焦木）',
    zones: [5], minDifficulty: 0.42,
    weight: (d) => 0.3 + 1.4 * d,
    build(x) {
      return {
        obstacles: [logObstacle(x), logObstacle(x + 114)],
        coins: arcCoins(x + OBSTACLE.log.w / 2 + 57, OFF5_WIDE, ARC_HEIGHTS),
      };
    },
  },
  stormVines: {
    label: '帶電藤蔓（↓ 壓扁穿過；按 ↑ 會觸電）',
    zones: [5], minDifficulty: 0.08,
    weight: (d) => 0.9 + 0.4 * d,
    build(x) {
      const spec = OBSTACLE.vines;
      return { obstacles: [overheadObstacle('vines', x, spec)], coins: lowCoins(x + spec.w / 2, [-30, -10, 10, 30]) };
    },
  },
};

export const PATTERN_IDS = Object.keys(PATTERNS);

// 某個背景區域（zone = 0..5）在難度 difficulty 下可以抽到的圖樣
export function allowedPatterns(difficulty, zone = 0) {
  return PATTERN_IDS.filter((id) => {
    const p = PATTERNS[id];
    return p.zones.includes(zone) && difficulty >= p.minDifficulty - 1e-9;
  });
}

// 依「背景區域 zone」與「難度 difficulty」加權隨機挑選圖樣；使用注入的 rng，測試可完全重現。
export function pickPattern(rng, difficulty, zone = 0) {
  const ids = allowedPatterns(difficulty, zone);
  const weights = ids.map((id) => Math.max(0, PATTERNS[id].weight(difficulty)));
  const total = weights.reduce((sum, w) => sum + w, 0);
  if (total <= 0) return 'spike';
  let roll = rng() * total;
  for (let i = 0; i < ids.length; i++) {
    roll -= weights[i];
    if (roll < 0) return ids[i];
  }
  return ids[ids.length - 1];
}

// ---------- 八種道具 ----------
// 第 0 區（zoneLevel 0）先開放護盾與彈簧鞋；1,200 公尺起加入磁鐵、時光沙漏、雙倍金幣、衝刺暴走；2,400 公尺起加入無敵星與不死鳥之羽。
export const POWERUP_TYPES = {
  shield: { label: '護盾', minZone: 0, weight: 0.25 },
  spring: { label: '彈簧鞋', minZone: 0, weight: 0.17 },
  magnet: { label: '磁鐵', minZone: 1, weight: 0.15 },
  slow: { label: '時光沙漏', minZone: 1, weight: 0.08 },
  double: { label: '雙倍金幣', minZone: 1, weight: 0.10 },
  dash: { label: '衝刺暴走', minZone: 1, weight: 0.10 },
  star: { label: '無敵星', minZone: 2, weight: 0.08 },
  feather: { label: '不死鳥之羽', minZone: 2, weight: 0.07 },
};

export const POWERUP_IDS = Object.keys(POWERUP_TYPES);

// zoneLevel 是「已解鎖的區域層級」（累計；第 2 輪之後 >= 4），道具依它解鎖
export function allowedPowerups(zoneLevel = 0, blocked = []) {
  return POWERUP_IDS.filter((id) => POWERUP_TYPES[id].minZone <= zoneLevel && !blocked.includes(id));
}

export function pickPowerup(rng, zoneLevel = 0, blocked = []) {
  const ids = allowedPowerups(zoneLevel, blocked);
  if (ids.length === 0) return null;
  const weights = ids.map((id) => POWERUP_TYPES[id].weight);
  const total = weights.reduce((sum, w) => sum + w, 0);
  let roll = rng() * total;
  for (let i = 0; i < ids.length; i++) {
    roll -= weights[i];
    if (roll < 0) return ids[i];
  }
  return ids[ids.length - 1];
}

// ====================================================================
// 第十版：隨機金幣編隊、誘惑金幣（bait）、寶箱與地道口
// ====================================================================

// 在兩個圖樣之間的空隙補上一段「隨機編隊」金幣：形狀、高度與每枚抖動都不一樣。
// - 一般區域：排在可跳躍的高度（地面起跳／二段跳都吃得到）。
// - 熔岩火山：排在可倒立跳躍的高度（不引誘玩家踩岩漿）。
export function buildFreeCoins(rng, startX, zoneIndex) {
  const ceiling = zoneIndex === HAZARD.lavaZone;
  const kind = Math.floor(rng() * 4); // 0 波浪 1 鋸齒 2 斜線 3 小菱形
  // 第十一版：每段編隊改為 3–5 枚（原本 4–6 枚），且不是每段空隙都會出現
  const count = FREE_COINS.min + Math.floor(rng() * (FREE_COINS.max - FREE_COINS.min + 1));
  const step = FREE_COINS.stepMin + rng() * (FREE_COINS.stepMax - FREE_COINS.stepMin);
  const baseY = ceiling ? 236 + rng() * 78 : 446 + rng() * 64;
  const amp = ceiling ? 14 + rng() * 18 : 18 + rng() * 24;
  const phase = rng() * Math.PI * 2;
  const coins = [];
  for (let i = 0; i < count; i++) {
    let x = startX + i * step;
    let y;
    if (kind === 0) {
      y = baseY + Math.sin(phase + i * 0.95) * amp;
    } else if (kind === 1) {
      y = baseY + (i % 2 === 0 ? -amp : amp);
    } else if (kind === 2) {
      y = baseY + (i - (count - 1) / 2) * (amp * 0.42);
    } else {
      x += Math.abs(i - (count - 1) / 2) * 9;
      y = baseY + (i % 2 === 0 ? -amp * 0.8 : amp * 0.8);
    }
    y += (rng() - 0.5) * 10; // 每枚額外隨機抖動
    const lo = ceiling ? CEILING_Y + 70 : 350;
    const hi = ceiling ? 470 : GROUND_Y - 46;
    coins.push({ x: Math.round(x), y: Math.round(clamp(y, lo, hi)), r: COIN.radius, taken: false, free: true });
  }
  return coins;
}

// 誘惑金幣：刻意丟在危險旁邊的紅金色高分金幣（+BAIT.bonus 分）。
// 一半是「技巧餌」——冒險跳過障礙才吃得到；一半是「陷阱餌」——藏在危險裡，
// 只有衝刺暴走／無敵星（或先破盾的無敵瞬間）才吃得到，貪心就會撞上。
export function buildBaitCoin(rng, built, zoneIndex) {
  const obs = built.obstacles || [];
  if (obs.length === 0) return null;
  const groundish = (o) => o.type === 'pit' || o.type === 'bog' || o.type === 'gantry' || o.type === 'sandstorm' || o.type === 'icefall' || (o.y !== undefined && o.y + o.h >= GROUND_Y - 2);
  const ceilish = (o) => o.type === 'ceilingSpike' || o.type === 'ceilingWall' || o.type === 'ceilingPit' || o.type === 'swing';
  const groundCands = obs.filter(groundish);
  const ceilCands = obs.filter(ceilish);
  const ceilingHazard = zoneIndex === HAZARD.lavaZone || (groundCands.length === 0 && ceilCands.length > 0);
  if (ceilingHazard) {
    if (ceilCands.length === 0) {
      // 岩漿區卻只有通用尖刺（在岩漿上）：在安全的天花板車道放一枚位置刁鑽的誘惑金幣
      return { x: Math.round(SPAWN.x + 90 + rng() * 170), y: Math.round(CEILING_Y + 100 + rng() * 62), r: COIN.radius + 1, taken: false, bait: true };
    }
    const o = ceilCands[Math.floor(rng() * ceilCands.length)];
    const hh = o.type === 'swing' ? 56 : o.type === 'ceilingPit' ? 46 : o.h;
    const skill = rng() < 0.5;
    const x = o.x + o.w / 2 + (rng() - 0.5) * o.w * 0.3;
    const y = skill
      ? clamp(CEILING_Y + hh + 66 + rng() * 28, CEILING_Y + 70, GROUND_Y - 110)
      : clamp(CEILING_Y + 24 + rng() * 18, CEILING_Y + 12, CEILING_Y + 60);
    return { x: Math.round(x), y: Math.round(y), r: COIN.radius + 1, taken: false, bait: true };
  }
  if (groundCands.length === 0) return null;
  const o = groundCands[Math.floor(rng() * groundCands.length)];
  const top = o.type === 'pit' || o.type === 'bog' ? GROUND_Y : Math.min(o.y, GROUND_Y);
  const skill = rng() < 0.5;
  const x = o.x + o.w / 2 + (rng() - 0.5) * o.w * 0.3;
  const y = skill
    ? clamp(top - 96 - rng() * 30, 190, GROUND_Y - 80)
    : clamp(top - 18 - rng() * 10, 150, GROUND_Y - 16);
  return { x: Math.round(x), y: Math.round(y), r: COIN.radius + 1, taken: false, bait: true };
}

export class Spawner {
  constructor(rng = Math.random) {
    this.rng = rng;
    this.powerupScale = 1; // 第十二版：天賦「幸運星」縮短道具間隔的比例（1 = 無加成；0.7 = −30%）
    this.reset();
  }

  // 第十二版：設定道具間隔倍率（由 World.setTalents 依幸運星等級換算；不影響其他生成）
  setPowerupScale(scale) {
    const n = Number(scale);
    this.powerupScale = Number.isFinite(n) ? Math.max(0.2, Math.min(1.5, n)) : 1;
    return this.powerupScale;
  }

  reset() {
    this.gap = 300; // 距離下一次生成還剩多少 px 的位移
    this.gapTotal = 520;
    this.powerCooldown = POWERUP.firstDelay * this.powerupScale;
    this.chestCooldown = CHEST.firstDelay;
    this.tunnelCooldown = TUNNEL.firstDelay;
    this.baitCooldown = BAIT.firstDelay;
    this.spawnedCount = 0;
    this.lastPattern = null;
    this.pendingFree = null; // 第十版：下一個空隙的隨機金幣編隊
    return this;
  }

  gapDuration(difficulty) {
    const d = Math.min(1, Math.max(0, difficulty));
    const min = lerp(SPAWN.gapTimeMin.early, SPAWN.gapTimeMin.late, d);
    const max = lerp(SPAWN.gapTimeMax.early, SPAWN.gapTimeMax.late, d);
    return min + this.rng() * max;
  }

  // 回傳本幀新生成的物件（座標已是世界座標）。由 World 加入場景。
  // options：{ canSpawnPowerup, zone, zoneLevel, blockedPowerups }
  //   zone      = 目前背景區域索引（0..5），決定抽哪一區的專屬圖樣
  //   zoneLevel = 已解鎖的區域層級（累計），決定道具池與新道具解鎖
  update(dt, speed, difficulty, options = {}) {
    const out = { obstacles: [], coins: [], powerups: [], chests: [], tunnels: [] };
    const dx = speed * dt;
    if (dx <= 0) return out;
    const zoneIndex = options.zone ?? 0;
    const zoneLevel = options.zoneLevel ?? zoneIndex;

    this.gap -= dx;
    if (this.powerCooldown > 0) this.powerCooldown -= dx;
    if (this.chestCooldown > 0) this.chestCooldown -= dx;
    if (this.tunnelCooldown > 0) this.tunnelCooldown -= dx;
    if (this.baitCooldown > 0) this.baitCooldown -= dx;

    if (this.gap <= 0) {
      // 第一個障礙固定是單一尖刺，讓玩家有暖身時間。
      const id = this.spawnedCount === 0 ? 'spike' : pickPattern(this.rng, difficulty, zoneIndex);
      const built = PATTERNS[id].build(SPAWN.x);
      // 同一個圖樣裡共用 phaseGroup 的動態障礙（例如雙沙暴噴柱）使用同一個隨機相位
      const phases = {};
      for (const o of built.obstacles) {
        if (o.phaseGroup) {
          if (!(o.phaseGroup in phases)) phases[o.phaseGroup] = this.rng() * o.period;
          o.phase = phases[o.phaseGroup];
        }
      }
      out.obstacles.push(...built.obstacles);
      out.coins.push(...built.coins);

      this.gapTotal = this.gapDuration(difficulty) * speed;
      // 大型環境陷阱（沙塵暴、冰瀑、輸送帶、泥沼）比一般圖樣寬很多：
      // 針對超寬的圖樣額外補上「寬度 − 160px」的間距，讓陷阱結束後仍有足夠反應距離。
      const builtWidth = built.obstacles.reduce((m, o) => Math.max(m, o.x + o.w), 0) - SPAWN.x;
      const extra = Math.max(0, builtWidth - 160);
      this.gap += this.gapTotal + extra;
      this.spawnedCount += 1;
      this.lastPattern = id;

      // 第十版：在空隙中段排定一段隨機金幣編隊（位置與形狀每段都不同）
      // 第十一版：只有 FREE_COINS.chance 的空隙會補上自由金幣編隊（金幣總量減少）
      this.pendingFree = this.gapTotal > 460 && this.rng() < FREE_COINS.chance
        ? { triggerGap: this.gap * (0.34 + this.rng() * 0.24), offset: this.rng() * 70 }
        : null;

      // 第十版：誘惑金幣——放在危險旁的紅金色高分金幣（技巧餌／陷阱餌）
      if (this.baitCooldown <= 0) {
        const bait = buildBaitCoin(this.rng, built, zoneIndex);
        if (bait) {
          out.coins.push(bait);
          this.baitCooldown = randRange(this.rng, BAIT.respawnMin, BAIT.respawnMax);
        } else {
          this.baitCooldown = 420;
        }
      }
    }

    // 第十版：空隙中段的隨機金幣編隊
    if (this.pendingFree && this.gap > 0 && this.gap <= this.pendingFree.triggerGap) {
      out.coins.push(...buildFreeCoins(this.rng, SPAWN.x + 30 + this.pendingFree.offset, zoneIndex));
      this.pendingFree = null;
    }

    // 第十版：寶箱（稀有、需要小跳）與地道口（地面地道／天花板地道）——各自錯開在空隙的不同位置
    if (this.chestCooldown <= 0 && this.gap > 0 && this.gap <= this.gapTotal * 0.36 && this.gap >= this.gapTotal * 0.2) {
      const ceilingChest = zoneIndex === HAZARD.lavaZone;
      out.chests.push({
        x: SPAWN.x + 36,
        y: ceilingChest ? CEILING_Y + CHEST.ceilingRise : GROUND_Y - CHEST.rise,
        w: CHEST.width,
        h: CHEST.height,
        taken: false,
      });
      this.chestCooldown = randRange(this.rng, CHEST.respawnMin, CHEST.respawnMax);
    }
    if (this.tunnelCooldown <= 0 && this.gap > 0 && this.gap <= this.gapTotal * 0.7 && this.gap >= this.gapTotal * 0.58) {
      if (this.rng() < TUNNEL.chance) {
        // 火山區地面是岩漿 → 只開「天花板地道」；雷雲區天花板帶電 → 只開「地面地道」；其他區域隨機。
        const lane = zoneIndex === HAZARD.lavaZone ? 'ceiling' : zoneIndex === HAZARD.stormZone ? 'ground' : (this.rng() < 0.5 ? 'ground' : 'ceiling');
        out.tunnels.push({
          lane,
          x: SPAWN.x + 60,
          y: lane === 'ground' ? GROUND_Y - TUNNEL.height : CEILING_Y,
          w: TUNNEL.width,
          h: TUNNEL.height,
          taken: false,
        });
        this.tunnelCooldown = randRange(this.rng, TUNNEL.respawnMin, TUNNEL.respawnMax);
      } else {
        this.tunnelCooldown = randRange(this.rng, TUNNEL.retryMin, TUNNEL.retryMax);
      }
    }

    // 道具安排在兩個障礙物中間（約間隔的一半），避免和障礙物重疊。
    const powerupReady =
      options.canSpawnPowerup === true &&
      this.powerCooldown <= 0 &&
      this.gap > 0 &&
      this.gap <= this.gapTotal * 0.5;
    if (powerupReady) {
      const type = pickPowerup(this.rng, zoneLevel, options.blockedPowerups || []);
      if (type) {
        out.powerups.push({
          type,
          x: SPAWN.x + 20,
          y: GROUND_Y - POWERUP.height,
          r: POWERUP.radius,
          taken: false,
        });
        this.powerCooldown = randRange(this.rng, POWERUP.respawnMin, POWERUP.respawnMax) * this.powerupScale; // 第十二版：幸運星縮短間隔
      }
    }

    return out;
  }
}
