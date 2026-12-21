// 畫面渲染：低飽和、柔和護眼的程式化美術（不依賴任何圖片檔）。
// - 六個背景區域（月夜港灣／暮色沙丘／霧之森林／極光雪原／熔岩火山／雷電雲海），每 1,200 公尺切換並平滑淡入。
// - Renderer 只「讀取」World 的狀態來畫圖，不修改遊戲邏輯。

import { CEILING_Y, GROUND_Y, HAZARD, PLAYER, SKINS, TUNNEL, VIEW, ZONE } from '../config.js';
import { clamp, lerp, mulberry32 } from '../core/math.js';
import { MODE } from '../game/world.js';
import { zoneIndexAt, zoneLevelAt } from '../game/zones.js';

const W = VIEW.width;
const H = VIEW.height;
const TAU = Math.PI * 2;

// ---------- 小工具 ----------
function hexToRgb(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function rgba(hex, a) {
  const [r, g, b] = hexToRgb(hex);
  return `rgba(${r}, ${g}, ${b}, ${a})`;
}

function roundRect(ctx, x, y, w, h, r) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

function starPath(ctx, cx, cy, outer, inner, rot = -Math.PI / 2) {
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 === 0 ? outer : inner;
    const a = rot + (i * Math.PI) / 5;
    const x = cx + Math.cos(a) * r;
    const y = cy + Math.sin(a) * r;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
}

// ============================================================ 背景美術設定
// 每個區域一組低飽和配色：天空 4 段漸層、地平線、地面 3 段、格線顏色、天體。
const ENV_TRAP_TYPES = new Set(['bog', 'gantry', 'sandstorm', 'icefall']);

const ZONE_ART = [
  {
    kind: 'harbor', name: '月夜港灣',
    sky: ['#04070f', '#0a1526', '#122438', '#1d3546'],
    horizon: '#8fb7c4', horizonAlpha: 0.5, horizonGlow: 6,
    ground: ['#0b1926', '#050c15', '#02060c'],
    grid: '143, 183, 196', gridAlpha: 0.095,
    ceiling: { top: '#03060c', bottom: '#091624', edge: '#8fb7c4' },
    starsAlpha: 0.55, starsFrac: 0.7,
    celestial: { type: 'moon', x: 962, y: 226, r: 62, top: '#ece7d6', bottom: '#b3b2a4', halo: '198, 216, 226', haloAlpha: 0.10 },
  },
  {
    kind: 'dunes', name: '暮色沙丘',
    sky: ['#140d1e', '#26162c', '#442536', '#6c3c42'],
    horizon: '#d39a72', horizonAlpha: 0.48, horizonGlow: 5,
    ground: ['#23151f', '#120b12', '#08050a'],
    grid: '211, 154, 114', gridAlpha: 0.08,
    ceiling: { top: '#0f0917', bottom: '#1f1222', edge: '#d39a72' },
    starsAlpha: 0.22, starsFrac: 0.4,
    celestial: { type: 'sun', x: 945, y: 392, r: 116, top: '#eab27c', bottom: '#b3626f', halo: '226, 150, 100', haloAlpha: 0.10, band: '44, 23, 36' },
  },
  {
    kind: 'forest', name: '霧之森林',
    sky: ['#040c0b', '#091715', '#0f221f', '#17302b'],
    horizon: '#8ab5a4', horizonAlpha: 0.42, horizonGlow: 5,
    ground: ['#0c1c19', '#07110f', '#030807'],
    grid: '138, 181, 164', gridAlpha: 0.08,
    ceiling: { top: '#030908', bottom: '#0a1716', edge: '#8ab5a4' },
    starsAlpha: 0.2, starsFrac: 0.3,
    celestial: { type: 'mistmoon', x: 985, y: 216, r: 44, top: '#d3ddd3', bottom: '#93a89b', halo: '170, 200, 186', haloAlpha: 0.07 },
  },
  {
    kind: 'snow', name: '極光雪原',
    sky: ['#040813', '#081226', '#0e1c36', '#152846'],
    horizon: '#9db8dc', horizonAlpha: 0.48, horizonGlow: 6,
    ground: ['#0f1c32', '#091324', '#040811'],
    grid: '157, 184, 220', gridAlpha: 0.08,
    ceiling: { top: '#03060f', bottom: '#0a1528', edge: '#9db8dc' },
    starsAlpha: 0.5, starsFrac: 0.65,
    celestial: { type: 'aurora', x: 1042, y: 166, r: 32, top: '#dfe7ef', bottom: '#a9b8c8', halo: '160, 190, 220', haloAlpha: 0.07 },
  },
  {
    // 第九版：熔岩火山——地面是岩漿，只能走天花板
    kind: 'volcano', name: '熔岩火山',
    sky: ['#0c0607', '#1d0b0c', '#36120f', '#5b1f12'],
    horizon: '#ff8a4c', horizonAlpha: 0.62, horizonGlow: 8,
    ground: ['#3a1410', '#1c0a08', '#0b0404'],
    grid: '255, 138, 76', gridAlpha: 0.08,
    ceiling: { top: '#0b0506', bottom: '#24100d', edge: '#ff8a4c' },
    starsAlpha: 0.16, starsFrac: 0.3,
    celestial: { type: 'none', x: 0, y: 0, r: 0, top: '#000000', bottom: '#000000', halo: '255, 138, 76', haloAlpha: 0 },
  },
  {
    // 第九版：雷電雲海（相反設計）——天花板帶電雷雲，只能待在地面
    kind: 'storm', name: '雷電雲海',
    sky: ['#040714', '#0a1230', '#16204a', '#2a2f66'],
    horizon: '#9fb0ff', horizonAlpha: 0.55, horizonGlow: 6,
    ground: ['#142250', '#0b1332', '#050a1e'],
    grid: '159, 176, 255', gridAlpha: 0.085,
    ceiling: { top: '#04050d', bottom: '#121a3c', edge: '#a9b8ff' },
    starsAlpha: 0.35, starsFrac: 0.45,
    celestial: { type: 'moon', x: 1000, y: 228, r: 46, top: '#d7def5', bottom: '#9aa5cc', halo: '160, 180, 255', haloAlpha: 0.07 },
  },
];

// ---------- 程式化背景資料 ----------
function makeStars() {
  const rng = mulberry32(777);
  return Array.from({ length: 110 }, () => ({
    x: rng() * W,
    y: rng() * 460,
    r: 0.6 + rng() * 1.3,
    phase: rng() * TAU,
    speed: 0.4 + rng() * 1.3,
    color: rng() < 0.3 ? '#d9d2e6' : '#dfe8f2',
  }));
}

function makeCity(seed, opts) {
  const rng = mulberry32(seed);
  const buildings = [];
  let x = 0;
  while (x < opts.tileW) {
    const w = Math.round(lerp(opts.minW, opts.maxW, rng()));
    const h = Math.round(lerp(opts.minH, opts.maxH, rng()));
    const windows = [];
    if (opts.windowChance > 0) {
      const cols = Math.max(1, Math.floor((w - 14) / 15));
      const rows = Math.max(1, Math.floor((h - 22) / 20));
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          if (rng() < opts.windowChance) {
            windows.push({
              x: 8 + c * 15,
              y: 14 + r * 20,
              w: 6,
              h: 8,
              color: opts.windowColors[Math.floor(rng() * opts.windowColors.length)],
            });
          }
        }
      }
    }
    buildings.push({ x, w, h, windows });
    x += w + Math.round(lerp(opts.gapMin, opts.gapMax, rng()));
  }
  return { buildings, tileW: opts.tileW, color: opts.color };
}

function makeMesas(seed, tileW) {
  const rng = mulberry32(seed);
  const mesas = [];
  let x = 30;
  while (x < tileW - 170) {
    const w = 96 + rng() * 170;
    const h = 34 + rng() * 66;
    mesas.push({ x, w, h, top: w * 0.14 });
    x += w + 100 + rng() * 170;
  }
  return { mesas, tileW };
}

function makeForestLayer(seed, { tileW, count, minH, maxH, minW, maxW, color, factor }) {
  const rng = mulberry32(seed);
  const trees = [];
  for (let i = 0; i < count; i++) {
    trees.push({
      x: (i + 0.15 + rng() * 0.7) * (tileW / count),
      h: lerp(minH, maxH, rng()),
      w: lerp(minW, maxW, rng()),
      type: rng() < 0.62 ? 0 : 1,
    });
  }
  return { trees, tileW, color, factor };
}

// 山脊高度：以週期函數疊加，可無限捲動且不會有接縫
function ridgeHeight(x, p) {
  const t = x / p.period;
  return (
    p.base +
    p.a1 * (0.5 + 0.5 * Math.sin(TAU * t + p.ph1)) +
    p.a2 * (0.5 + 0.5 * Math.sin(TAU * 3 * t + p.ph2)) +
    p.a3 * Math.pow(Math.abs(Math.sin(TAU * 5 * t + p.ph3)), 1.5)
  );
}

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.dpr = 1;
    this.resize();
    window.addEventListener('resize', () => this.resize());

    this.animTime = 0;
    this.idleScroll = 0;
    this.particles = [];
    this.floaters = []; // 飄浮提示文字（險過 +15、FEVER!、連擊 ×N、×2／×4…）
    this.shake = 0;
    this.flash = 0;
    this.flashColor = '#d06868';

    // ---- 預先產生各區域的幾何資料 ----
    this.stars = makeStars();
    this.harbor = {
      far: makeCity(101, {
        tileW: 1700, minW: 46, maxW: 108, minH: 64, maxH: 220, gapMin: 6, gapMax: 32,
        color: '#152c40', windowChance: 0, windowColors: [],
      }),
      mid: makeCity(202, {
        tileW: 1700, minW: 58, maxW: 128, minH: 110, maxH: 300, gapMin: 8, gapMax: 30,
        color: '#0d1f31', windowChance: 0.09,
        windowColors: ['rgba(226, 188, 118, 0.50)', 'rgba(226, 188, 118, 0.30)', 'rgba(143, 183, 196, 0.26)'],
      }),
      near: makeCity(303, {
        tileW: 1700, minW: 68, maxW: 146, minH: 64, maxH: 198, gapMin: 14, gapMax: 44,
        color: '#081420', windowChance: 0.12,
        windowColors: ['rgba(226, 188, 118, 0.46)', 'rgba(226, 188, 118, 0.26)', 'rgba(143, 183, 196, 0.22)'],
      }),
    };
    this.mesas = makeMesas(404, 1700);
    this.forest = [
      makeForestLayer(511, { tileW: 1600, count: 16, minH: 150, maxH: 250, minW: 62, maxW: 100, color: '#17342f', factor: 0.10 }),
      makeForestLayer(522, { tileW: 1550, count: 13, minH: 200, maxH: 320, minW: 80, maxW: 128, color: '#0f2724', factor: 0.22 }),
      makeForestLayer(533, { tileW: 1500, count: 9, minH: 170, maxH: 270, minW: 96, maxW: 152, color: '#0a1c1a', factor: 0.40 }),
    ];
    this.ridges = [
      { color: '#1b2c4a', snow: 'rgba(205, 220, 238, 0.16)', factor: 0.07, base: 96, a1: 105, a2: 42, a3: 28, period: 1700, ph1: 0.4, ph2: 1.7, ph3: 0.9 },
      { color: '#12213d', snow: 'rgba(205, 220, 238, 0.15)', factor: 0.17, base: 56, a1: 88, a2: 38, a3: 24, period: 1500, ph1: 2.1, ph2: 0.3, ph3: 2.2 },
      { color: '#0b1730', snow: 'rgba(205, 220, 238, 0.13)', factor: 0.34, base: 22, a1: 58, a2: 24, a3: 18, period: 1300, ph1: 1.2, ph2: 2.6, ph3: 1.4 },
    ];
    const rng = mulberry32(909);
    this.fireflies = Array.from({ length: 18 }, () => ({
      x: rng() * W,
      y: 290 + rng() * 260,
      phase: rng() * TAU,
      amp: 10 + rng() * 22,
      speed: 0.3 + rng() * 0.5,
      drift: 5 + rng() * 9,
    }));
    this.snowflakes = Array.from({ length: 64 }, () => ({
      x: rng() * W,
      y: rng() * H,
      r: 0.9 + rng() * 1.5,
      vy: 16 + rng() * 26,
      vx: -6 - rng() * 12,
      phase: rng() * TAU,
    }));
    // ---- 第九版：火山與雷雲的氛圍粒子（固定種子，重現性佳） ----
    const rng9 = mulberry32(9091);
    this.embers = Array.from({ length: 28 }, () => ({
      x: rng9() * W, y: rng9() * 440, r: 0.9 + rng9() * 1.8,
      speed: 20 + rng9() * 46, drift: -14 - rng9() * 26, phase: rng9() * TAU,
    }));
    this.lavaBubbles = Array.from({ length: 26 }, () => ({
      x: rng9() * 1600, r: 18 + rng9() * 44, speed: 0.5 + rng9() * 1.1, phase: rng9() * TAU,
    }));
    this.stormPuffs = Array.from({ length: 24 }, () => ({
      x: rng9() * 1700, y: 126 + rng9() * 250, rx: 46 + rng9() * 86, ry: 13 + rng9() * 24,
      speed: 0.04 + rng9() * 0.09, alpha: 0.10 + rng9() * 0.15, layer: rng9() < 0.5 ? 0 : 1,
    }));
    // ---- 第十版：寶藏地道（金窟地圖）的預先產生幾何 ----
    const rng10 = mulberry32(10101);
    const gemColors = ['#ffe08a', '#ffb46b', '#8ff0e0', '#ff9fc4', '#c7b3ff'];
    this.tunnelCrystals = Array.from({ length: 30 }, () => ({
      x: rng10() * 1560, y: 150 + rng10() * 400, s: 1.5 + rng10() * 3.4,
      factor: 0.12 + rng10() * 0.16, color: gemColors[Math.floor(rng10() * gemColors.length)],
      alpha: 0.35 + rng10() * 0.4, speed: 0.5 + rng10() * 1.4, phase: rng10() * TAU,
    }));
    this.tunnelRibs = Array.from({ length: 10 }, (_, i) => ({
      x: i * 130 + rng10() * 30, rx: 150 + rng10() * 40, ry: 360 + rng10() * 40, w: 5 + rng10() * 6, alpha: rng10(),
    }));
    this.tunnelHang = Array.from({ length: 22 }, () => ({
      x: rng10() * 1400, len: 18 + rng10() * 46, w: 5 + rng10() * 7,
      color: gemColors[Math.floor(rng10() * gemColors.length)],
    }));
    this.tunnelFloor = Array.from({ length: 20 }, () => ({
      x: rng10() * 1320, len: 12 + rng10() * 30, w: 5 + rng10() * 8,
      color: gemColors[Math.floor(rng10() * gemColors.length)],
    }));
    this.tunnelSparks = Array.from({ length: 34 }, () => ({
      x: rng10() * 1320, y: 140 + rng10() * 440, r: 0.9 + rng10() * 1.6,
      vx: (rng10() - 0.5) * 16, speed: 0.4 + rng10() * 1.2, phase: rng10() * TAU,
    }));
    // 車道切換（上天花板／壓扁）的轉場動畫狀態
    this.poseFeetY = GROUND_Y;
    this.poseTween = null;
  }

  resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.dpr = dpr;
    this.canvas.width = Math.round(W * dpr);
    this.canvas.height = Math.round(H * dpr);
  }

  resetEffects() {
    this.particles.length = 0;
    this.floaters.length = 0;
    this.shake = 0;
    this.flash = 0;
    this.poseFeetY = GROUND_Y;
    this.poseTween = null;
  }

  addFloater(text, x, y, color = '#ffffff', size = 16, life = 0.95) {
    this.floaters.push({ text, x, y, color, size, life, max: life });
    if (this.floaters.length > 28) this.floaters.splice(0, this.floaters.length - 28);
  }

  // ---------- 粒子 ----------
  emit(x, y, count, opts = {}) {
    const {
      color = '#ffffff',
      colors = null,
      speedMin = 40,
      speedMax = 180,
      sizeMin = 1.5,
      sizeMax = 3.5,
      life = 0.45,
      gravity = 480,
      angle = null,
      spread = TAU,
    } = opts;
    for (let i = 0; i < count; i++) {
      const a = angle === null ? Math.random() * TAU : angle + (Math.random() - 0.5) * spread;
      const s = lerp(speedMin, speedMax, Math.random());
      const l = life * (0.6 + Math.random() * 0.6);
      this.particles.push({
        x,
        y,
        vx: Math.cos(a) * s,
        vy: Math.sin(a) * s,
        life: l,
        max: l,
        size: lerp(sizeMin, sizeMax, Math.random()),
        color: colors ? colors[Math.floor(Math.random() * colors.length)] : color,
        gravity,
      });
    }
    if (this.particles.length > 420) this.particles.splice(0, this.particles.length - 420);
  }

  // 將遊戲事件轉成柔和、少量的視覺回饋（降低色彩與閃光強度，避免眼睛疲勞）
  processEvents(events, world) {
    const p = world.player;
    const cx = p.x + PLAYER.width / 2;
    const torsoY = p.lane === 'ceiling' ? p.y + p.height / 2 : p.y - p.height / 2;
    for (const ev of events) {
      switch (ev.type) {
        case 'flipCeiling':
          this.poseTween = { fromY: this.poseFeetY, toY: CEILING_Y, t: 0, dur: 0.14 };
          this.emit(cx, CEILING_Y + 6, 9, { colors: ['#9fd8e4', '#c9e8ee', '#e9f4f6'], speedMin: 30, speedMax: 140, life: 0.32, gravity: -40, angle: Math.PI / 2, spread: Math.PI * 0.9 });
          break;
        case 'flatten':
          this.poseTween = { fromY: this.poseFeetY, toY: GROUND_Y, t: 0, dur: 0.14 };
          this.emit(cx, GROUND_Y - 4, 9, { colors: ['#e8cfa0', '#e0b784', '#f0e2c8'], speedMin: 40, speedMax: 160, life: 0.3, gravity: 140, angle: -Math.PI / 2, spread: Math.PI * 1.2 });
          break;
        case 'jump':
          this.emit(cx, p.y, 6, { color: '#bfe3ea', speedMin: 30, speedMax: 120, sizeMin: 1.5, sizeMax: 3.5, life: 0.3, gravity: 280, angle: p.lane === 'ceiling' ? Math.PI / 2 : -Math.PI / 2, spread: Math.PI * 0.9 });
          break;
        case 'doubleJump':
          this.emit(cx, p.y, 12, { colors: ['#9fd8e4', '#c9e8ee', '#e9f4f6'], speedMin: 70, speedMax: 190, life: 0.36, gravity: 120 });
          break;
        case 'land':
          this.emit(cx, p.y + (p.lane === 'ceiling' ? 2 : -2), 5, { colors: ['#b9d6de', '#8fb0c0', '#e6eef0'], speedMin: 25, speedMax: 100, life: 0.28, gravity: p.lane === 'ceiling' ? -160 : 230, angle: p.lane === 'ceiling' ? Math.PI / 2 : -Math.PI / 2, spread: Math.PI * 1.1 });
          break;
        case 'coin':
          this.emit(ev.x, ev.y, 7, { colors: ['#f0d68c', '#f6e7bb', '#dcb660'], speedMin: 40, speedMax: 170, sizeMin: 1.5, sizeMax: 3.2, life: 0.4, gravity: 160 });
          if (ev.gain > 1) {
            this.addFloater(`×${ev.gain}`, ev.x, ev.y - 12, ev.fever ? '#ffd27a' : '#f7e9bc', ev.gain >= 4 ? 19 : 15, 0.75);
          }
          break;
        case 'combo':
          this.emit(cx, torsoY, 12, { colors: ['#f6e7bb', '#f0d68c', '#ffffff'], speedMin: 60, speedMax: 200, life: 0.5, gravity: 60 });
          this.addFloater(`連擊 ×${ev.combo}`, cx, torsoY - 60, '#f6e7bb', 15, 0.9);
          break;
        case 'fever':
          this.emit(cx, torsoY, 26, { colors: ['#ffcf6b', '#ffe4a6', '#ff9d5c', '#ffffff'], speedMin: 80, speedMax: 300, sizeMin: 2, sizeMax: 5, life: 0.7, gravity: 80 });
          this.addFloater('FEVER! 金幣狂熱 ×2', cx, torsoY - 78, '#ffd27a', 22, 1.5);
          this.flash = Math.max(this.flash, 0.1);
          this.flashColor = '#ffbe6a';
          this.shake = Math.max(this.shake, 0.16);
          break;
        case 'graze':
          this.emit(ev.x, ev.y, 8, { colors: ['#bff0ff', '#e6faff', '#ffffff'], speedMin: 50, speedMax: 190, sizeMin: 1.4, sizeMax: 3, life: 0.35, gravity: 40 });
          this.addFloater(`險過 +${ev.bonus ?? 15}`, cx, torsoY - 52, '#c6f2ff', 14, 0.85);
          break;
        case 'dash':
          this.emit(cx, torsoY, 24, { colors: ['#ffb36b', '#ffd39a', '#ff8f5c', '#fff0d6'], speedMin: 90, speedMax: 320, sizeMin: 2, sizeMax: 5, life: 0.55, gravity: -40, angle: Math.PI, spread: Math.PI * 1.1 });
          this.addFloater('衝刺暴走！', cx, torsoY - 66, '#ffc48a', 21, 1.2);
          this.flash = Math.max(this.flash, 0.12);
          this.flashColor = '#ff9d5c';
          this.shake = Math.max(this.shake, 0.2);
          break;
        case 'revive':
          this.emit(ev.x ?? cx, ev.y ?? torsoY, 26, { colors: ['#ffe1b8', '#ffcf6b', '#9fe3b0', '#ffffff'], speedMin: 70, speedMax: 280, sizeMin: 1.8, sizeMax: 4.5, life: 0.7, gravity: 40 });
          this.addFloater('復活！', cx, torsoY - 68, '#ffe1b8', 22, 1.4);
          this.flash = Math.max(this.flash, 0.1);
          this.flashColor = '#ffcf6b';
          break;
        case 'feather':
          // 撿到不死鳥之羽：暖橘色火花向上飄
          this.emit(ev.x ?? cx, ev.y ?? torsoY, 16, { colors: ['#ffb27a', '#ffd9a8', '#ff8a5c', '#ffffff'], speedMin: 50, speedMax: 220, life: 0.55, gravity: -40 });
          break;
        case 'phoenix':
          // 不死鳥重生：火焰爆發＋「不死鳥重生！」飄字
          this.emit(ev.x ?? cx, ev.y ?? torsoY, 30, { colors: ['#ff8a5c', '#ffb27a', '#ffd98a', '#ffffff'], speedMin: 80, speedMax: 320, sizeMin: 2, sizeMax: 5.2, life: 0.75, gravity: -60 });
          this.addFloater('不死鳥重生！', cx, torsoY - 72, '#ffcf9a', 22, 1.4);
          this.flash = Math.max(this.flash, 0.12);
          this.flashColor = '#ff9d5c';
          this.shake = Math.max(this.shake, 0.2);
          break;
        case 'lava':
          // 火山岩漿燙傷
          this.emit(ev.x ?? cx, ev.y ?? GROUND_Y - 12, 16, { colors: ['#ff8a4c', '#ffb36b', '#ffe0a8', '#8a2a1a'], speedMin: 50, speedMax: 230, sizeMin: 1.5, sizeMax: 4.2, life: 0.55, gravity: -160, angle: -Math.PI / 2, spread: Math.PI * 1.2 });
          this.addFloater('岩漿燙！', cx, torsoY - 56, '#ffb07a', 17, 1.0);
          this.shake = Math.max(this.shake, 0.22);
          break;
        case 'storm':
          // 雷雲觸電
          this.emit(ev.x ?? cx, ev.y ?? CEILING_Y + 12, 18, { colors: ['#cfd9ff', '#9fb0ff', '#ffffff', '#ffe66d'], speedMin: 70, speedMax: 300, sizeMin: 1.4, sizeMax: 3.8, life: 0.4, gravity: 120 });
          this.addFloater('觸電！', cx, torsoY - 56, '#cfd9ff', 17, 1.0);
          this.flash = Math.max(this.flash, 0.14);
          this.flashColor = '#cfd9ff';
          this.shake = Math.max(this.shake, 0.22);
          break;
        case 'bait':
          // 第十版：誘惑金幣（紅金色）——火花更紅更亮，飄字標明額外加分
          this.emit(ev.x ?? cx, ev.y ?? torsoY, 12, { colors: ['#ff9d6a', '#ffd08a', '#ff6a7a', '#fff0d8'], speedMin: 60, speedMax: 230, sizeMin: 1.6, sizeMax: 3.8, life: 0.45, gravity: 120 });
          this.addFloater(`誘惑金幣 +${ev.bonus ?? 20}`, ev.x ?? cx, (ev.y ?? torsoY) - 26, '#ffb07a', 15, 0.9);
          break;
        case 'chest':
          // 第十版：寶箱打開——金色旋風噴發＋「寶箱 +20」飄字
          this.emit(ev.x ?? cx, ev.y ?? torsoY, 26, { colors: ['#ffe08a', '#ffc46b', '#fff3d0', '#ff9d5c'], speedMin: 90, speedMax: 330, sizeMin: 2, sizeMax: 4.6, life: 0.65, gravity: 180 });
          this.addFloater(`寶箱 +${ev.coins ?? 20} 金幣`, ev.x ?? cx, (ev.y ?? torsoY) - 40, '#ffe08a', 18, 1.15);
          this.flash = Math.max(this.flash, 0.09);
          this.flashColor = '#ffd88a';
          break;
        case 'coinRain':
          // 第十版：金幣雨來襲
          this.addFloater('金幣雨來襲！', cx, 200, '#ffe08a', 22, 1.6);
          this.emit(W * 0.5, 190, 24, { colors: ['#ffe08a', '#fff3c4', '#ffc46b', '#ffffff'], speedMin: 60, speedMax: 300, life: 0.8, gravity: 180 });
          this.flash = Math.max(this.flash, 0.07);
          this.flashColor = '#ffe08a';
          break;
        case 'tunnelEnter':
          // 第十版：進入寶藏地道——角色落回地面（地道的地面），暖金粒子與飄字
          this.poseTween = { fromY: this.poseFeetY, toY: GROUND_Y, t: 0, dur: 0.16 };
          this.emit(cx, torsoY, 26, { colors: ['#8ff0e0', '#ffe08a', '#fff3d0', '#ffffff'], speedMin: 70, speedMax: 300, life: 0.65, gravity: 60 });
          this.addFloater('進入寶藏地道！', cx, 236, '#ffe08a', 22, 1.5);
          this.flash = Math.max(this.flash, 0.10);
          this.flashColor = '#ffe0a0';
          break;
        case 'tunnelExit':
          this.poseTween = { fromY: this.poseFeetY, toY: GROUND_Y, t: 0, dur: 0.14 };
          this.emit(cx, torsoY, 22, { colors: ['#ffe08a', '#fff3d0', '#8ff0e0', '#ffffff'], speedMin: 70, speedMax: 300, life: 0.6, gravity: 40 });
          this.addFloater(`地道探索 +${ev.bonus ?? 200}`, cx, torsoY - 70, '#ffe08a', 20, 1.35);
          this.flash = Math.max(this.flash, 0.08);
          this.flashColor = '#ffe0a0';
          break;
        case 'shield':
          this.emit(ev.x, ev.y, 14, { colors: ['#8fd8c4', '#bce6d8', '#f0faf5'], speedMin: 50, speedMax: 200, life: 0.5, gravity: 40 });
          break;
        case 'magnet':
          this.emit(ev.x, ev.y, 14, { colors: ['#8fb8e8', '#c4daf2', '#f0f6fc'], speedMin: 50, speedMax: 200, life: 0.5, gravity: 40 });
          break;
        case 'star':
          this.emit(ev.x, ev.y, 16, { colors: ['#f0d68c', '#f7e9bc', '#ffffff'], speedMin: 60, speedMax: 220, life: 0.5, gravity: 40 });
          break;
        case 'slow':
          this.emit(ev.x, ev.y, 14, { colors: ['#b9b0e8', '#d9d3f2', '#f0eefb'], speedMin: 40, speedMax: 180, life: 0.55, gravity: 30 });
          break;
        case 'spring':
          this.emit(ev.x, ev.y, 14, { colors: ['#9fe3b0', '#c8f3d2', '#f0fbf3'], speedMin: 50, speedMax: 200, life: 0.5, gravity: -60 });
          break;
        case 'double':
          this.emit(ev.x, ev.y, 14, { colors: ['#f2c66d', '#fbe3a6', '#ffffff'], speedMin: 50, speedMax: 200, life: 0.5, gravity: 40 });
          break;
        case 'smash':
          this.emit(ev.x, ev.y, 16, { colors: ['#d9c6a0', '#d79a86', '#bfa9c9'], speedMin: 70, speedMax: 260, sizeMin: 1.5, sizeMax: 4.5, life: 0.5, gravity: 520 });
          this.shake = Math.max(this.shake, 0.22);
          break;
        case 'shieldBreak':
          this.emit(cx, torsoY, 18, { colors: ['#8fd8c4', '#bce6d8', '#9fd8e4', '#ffffff'], speedMin: 70, speedMax: 280, sizeMin: 1.5, sizeMax: 4.5, life: 0.55, gravity: 300 });
          this.shake = Math.max(this.shake, 0.28);
          this.flash = Math.max(this.flash, 0.16);
          this.flashColor = '#8fd8c4';
          break;
        case 'hit':
          this.emit(cx, torsoY, 28, { colors: ['#e8907a', '#f0c48a', '#f3e2b8', '#ffffff'], speedMin: 90, speedMax: 340, sizeMin: 1.5, sizeMax: 5, life: 0.7, gravity: 620 });
          this.shake = Math.max(this.shake, 0.5);
          this.flash = Math.max(this.flash, 0.28);
          this.flashColor = '#d06868';
          break;
        default:
          break;
      }
    }
  }

  // ---------- 主渲染 ----------
  render(world, dt) {
    const ctx = this.ctx;
    dt = Math.min(Math.max(dt, 0), 0.05);
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);

    const mode = world.mode;
    const playing = mode === MODE.PLAYING;
    if (playing) {
      this.animTime += dt * (world.effectiveSpeed / 480);
    } else if (mode === MODE.MENU) {
      this.animTime += dt;
      this.idleScroll += dt * 70;
    }
    const scroll = mode === MODE.MENU ? this.idleScroll : world.distance;

    // 特效更新（暫停時凍結）
    if (mode !== MODE.PAUSED) {
      this.updateParticles(dt);
      this.updateFloaters(dt);
      this.shake = Math.max(0, this.shake - dt * 2.6);
      this.flash = Math.max(0, this.flash - dt * 2.2);
    }

    // 目前區域與轉場（依距離決定，純邏輯）
    // 轉場方式：舊背景淡出到深色 → 新背景再淡入（不會同時看到兩個天體重疊，視覺更柔和）
    let current = 0;
    let prev = -1;
    let fadeOld = 0;
    let fadeNew = 1;
    if (mode !== MODE.MENU) {
      const level = zoneLevelAt(scroll);
      current = zoneIndexAt(scroll, level);
      const within = scroll - level * ZONE.length;
      if (level > 0 && within < ZONE.transition) {
        prev = (current - 1 + ZONE.count) % ZONE.count;
        const p = clamp(within / ZONE.transition, 0, 1);
        fadeOld = clamp(1 - 2 * p, 0, 1);
        fadeNew = clamp(2 * p - 1, 0, 1);
      }
    }

    ctx.save();
    if (this.shake > 0.001) {
      const amp = this.shake * 9;
      ctx.translate((Math.random() - 0.5) * amp, (Math.random() - 0.5) * amp);
    }

    // 背景：轉場時先鋪一層深色底，舊背景淡出後新背景再淡入；第十版的地道是獨立的「金窟」地圖
    if (world.tunnel) {
      this.drawTunnelScene(world, this.animTime);
    } else if (prev >= 0) {
      ctx.fillStyle = '#05060e';
      ctx.fillRect(0, 0, W, H);
      if (fadeOld > 0.001) this.drawBackground(prev, scroll, this.animTime, fadeOld);
      if (fadeNew > 0.001) this.drawBackground(current, scroll, this.animTime, fadeNew);
    } else {
      this.drawBackground(current, scroll, this.animTime, 1);
    }

    // 只屬於極光雪原的飄雪（轉場時跟著背景淡入淡出）；地道內不下雪
    const snowAlpha = (current === 3 ? fadeNew : 0) + (prev === 3 ? fadeOld : 0);
    if (!world.tunnel && snowAlpha > 0.01) this.drawSnowfall(dt, world, snowAlpha);

    // 第十版：地道入口（發光拱門）畫在金幣與障礙後面，像場景的一部分
    if (world.tunnels) {
      for (const t of world.tunnels) this.drawTunnelGate(t, world);
    }

    // 坑洞與大型環境陷阱（流沙坑、天花板缺口、泥沼、輸送帶、沙塵暴、冰瀑）先畫：
    // 它們是地形的一部分，金幣、角色與其他障礙都疊在它們前面。
    for (const o of world.obstacles) {
      if (o.type === 'pit' || o.type === 'ceilingPit') this.drawPit(o);
      else if (o.type === 'bog') this.drawBog(o, world);
      else if (o.type === 'gantry') this.drawGantry(o, world);
      else if (o.type === 'sandstorm') this.drawSandstorm(o, world);
      else if (o.type === 'icefall') this.drawIcefall(o, world);
    }
    for (const c of world.coins) this.drawCoin(c, world);
    for (const pu of world.powerups) this.drawPowerup(pu, world);
    if (world.chests) {
      for (const ch of world.chests) this.drawChest(ch, world);
    }
    for (const o of world.obstacles) {
      if (!ENV_TRAP_TYPES.has(o.type) && o.type !== 'pit' && o.type !== 'ceilingPit') this.drawObstacle(o, world);
    }

    // 衝刺暴走：畫面高速流線（柔和、低對比，不蓋過角色）
    if (playing && world.player.dash > 0) {
      ctx.save();
      ctx.lineCap = 'round';
      const t = this.animTime;
      for (let k = 0; k < 11; k++) {
        const yy = 160 + ((k * 157) % 420);
        const speed = 1500 + (k % 5) * 260;
        const xx = W + 140 - ((t * speed + k * 271) % (W + 420));
        const len = 34 + (k % 4) * 22;
        ctx.strokeStyle = `rgba(255, 204, 150, ${(0.05 + (k % 3) * 0.022).toFixed(3)})`;
        ctx.lineWidth = 1.6 + (k % 2) * 1.1;
        ctx.beginPath();
        ctx.moveTo(xx, yy);
        ctx.lineTo(xx + len, yy);
        ctx.stroke();
      }
      ctx.restore();
    }

    if (mode === MODE.MENU) {
      this.drawPlayer(world.player, world, true, dt);
    } else if (world.player.alive) {
      this.drawPlayer(world.player, world, false, dt);
    }

    this.drawParticles();
    this.drawFloaters();
    ctx.restore();

    if (this.flash > 0.001) {
      ctx.save();
      ctx.globalAlpha = Math.min(0.2, this.flash);
      ctx.fillStyle = this.flashColor;
      ctx.fillRect(0, 0, W, H);
      ctx.restore();
    }
  }

  updateFloaters(dt) {
    if (this.floaters.length === 0) return;
    for (const f of this.floaters) {
      f.life -= dt;
      f.y -= 42 * dt;
    }
    this.floaters = this.floaters.filter((f) => f.life > 0);
  }

  updateParticles(dt) {
    const alive = [];
    for (const p of this.particles) {
      p.life -= dt;
      if (p.life <= 0) continue;
      p.vy += p.gravity * dt;
      p.vx *= 1 - Math.min(0.9, 1.6 * dt);
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      alive.push(p);
    }
    this.particles = alive;
  }

  // ============================================================ 背景：各區域
  drawBackground(zoneIdx, scroll, time, alpha) {
    if (alpha <= 0.001) return;
    const ctx = this.ctx;
    const art = ZONE_ART[zoneIdx];
    ctx.save();
    ctx.globalAlpha = alpha;
    this.drawSky(art);
    this.drawStars(art, time);
    if (art.kind === 'harbor') {
      this.drawCelestial(art, time);
      this.drawCityLayer(this.harbor.far, scroll, 0.05);
      this.drawCityLayer(this.harbor.mid, scroll, 0.13);
      this.drawCityLayer(this.harbor.near, scroll, 0.28);
    } else if (art.kind === 'dunes') {
      this.drawCelestial(art, time);
      this.drawMesas(scroll);
      this.drawDunes(scroll);
    } else if (art.kind === 'forest') {
      this.drawCelestial(art, time);
      this.drawForest(scroll, time);
    } else if (art.kind === 'snow') {
      this.drawAurora(time);
      this.drawCelestial(art, time);
      this.drawMountains(scroll);
    } else if (art.kind === 'volcano') {
      this.drawVolcanoBackdrop(scroll, time);
    } else if (art.kind === 'storm') {
      this.drawCelestial(art, time);
      this.drawStormBackdrop(scroll, time);
    }
    this.drawCeiling(art, scroll, time);
    this.drawGround(art, scroll, time);
    ctx.restore();
  }

  // 天花板：頂部 0–CEILING_Y 的厚板，附滾動鉚釘與柔和底緣光
  drawCeiling(art, scroll, time = 0) {
    const ctx = this.ctx;
    const c = art.ceiling;
    const g = ctx.createLinearGradient(0, 0, 0, CEILING_Y);
    g.addColorStop(0, c.top);
    g.addColorStop(1, c.bottom);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, CEILING_Y);

    // 滾動的鉚釘／接縫
    const step = 170;
    const off = (scroll * 0.3) % step;
    ctx.fillStyle = rgba(c.edge, 0.10);
    for (let x = -off; x < W + step; x += step) {
      roundRect(ctx, x, CEILING_Y - 24, 32, 5, 2.5);
      ctx.fill();
      ctx.fillStyle = rgba(c.edge, 0.07);
      roundRect(ctx, x + 78, CEILING_Y - 24, 5, 5, 2.5);
      ctx.fill();
      ctx.fillStyle = rgba(c.edge, 0.10);
    }

    // 天花板底緣
    ctx.save();
    ctx.strokeStyle = rgba(c.edge, 0.32);
    ctx.lineWidth = 2;
    ctx.shadowColor = c.edge;
    ctx.shadowBlur = 5;
    ctx.beginPath();
    ctx.moveTo(0, CEILING_Y);
    ctx.lineTo(W, CEILING_Y);
    ctx.stroke();
    ctx.restore();
    // 第九版：雷電雲海的天花板帶電雷雲（覆蓋在厚板邊緣）
    if (art.kind === 'storm') this.drawStormCeiling(art, scroll, time);
  }

  drawSky(art) {
    const ctx = this.ctx;
    const g = ctx.createLinearGradient(0, 0, 0, GROUND_Y);
    g.addColorStop(0, art.sky[0]);
    g.addColorStop(0.4, art.sky[1]);
    g.addColorStop(0.72, art.sky[2]);
    g.addColorStop(1, art.sky[3]);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, GROUND_Y + 1);
  }

  drawStars(art, time) {
    const ctx = this.ctx;
    const count = Math.floor(this.stars.length * art.starsFrac);
    for (let i = 0; i < count; i++) {
      const s = this.stars[i];
      if (s.y > 430) continue;
      const tw = 0.5 + 0.5 * Math.sin(time * s.speed + s.phase);
      ctx.fillStyle = rgba(s.color, (0.22 + 0.34 * tw) * art.starsAlpha);
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.r, 0, TAU);
      ctx.fill();
    }
  }

  drawCelestial(art, time) {
    const ctx = this.ctx;
    const c = art.celestial;
    // 柔和光暈
    const halo = ctx.createRadialGradient(c.x, c.y, c.r * 0.8, c.x, c.y, c.r * 2.6);
    halo.addColorStop(0, `rgba(${c.halo}, ${c.haloAlpha})`);
    halo.addColorStop(1, `rgba(${c.halo}, 0)`);
    ctx.fillStyle = halo;
    ctx.fillRect(c.x - c.r * 2.7, c.y - c.r * 2.7, c.r * 5.4, c.r * 5.4);

    if (c.type === 'sun') {
      // 低空暖色落日：柔和的水平色帶
      ctx.save();
      ctx.beginPath();
      ctx.arc(c.x, c.y, c.r, 0, TAU);
      ctx.clip();
      const g = ctx.createLinearGradient(0, c.y - c.r, 0, c.y + c.r);
      g.addColorStop(0, c.top);
      g.addColorStop(1, c.bottom);
      ctx.fillStyle = g;
      ctx.fillRect(c.x - c.r, c.y - c.r, c.r * 2, c.r * 2);
      ctx.fillStyle = `rgba(${c.band}, 0.26)`;
      let y = c.y + 8;
      let bh = 4;
      while (y < c.y + c.r) {
        ctx.fillRect(c.x - c.r, y, c.r * 2, bh);
        y += bh + 18;
        bh += 1.6;
      }
      ctx.restore();
      return;
    }

    // 月亮（moon / mistmoon / aurora 的小月亮）
    const g = ctx.createLinearGradient(0, c.y - c.r, 0, c.y + c.r);
    g.addColorStop(0, c.top);
    g.addColorStop(1, c.bottom);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(c.x, c.y, c.r, 0, TAU);
    ctx.fill();

    if (c.type === 'moon' || c.type === 'mistmoon') {
      ctx.fillStyle = 'rgba(120, 128, 126, 0.16)';
      for (const [dx, dy, rr] of [[-0.3, -0.25, 0.17], [0.22, 0.12, 0.22], [-0.12, 0.38, 0.11]]) {
        ctx.beginPath();
        ctx.arc(c.x + dx * c.r, c.y + dy * c.r, rr * c.r, 0, TAU);
        ctx.fill();
      }
    }
    if (c.type === 'mistmoon') {
      // 薄霧遮住月亮下半部
      const [r, gg, b] = hexToRgb(art.sky[2]);
      ctx.fillStyle = `rgba(${r}, ${gg}, ${b}, 0.5)`;
      ctx.fillRect(c.x - c.r - 4, c.y + c.r * 0.22, c.r * 2 + 8, c.r * 0.6);
      ctx.fillStyle = `rgba(${r}, ${gg}, ${b}, 0.35)`;
      ctx.fillRect(c.x - c.r - 4, c.y - c.r * 0.15, c.r * 2 + 8, c.r * 0.22);
    }
  }

  // ---------- 月夜港灣 ----------
  drawCityLayer(layer, scroll, factor) {
    const ctx = this.ctx;
    const offset = (scroll * factor) % layer.tileW;
    for (let tile = -1; tile <= 1; tile++) {
      const baseX = tile * layer.tileW - offset;
      if (baseX > W || baseX + layer.tileW < 0) continue;
      for (const b of layer.buildings) {
        const x = baseX + b.x;
        if (x > W || x + b.w < 0) continue;
        const y = GROUND_Y - b.h;
        ctx.fillStyle = layer.color;
        ctx.fillRect(x, y, b.w, b.h);
        for (const win of b.windows) {
          ctx.fillStyle = win.color;
          ctx.fillRect(x + win.x, y + win.y, win.w, win.h);
        }
      }
    }
  }

  // ---------- 暮色沙丘 ----------
  drawMesas(scroll) {
    const ctx = this.ctx;
    const tileW = this.mesas.tileW;
    const offset = (scroll * 0.05) % tileW;
    ctx.fillStyle = '#3a2132';
    for (let tile = -1; tile <= 1; tile++) {
      const baseX = tile * tileW - offset;
      for (const m of this.mesas.mesas) {
        const x = baseX + m.x;
        if (x + m.w < 0 || x > W) continue;
        ctx.beginPath();
        ctx.moveTo(x, GROUND_Y);
        ctx.lineTo(x + m.top, GROUND_Y - m.h);
        ctx.lineTo(x + m.w - m.top, GROUND_Y - m.h);
        ctx.lineTo(x + m.w, GROUND_Y);
        ctx.closePath();
        ctx.fill();
      }
    }
  }

  drawDunes(scroll) {
    const ctx = this.ctx;
    const layers = [
      { factor: 0.12, color: '#321d2e', base: 78, a1: 46, a2: 20, period: 1500, ph1: 0.8, ph2: 2.4, ridge: null },
      { factor: 0.26, color: '#241626', base: 42, a1: 54, a2: 22, period: 1400, ph1: 2.2, ph2: 0.9, ridge: 'rgba(238, 180, 124, 0.09)' },
      { factor: 0.45, color: '#170e19', base: 8, a1: 42, a2: 18, period: 1200, ph1: 1.1, ph2: 2.0, ridge: 'rgba(238, 180, 124, 0.11)' },
    ];
    for (const L of layers) {
      const pts = [];
      for (let x = 0; x <= W; x += 12) {
        const t = ((x + scroll * L.factor) / L.period) * TAU;
        const h = L.base + L.a1 * (0.5 + 0.5 * Math.sin(t + L.ph1)) + L.a2 * (0.5 + 0.5 * Math.sin(2 * t + L.ph2));
        pts.push([x, GROUND_Y - h]);
      }
      ctx.fillStyle = L.color;
      ctx.beginPath();
      ctx.moveTo(0, GROUND_Y);
      for (const [x, y] of pts) ctx.lineTo(x, y);
      ctx.lineTo(W, GROUND_Y);
      ctx.closePath();
      ctx.fill();
      if (L.ridge) {
        ctx.strokeStyle = L.ridge;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(pts[0][0], pts[0][1]);
        for (const [x, y] of pts) ctx.lineTo(x, y);
        ctx.stroke();
      }
    }
  }

  // ---------- 霧之森林 ----------
  drawTree(x, baseY, h, w, type, color) {
    const ctx = this.ctx;
    ctx.fillStyle = color;
    const trunkW = Math.max(6, w * 0.13) * (type === 0 ? 1 : 1.15);
    const trunkH = h * (type === 0 ? 0.28 : 0.42);
    ctx.fillRect(x - trunkW / 2, baseY - trunkH, trunkW, trunkH);
    if (type === 0) {
      const bodyH = h - trunkH;
      for (let i = 0; i < 3; i++) {
        const yb = baseY - trunkH - bodyH * i * 0.27;
        const th = bodyH * 0.46;
        const tw = w * (1 - i * 0.22);
        ctx.beginPath();
        ctx.moveTo(x, Math.max(baseY - h - 2, yb - th));
        ctx.lineTo(x + tw / 2, yb);
        ctx.lineTo(x - tw / 2, yb);
        ctx.closePath();
        ctx.fill();
      }
    } else {
      const cy = baseY - h + w * 0.44;
      ctx.beginPath();
      ctx.arc(x, cy, w * 0.46, 0, TAU);
      ctx.arc(x - w * 0.28, cy + w * 0.24, w * 0.32, 0, TAU);
      ctx.arc(x + w * 0.3, cy + w * 0.22, w * 0.34, 0, TAU);
      ctx.fill();
    }
  }

  drawTreeLayer(layer, scroll) {
    const offset = (scroll * layer.factor) % layer.tileW;
    for (let tile = -1; tile <= 1; tile++) {
      const baseX = tile * layer.tileW - offset;
      for (const t of layer.trees) {
        const x = baseX + t.x;
        if (x + t.w < -20 || x - t.w > W + 20) continue;
        this.drawTree(x, GROUND_Y, t.h, t.w, t.type, layer.color);
      }
    }
  }

  drawMist(y, h, alpha, time) {
    const ctx = this.ctx;
    const top = y + Math.sin(time * 0.2) * 6;
    const g = ctx.createLinearGradient(0, top, 0, top + h);
    g.addColorStop(0, 'rgba(167, 200, 186, 0)');
    g.addColorStop(0.5, `rgba(167, 200, 186, ${alpha})`);
    g.addColorStop(1, 'rgba(167, 200, 186, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, top, W, h);
  }

  drawForest(scroll, time) {
    const ctx = this.ctx;
    this.drawTreeLayer(this.forest[0], scroll);
    this.drawMist(418, 104, 0.055, time);
    this.drawTreeLayer(this.forest[1], scroll);
    this.drawMist(488, 116, 0.065, time + 3);
    this.drawTreeLayer(this.forest[2], scroll);
    // 螢火蟲：緩慢飄動的微光
    for (const f of this.fireflies) {
      const fx = ((f.x - scroll * 0.25 - time * f.drift) % W + W) % W;
      const fy = f.y + Math.sin(time * f.speed + f.phase) * f.amp;
      const a = 0.12 + 0.16 * (0.5 + 0.5 * Math.sin(time * 1.3 + f.phase * 2));
      ctx.fillStyle = `rgba(214, 223, 160, ${a})`;
      ctx.beginPath();
      ctx.arc(fx, fy, 1.8, 0, TAU);
      ctx.fill();
    }
  }

  // ---------- 極光雪原 ----------
  drawAurora(time) {
    const ctx = this.ctx;
    const bands = [
      { y: 112, amp: 26, thick: 92, rgb: '95, 174, 159', alpha: 0.19, k: 1.1, speed: 0.05, ph: 0.3 },
      { y: 152, amp: 34, thick: 80, rgb: '138, 134, 201', alpha: 0.13, k: 1.5, speed: -0.04, ph: 2.1 },
      { y: 190, amp: 24, thick: 62, rgb: '111, 159, 201', alpha: 0.11, k: 2.0, speed: 0.06, ph: 4.0 },
    ];
    for (const b of bands) {
      const top = [];
      const bottom = [];
      for (let x = -40; x <= W + 40; x += 40) {
        const y0 = b.y + Math.sin(x * 0.0035 * b.k + time * b.speed + b.ph) * b.amp
          + Math.sin(x * 0.009 + time * b.speed * 1.7 + b.ph * 2) * b.amp * 0.3;
        top.push([x, y0]);
        bottom.push([x, y0 + b.thick + Math.cos(x * 0.005 + time * b.speed + b.ph) * 18]);
      }
      const g = ctx.createLinearGradient(0, b.y - b.amp, 0, b.y + b.amp + b.thick + 34);
      g.addColorStop(0, `rgba(${b.rgb}, 0)`);
      g.addColorStop(0.38, `rgba(${b.rgb}, ${b.alpha})`);
      g.addColorStop(1, `rgba(${b.rgb}, 0)`);
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(top[0][0], top[0][1]);
      for (const [x, y] of top) ctx.lineTo(x, y);
      for (let i = bottom.length - 1; i >= 0; i--) ctx.lineTo(bottom[i][0], bottom[i][1]);
      ctx.closePath();
      ctx.fill();
    }
  }

  drawMountains(scroll) {
    const ctx = this.ctx;
    for (const p of this.ridges) {
      const pts = [];
      for (let x = -14; x <= W + 14; x += 14) {
        const h = ridgeHeight(x + scroll * p.factor, p);
        pts.push([x, GROUND_Y - h, h]);
      }
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.moveTo(pts[0][0], GROUND_Y);
      for (const [x, y] of pts) ctx.lineTo(x, y);
      ctx.lineTo(pts[pts.length - 1][0], GROUND_Y);
      ctx.closePath();
      ctx.fill();
      // 山頂積雪（低對比）
      ctx.fillStyle = p.snow;
      for (let i = 1; i < pts.length - 1; i++) {
        const [x, y, h] = pts[i];
        if (h > pts[i - 1][2] && h >= pts[i + 1][2] && h > p.base + 0.58 * (p.a1 + p.a2 + p.a3)) {
          ctx.beginPath();
          ctx.moveTo(x, y + 1);
          ctx.lineTo(x - 20, y + 30);
          ctx.lineTo(x - 6, y + 21);
          ctx.lineTo(x + 2, y + 28);
          ctx.lineTo(x + 9, y + 19);
          ctx.lineTo(x + 21, y + 32);
          ctx.closePath();
          ctx.fill();
        }
      }
    }
  }

  // ---------- 地面 ----------
  drawGround(art, scroll, time = 0) {
    const ctx = this.ctx;
    // 地平線上方淡淡的霧光
    const glow = ctx.createLinearGradient(0, GROUND_Y - 86, 0, GROUND_Y);
    glow.addColorStop(0, rgba(art.horizon, 0));
    glow.addColorStop(1, rgba(art.horizon, 0.09));
    ctx.fillStyle = glow;
    ctx.fillRect(0, GROUND_Y - 86, W, 86);

    const g = ctx.createLinearGradient(0, GROUND_Y, 0, H);
    g.addColorStop(0, art.ground[0]);
    g.addColorStop(0.55, art.ground[1]);
    g.addColorStop(1, art.ground[2]);
    ctx.fillStyle = g;
    ctx.fillRect(0, GROUND_Y, W, H - GROUND_Y);

    // 透視格線
    ctx.save();
    ctx.lineWidth = 1.5;
    const step = 90;
    const off = scroll % step;
    ctx.strokeStyle = `rgba(${art.grid}, ${art.gridAlpha})`;
    for (let x = -off - step; x <= W + step; x += step) {
      ctx.beginPath();
      ctx.moveTo(x, GROUND_Y);
      ctx.lineTo(x - 64, H);
      ctx.stroke();
    }
    const rows = [20, 48, 82, 118];
    rows.forEach((dy, i) => {
      ctx.strokeStyle = `rgba(${art.grid}, ${art.gridAlpha * (0.65 + i * 0.12)})`;
      ctx.beginPath();
      ctx.moveTo(0, GROUND_Y + dy);
      ctx.lineTo(W, GROUND_Y + dy);
      ctx.stroke();
    });
    // 地平線
    ctx.strokeStyle = rgba(art.horizon, art.horizonAlpha);
    ctx.lineWidth = 2;
    ctx.shadowColor = art.horizon;
    ctx.shadowBlur = art.horizonGlow;
    ctx.beginPath();
    ctx.moveTo(0, GROUND_Y);
    ctx.lineTo(W, GROUND_Y);
    ctx.stroke();
    ctx.restore();
    // 第九版：熔岩火山——地面疊上會上漲的岩漿
    if (art.kind === 'volcano') this.drawLavaFloor(art, scroll, time);
  }

  // ---------- 第九版：熔岩火山背景 ----------
  drawVolcanoBackdrop(scroll, time) {
    const ctx = this.ctx;
    ctx.save();
    // 遠方火山稜線
    ctx.fillStyle = '#2a1013';
    ctx.beginPath();
    ctx.moveTo(0, GROUND_Y);
    for (let x = 0; x <= W; x += 24) {
      const t = (x + scroll * 0.05) / 520;
      const y = 452 - 40 * Math.sin(t) - 20 * Math.sin(t * 2.3 + 1.2);
      ctx.lineTo(x, y);
    }
    ctx.lineTo(W, GROUND_Y);
    ctx.closePath();
    ctx.fill();

    // 兩座循環出現的火山錐
    const tileW = 1500;
    const off = (scroll * 0.1) % tileW;
    const cones = [{ x: 300, w: 620, h: 300 }, { x: 1080, w: 460, h: 220 }];
    for (let tile = -1; tile <= 1; tile++) {
      const baseX = tile * tileW - off;
      for (const cone of cones) {
        const cx = baseX + cone.x;
        if (cx + cone.w < -40 || cx - cone.w > W + 40) continue;
        const baseY = 520;
        const topY = baseY - cone.h;
        const g = ctx.createLinearGradient(0, topY, 0, baseY);
        g.addColorStop(0, '#220b0e');
        g.addColorStop(1, '#15070a');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.moveTo(cx - cone.w, baseY);
        ctx.lineTo(cx - cone.w * 0.16, topY + 12);
        ctx.lineTo(cx - cone.w * 0.08, topY);
        ctx.lineTo(cx + cone.w * 0.08, topY);
        ctx.lineTo(cx + cone.w * 0.16, topY + 12);
        ctx.lineTo(cx + cone.w, baseY);
        ctx.closePath();
        ctx.fill();
        // 火山口熔岩光
        const cg = ctx.createRadialGradient(cx, topY + 4, 2, cx, topY + 4, cone.w * 0.34);
        cg.addColorStop(0, 'rgba(255, 170, 92, 0.52)');
        cg.addColorStop(0.35, 'rgba(255, 110, 60, 0.20)');
        cg.addColorStop(1, 'rgba(255, 90, 50, 0)');
        ctx.fillStyle = cg;
        ctx.beginPath();
        ctx.ellipse(cx, topY + 4, cone.w * 0.34, 60, 0, 0, TAU);
        ctx.fill();
        // 熔岩流痕
        ctx.strokeStyle = 'rgba(255, 132, 72, 0.46)';
        ctx.lineWidth = 3;
        ctx.lineCap = 'round';
        for (let k = -1; k <= 1; k++) {
          ctx.beginPath();
          ctx.moveTo(cx + k * 14, topY + 8);
          ctx.quadraticCurveTo(cx + k * cone.w * 0.12 + Math.sin(time * 0.8 + k) * 6, topY + cone.h * 0.45, cx + k * cone.w * 0.3, baseY - 12);
          ctx.stroke();
        }
        // 火山煙
        ctx.fillStyle = 'rgba(40, 18, 20, 0.5)';
        for (let s = 0; s < 5; s++) {
          const ph = (time * 0.11 + s / 5) % 1;
          const sx = cx + Math.sin(ph * 5 + s) * 26 + ph * 46;
          const sy = topY - 12 - ph * 130;
          ctx.globalAlpha = 0.5 * (1 - ph);
          ctx.beginPath();
          ctx.ellipse(sx, sy, 20 + ph * 44, 14 + ph * 26, 0, 0, TAU);
          ctx.fill();
        }
        ctx.globalAlpha = 1;
      }
    }
    // 飄升火星
    for (const e of this.embers) {
      const yy = GROUND_Y - ((time * e.speed + e.y) % 440);
      const xx = ((e.x + scroll * 0.18 + time * e.drift + Math.sin(time * 1.6 + e.phase) * 14) % W + W) % W;
      const a = 0.3 + 0.4 * (0.5 + 0.5 * Math.sin(time * 3 + e.phase));
      ctx.fillStyle = `rgba(255, ${150 + Math.round(40 * Math.sin(e.phase))}, 90, ${a.toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(xx, yy, e.r, 0, TAU);
      ctx.fill();
    }
    ctx.restore();
  }

  // 熔岩地面：進入火山區的前 HAZARD.onset px 期間岩漿面較低（只到地面下 30px），之後上漲到地面高度
  drawLavaFloor(art, scroll, time) {
    const ctx = this.ctx;
    const within = ((scroll % ZONE.length) + ZONE.length) % ZONE.length;
    const rise = HAZARD.onset > 0 ? 30 * (1 - clamp(within / HAZARD.onset, 0, 1)) : 0;
    const lavaY = GROUND_Y + rise;
    ctx.save();
    const g = ctx.createLinearGradient(0, lavaY, 0, H);
    g.addColorStop(0, '#ffb056');
    g.addColorStop(0.12, '#f0662a');
    g.addColorStop(0.42, '#a82616');
    g.addColorStop(1, '#3a0a08');
    ctx.fillStyle = g;
    ctx.fillRect(0, lavaY, W, H - lavaY);

    // 岩漿上方的熱氣光暈
    const glow = ctx.createLinearGradient(0, lavaY - 70, 0, lavaY + 20);
    glow.addColorStop(0, 'rgba(255, 130, 70, 0)');
    glow.addColorStop(0.75, 'rgba(255, 130, 70, 0.20)');
    glow.addColorStop(1, 'rgba(255, 170, 90, 0.28)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, lavaY - 70, W, 92);

    // 波動的表面
    const waveY = (x) => lavaY + 3 + Math.sin((x + scroll * 0.9) / 46 + time * 2.4) * 4 + Math.sin((x - scroll * 0.5) / 23 - time * 1.6) * 2;
    ctx.fillStyle = '#ffc470';
    ctx.beginPath();
    ctx.moveTo(0, lavaY + 14);
    for (let x = 0; x <= W; x += 16) ctx.lineTo(x, waveY(x));
    ctx.lineTo(W, lavaY + 14);
    ctx.closePath();
    ctx.fill();

    // 熔岩光泡
    for (const b of this.lavaBubbles) {
      const x = ((b.x - scroll * 0.55) % 1600 + 1600) % 1600;
      if (x < -b.r || x > W + b.r) continue;
      const ph = (time * b.speed + b.phase) % 1;
      const r = b.r * (0.35 + 0.65 * Math.sin(ph * Math.PI));
      const cy = lavaY + 18 + (b.r % 34);
      const a = 0.22 + 0.3 * Math.sin(ph * Math.PI);
      ctx.fillStyle = `rgba(255, 205, 120, ${a.toFixed(3)})`;
      ctx.beginPath();
      ctx.ellipse(x, cy, r * 1.5, r * 0.42, 0, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = `rgba(255, 236, 190, ${(0.25 * Math.sin(ph * Math.PI)).toFixed(3)})`;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.ellipse(x, cy, r * 1.5, r * 0.42, 0, 0, TAU);
      ctx.stroke();
    }

    // 表面亮線
    ctx.strokeStyle = 'rgba(255, 214, 140, 0.72)';
    ctx.lineWidth = 2;
    ctx.shadowColor = '#ff9a52';
    ctx.shadowBlur = 12;
    ctx.beginPath();
    for (let x = 0; x <= W; x += 12) {
      if (x === 0) ctx.moveTo(x, waveY(x)); else ctx.lineTo(x, waveY(x));
    }
    ctx.stroke();
    ctx.restore();
  }

  // ---------- 第九版：雷電雲海背景 ----------
  drawStormBackdrop(scroll, time) {
    const ctx = this.ctx;
    ctx.save();
    // 低空雲海層
    const layers = [
      { y: 470, amp: 26, color: 'rgba(38, 46, 96, 0.55)', speed: 0.14, phase: 0.4, w: 160 },
      { y: 525, amp: 20, color: 'rgba(24, 30, 70, 0.72)', speed: 0.24, phase: 1.7, w: 112 },
    ];
    for (const L of layers) {
      ctx.fillStyle = L.color;
      ctx.beginPath();
      ctx.moveTo(0, GROUND_Y);
      for (let x = 0; x <= W; x += 16) {
        const t = (x + scroll * L.speed) / L.w;
        const y = L.y - L.amp * (0.5 + 0.5 * Math.sin(t + L.phase)) - 12 * Math.sin(t * 1.7 + L.phase * 2);
        ctx.lineTo(x, y);
      }
      ctx.lineTo(W, GROUND_Y);
      ctx.closePath();
      ctx.fill();
    }
    // 中低空飄動的雷雲
    for (const p of this.stormPuffs) {
      if (p.layer !== 1) continue;
      const x = ((p.x - scroll * p.speed) % 1700 + 1700) % 1700 - 160;
      ctx.fillStyle = `rgba(120, 138, 220, ${p.alpha.toFixed(3)})`;
      ctx.beginPath();
      ctx.ellipse(x, p.y, p.rx, p.ry, 0, 0, TAU);
      ctx.fill();
    }
    ctx.restore();
  }

  // 雷電雲海的天花板：厚板邊緣疊上帶電雷雲、游走電弧與週期性落雷
  drawStormCeiling(art, scroll, time) {
    const ctx = this.ctx;
    ctx.save();
    for (const p of this.stormPuffs) {
      if (p.layer !== 0) continue;
      const x = ((p.x - scroll * p.speed * 0.6) % 1700 + 1700) % 1700 - 160;
      ctx.fillStyle = `rgba(86, 104, 190, ${(p.alpha * 1.1).toFixed(3)})`;
      ctx.beginPath();
      ctx.ellipse(x, CEILING_Y - 6 + Math.sin(time * 0.7 + p.x) * 4, p.rx * 1.1, p.ry * 0.9, 0, 0, TAU);
      ctx.fill();
    }
    // 游走電弧
    const pulse = 0.5 + 0.5 * Math.sin(time * 6.2);
    ctx.strokeStyle = `rgba(169, 184, 255, ${(0.26 + 0.25 * pulse).toFixed(3)})`;
    ctx.lineWidth = 1.8;
    ctx.shadowColor = '#a9b8ff';
    ctx.shadowBlur = 10;
    for (let k = 0; k < 5; k++) {
      const bx = ((k * 277 + time * 60) % (W + 120)) - 60;
      ctx.beginPath();
      ctx.moveTo(bx, CEILING_Y - 2);
      ctx.lineTo(bx + 9, CEILING_Y + 9 + 4 * Math.sin(time * 9 + k));
      ctx.lineTo(bx - 4, CEILING_Y + 16);
      ctx.stroke();
    }
    // 間歇落雷：每 3.1 秒一次短促雙閃
    const cycle = 3.1;
    const t = (time + 0.6) % cycle;
    const flash = t < 0.12 ? 1 - t / 0.12 : t > 0.2 && t < 0.3 ? (0.3 - t) / 0.1 : 0;
    if (flash > 0.02) {
      const lx = 300 + ((Math.floor((time + 0.6) / cycle) * 431) % 700);
      ctx.strokeStyle = `rgba(222, 232, 255, ${(0.8 * flash).toFixed(3)})`;
      ctx.lineWidth = 3;
      ctx.shadowColor = '#cfd9ff';
      ctx.shadowBlur = 18;
      ctx.beginPath();
      ctx.moveTo(lx, CEILING_Y);
      const pts = [[lx - 26, CEILING_Y + 44], [lx + 10, CEILING_Y + 62], [lx - 22, CEILING_Y + 112], [lx + 18, CEILING_Y + 126]];
      for (const [px, py] of pts) ctx.lineTo(px, py);
      ctx.stroke();
      ctx.fillStyle = `rgba(200, 214, 255, ${(0.10 * flash).toFixed(3)})`;
      ctx.fillRect(0, 0, W, GROUND_Y);
    }
    ctx.restore();
  }

  // ---------- 飄雪（只出現在極光雪原，轉場時依權重淡入淡出） ----------
  drawSnowfall(dt, world, weight) {
    const ctx = this.ctx;
    const paused = world.mode === MODE.PAUSED;
    ctx.save();
    for (const s of this.snowflakes) {
      if (!paused) {
        s.y += s.vy * dt;
        s.x += (s.vx + Math.sin(this.animTime * 1.2 + s.phase) * 6) * dt;
        if (s.y > H + 4) {
          s.y = -4;
          s.x = Math.random() * W;
        }
        if (s.x < -8) s.x += W + 16;
      }
      const a = (0.18 + 0.16 * (0.5 + 0.5 * Math.sin(this.animTime * 1.6 + s.phase))) * weight;
      ctx.fillStyle = `rgba(216, 227, 242, ${a})`;
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.r, 0, TAU);
      ctx.fill();
    }
    ctx.restore();
  }

  // ============================================================ 物件
  drawCoin(c, world) {
    const ctx = this.ctx;
    if (c.bait) {
      this.drawBaitCoin(c, world);
      return;
    }
    const t = world.time * 4 + c.x * 0.02;
    const scaleX = 0.35 + 0.65 * Math.abs(Math.cos(t));
    ctx.save();
    ctx.translate(c.x, c.y);

    // 第十版：不同來源的金幣有不同光澤（金幣雨偏亮白、地道金幣偏暖橙）
    const rain = c.kind === 'rain';
    const tunnelCoin = c.kind === 'tunnel';
    const haloCol = rain ? '255, 244, 200' : tunnelCoin ? '255, 206, 120' : '232, 196, 110';
    const glow = ctx.createRadialGradient(0, 0, 2, 0, 0, rain ? 26 : 22);
    glow.addColorStop(0, `rgba(${haloCol}, ${rain ? 0.28 : 0.2})`);
    glow.addColorStop(1, `rgba(${haloCol}, 0)`);
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(0, 0, rain ? 26 : 22, 0, TAU);
    ctx.fill();

    ctx.scale(scaleX, 1);
    const g = ctx.createRadialGradient(-4, -5, 2, 0, 0, c.r);
    g.addColorStop(0, rain ? '#fff8de' : tunnelCoin ? '#ffe9b0' : '#f6e7bb');
    g.addColorStop(0.55, rain ? '#f2d683' : tunnelCoin ? '#eec06a' : '#dcb660');
    g.addColorStop(1, rain ? '#b58b3f' : '#a57a36');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, c.r, 0, TAU);
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = 'rgba(241, 220, 171, 0.75)';
    ctx.stroke();

    ctx.fillStyle = 'rgba(109, 77, 30, 0.35)';
    starPath(ctx, 0, 0, 7, 2.8);
    ctx.fill();
    if (rain) {
      // 金幣雨的金幣：加上十字閃光
      ctx.strokeStyle = 'rgba(255, 252, 235, 0.75)';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(-c.r - 4, 0); ctx.lineTo(-c.r + 1, 0);
      ctx.moveTo(c.r - 1, 0); ctx.lineTo(c.r + 4, 0);
      ctx.stroke();
    }
    ctx.restore();
  }

  // 第十版：誘惑金幣（紅金、帶危險虛線圈）——刻意放在危險旁的高分金幣
  drawBaitCoin(c, world) {
    const ctx = this.ctx;
    const t = world.time * 5 + c.x * 0.02;
    const pulse = 0.5 + 0.5 * Math.sin(t * 0.7);
    ctx.save();
    ctx.translate(c.x, c.y);

    const glow = ctx.createRadialGradient(0, 0, 2, 0, 0, 30 + pulse * 5);
    glow.addColorStop(0, 'rgba(255, 110, 90, 0.32)');
    glow.addColorStop(0.55, 'rgba(255, 176, 92, 0.15)');
    glow.addColorStop(1, 'rgba(255, 176, 92, 0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(0, 0, 30 + pulse * 5, 0, TAU);
    ctx.fill();

    ctx.save();
    ctx.strokeStyle = `rgba(255, 96, 110, ${(0.5 + pulse * 0.3).toFixed(3)})`;
    ctx.lineWidth = 1.6;
    ctx.setLineDash([4, 5]);
    ctx.lineDashOffset = world.time * 34;
    ctx.beginPath();
    ctx.arc(0, 0, 21 + pulse * 2, 0, TAU);
    ctx.stroke();
    ctx.restore();

    const scaleX = 0.4 + 0.6 * Math.abs(Math.cos(t));
    ctx.scale(scaleX, 1);
    const g = ctx.createRadialGradient(-4, -5, 2, 0, 0, c.r + 1);
    g.addColorStop(0, '#fff0d8');
    g.addColorStop(0.45, '#ff9d6a');
    g.addColorStop(1, '#b5343f');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, c.r, 0, TAU);
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = 'rgba(255, 225, 180, 0.9)';
    ctx.stroke();
    ctx.fillStyle = 'rgba(92, 16, 30, 0.55)';
    ctx.beginPath();
    ctx.moveTo(0, -7);
    ctx.lineTo(6, 0);
    ctx.lineTo(0, 7);
    ctx.lineTo(-6, 0);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  // 第十版：寶箱（金邊木箱，微微上下浮動與柔和光暈）
  drawChest(ch, world) {
    const ctx = this.ctx;
    const bob = Math.sin(world.time * 2.6 + ch.x * 0.01) * 3;
    ctx.save();
    ctx.translate(ch.x, ch.y + bob);

    const pulse = 0.6 + 0.4 * Math.sin(world.time * 3.4 + ch.x * 0.02);
    const glow = ctx.createRadialGradient(0, 0, 4, 0, 0, 46);
    glow.addColorStop(0, `rgba(255, 220, 130, ${(0.20 + pulse * 0.12).toFixed(3)})`);
    glow.addColorStop(1, 'rgba(255, 220, 130, 0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(0, 0, 46, 0, TAU);
    ctx.fill();

    // 箱體
    roundRect(ctx, -26, -10, 52, 32, 6);
    const bodyG = ctx.createLinearGradient(0, -10, 0, 22);
    bodyG.addColorStop(0, '#8a4e2c');
    bodyG.addColorStop(1, '#4a2517');
    ctx.fillStyle = bodyG;
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = 'rgba(255, 214, 130, 0.85)';
    ctx.stroke();
    // 箱蓋
    roundRect(ctx, -28, -22, 56, 16, 7);
    const lidG = ctx.createLinearGradient(0, -22, 0, -6);
    lidG.addColorStop(0, '#b06a3a');
    lidG.addColorStop(1, '#7a3f22');
    ctx.fillStyle = lidG;
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 224, 150, 0.95)';
    ctx.stroke();
    // 金扣
    ctx.fillStyle = '#ffe08a';
    roundRect(ctx, -6, -9, 12, 13, 3);
    ctx.fill();
    ctx.fillStyle = '#6d3a1e';
    ctx.beginPath();
    ctx.arc(0, -2, 2.2, 0, TAU);
    ctx.fill();
    // 閃亮十字星
    const sx = -30 + (world.time * 22 % 60);
    const tw = 0.4 + 0.6 * Math.abs(Math.sin(world.time * 4 + ch.x));
    ctx.strokeStyle = `rgba(255, 246, 214, ${(0.55 * tw).toFixed(3)})`;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(sx - 5, -26); ctx.lineTo(sx + 5, -26);
    ctx.moveTo(sx, -31); ctx.lineTo(sx, -21);
    ctx.stroke();
    ctx.restore();
  }

  // 第十版：地道入口（地面地道／天花板地道）——發光拱門與旋轉漩渦
  drawTunnelGate(t, world) {
    const ctx = this.ctx;
    const cx = t.x + t.w / 2;
    const ground = t.lane === 'ground';
    const baseY = ground ? t.y + t.h : t.y;
    const dir = ground ? -1 : 1; // 從地面往上／從天花板往下長
    const time = world?.time || 0;
    const pulse = 0.5 + 0.5 * Math.sin(time * 4 + t.x * 0.01);
    ctx.save();

    // 外光暈
    const glow = ctx.createRadialGradient(cx, baseY + dir * t.h * 0.45, 6, cx, baseY + dir * t.h * 0.45, 120);
    glow.addColorStop(0, `rgba(143, 240, 224, ${(0.17 + pulse * 0.08).toFixed(3)})`);
    glow.addColorStop(0.55, 'rgba(255, 224, 150, 0.10)');
    glow.addColorStop(1, 'rgba(255, 224, 150, 0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(cx, baseY + dir * t.h * 0.45, 120, 0, TAU);
    ctx.fill();

    // 拱門外框（厚石框＋金邊）
    const r = t.w / 2;
    ctx.save();
    ctx.beginPath();
    if (ground) {
      ctx.moveTo(cx - r, baseY);
      ctx.lineTo(cx - r, baseY - t.h + r);
      ctx.arc(cx, baseY - t.h + r, r, Math.PI, TAU);
      ctx.lineTo(cx + r, baseY);
    } else {
      ctx.moveTo(cx - r, baseY);
      ctx.lineTo(cx - r, baseY + t.h - r);
      ctx.arc(cx, baseY + t.h - r, r, Math.PI, 0, true);
      ctx.lineTo(cx + r, baseY);
    }
    ctx.closePath();
    const frame = ctx.createLinearGradient(0, ground ? baseY - t.h : baseY, 0, ground ? baseY : baseY + t.h);
    frame.addColorStop(0, '#12313a');
    frame.addColorStop(1, '#0d1b26');
    ctx.fillStyle = frame;
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = `rgba(143, 240, 224, ${(0.6 + pulse * 0.3).toFixed(3)})`;
    ctx.stroke();
    ctx.restore();

    // 內部漩渦（發光洞口）
    const innerR = r - 12;
    ctx.save();
    ctx.beginPath();
    if (ground) {
      ctx.moveTo(cx - innerR, baseY - 2);
      ctx.lineTo(cx - innerR, baseY - t.h + r);
      ctx.arc(cx, baseY - t.h + r, innerR, Math.PI, TAU);
      ctx.lineTo(cx + innerR, baseY - 2);
    } else {
      ctx.moveTo(cx - innerR, baseY + 2);
      ctx.lineTo(cx - innerR, baseY + t.h - r);
      ctx.arc(cx, baseY + t.h - r, innerR, Math.PI, 0, true);
      ctx.lineTo(cx + innerR, baseY + 2);
    }
    ctx.closePath();
    const core = ctx.createRadialGradient(cx, baseY + dir * (t.h - r), 2, cx, baseY + dir * (t.h - r), innerR);
    core.addColorStop(0, `rgba(255, 246, 210, ${(0.85 + pulse * 0.1).toFixed(3)})`);
    core.addColorStop(0.4, 'rgba(143, 240, 224, 0.55)');
    core.addColorStop(1, 'rgba(20, 44, 58, 0.92)');
    ctx.fillStyle = core;
    ctx.fill();
    ctx.clip();
    // 漩渦線
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
    ctx.lineWidth = 2;
    for (let k = 0; k < 3; k++) {
      ctx.beginPath();
      const phase = time * 3.2 + k * 2.1;
      const cy = baseY + dir * (t.h * 0.55);
      for (let a = 0; a <= 12; a++) {
        const ang = phase + a * 0.55;
        const rr = (a / 12) * innerR * 0.92;
        const px = cx + Math.cos(ang) * rr;
        const py = cy + Math.sin(ang) * rr * 0.8;
        if (a === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      }
      ctx.stroke();
    }
    ctx.restore();

    // 引導箭頭（往洞口方向）
    const ax = cx, ay = ground ? t.y - 16 : t.y + t.h + 22;
    ctx.fillStyle = `rgba(255, 224, 150, ${(0.7 + pulse * 0.3).toFixed(3)})`;
    ctx.beginPath();
    if (ground) {
      ctx.moveTo(ax, ay + 8); ctx.lineTo(ax - 8, ay - 3); ctx.lineTo(ax + 8, ay - 3);
    } else {
      ctx.moveTo(ax, ay - 8); ctx.lineTo(ax - 8, ay + 3); ctx.lineTo(ax + 8, ay + 3);
    }
    ctx.closePath();
    ctx.fill();

    // 標籤
    ctx.font = 'bold 14px "Microsoft JhengHei", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const label = ground ? '地道' : '天花板地道';
    const ly = ground ? t.y - 36 : t.y + t.h + 44;
    const tw = ctx.measureText(label).width + 18;
    roundRect(ctx, cx - tw / 2, ly - 12, tw, 24, 12);
    ctx.fillStyle = 'rgba(8, 14, 24, 0.78)';
    ctx.fill();
    ctx.strokeStyle = `rgba(143, 240, 224, ${(0.55 + pulse * 0.3).toFixed(3)})`;
    ctx.lineWidth = 1.4;
    ctx.stroke();
    ctx.fillStyle = '#eafff9';
    ctx.fillText(label, cx, ly + 1);
    ctx.restore();
  }

  // 第十版：寶藏地道——一張獨立的「金窟」地圖：暖色岩洞、水晶、拱肋、金脈地板與出口光門
  drawTunnelScene(world, time) {
    const ctx = this.ctx;
    const tunnel = world.tunnel;
    const scroll = tunnel ? tunnel.scroll : 0;
    const remaining = Math.max(0, TUNNEL.rideDistance - scroll);

    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#150a1a');
    g.addColorStop(0.45, '#341820');
    g.addColorStop(0.78, '#5a2c20');
    g.addColorStop(1, '#28110d');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);

    // 遠處寶石光點
    for (const cr of this.tunnelCrystals) {
      const x = ((cr.x - scroll * cr.factor) % 1560 + 1560) % 1560 - 120;
      const tw = 0.55 + 0.45 * Math.sin(time * cr.speed + cr.phase);
      const glow = ctx.createRadialGradient(x, cr.y, 1, x, cr.y, cr.s * 5);
      glow.addColorStop(0, rgba(cr.color, 0.20 * tw));
      glow.addColorStop(1, rgba(cr.color, 0));
      ctx.fillStyle = glow;
      ctx.beginPath(); ctx.arc(x, cr.y, cr.s * 5, 0, TAU); ctx.fill();
      ctx.save();
      ctx.translate(x, cr.y);
      ctx.rotate(Math.PI / 4);
      ctx.fillStyle = rgba(cr.color, 0.30 + cr.alpha * 0.4 * tw);
      ctx.fillRect(-cr.s, -cr.s, cr.s * 2, cr.s * 2);
      ctx.restore();
    }

    // 地道拱肋
    for (const rib of this.tunnelRibs) {
      const x = ((rib.x - scroll * 0.55) % 1300 + 1300) % 1300 - 60;
      ctx.save();
      ctx.strokeStyle = `rgba(255, 214, 140, ${(0.07 + rib.alpha * 0.08).toFixed(3)})`;
      ctx.lineWidth = rib.w;
      ctx.beginPath();
      ctx.ellipse(x, GROUND_Y - 30, rib.rx, rib.ry, 0, Math.PI, TAU);
      ctx.stroke();
      ctx.restore();
    }

    // 天花板岩層
    const cg = ctx.createLinearGradient(0, 0, 0, CEILING_Y);
    cg.addColorStop(0, '#120813');
    cg.addColorStop(1, '#2a1418');
    ctx.fillStyle = cg;
    ctx.fillRect(0, 0, W, CEILING_Y);
    ctx.fillStyle = 'rgba(255, 205, 130, 0.30)';
    ctx.fillRect(0, CEILING_Y - 3, W, 3);
    for (const h of this.tunnelHang) {
      const x = ((h.x - scroll * 0.8) % 1400 + 1400) % 1400 - 80;
      ctx.save();
      ctx.translate(x, CEILING_Y);
      ctx.fillStyle = rgba(h.color, 0.48);
      ctx.beginPath();
      ctx.moveTo(-h.w, 0); ctx.lineTo(0, h.len); ctx.lineTo(h.w, 0);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    // 地面：金脈石台
    const fg = ctx.createLinearGradient(0, GROUND_Y, 0, H);
    fg.addColorStop(0, '#4a2418');
    fg.addColorStop(0.25, '#2a130d');
    fg.addColorStop(1, '#120705');
    ctx.fillStyle = fg;
    ctx.fillRect(0, GROUND_Y, W, H - GROUND_Y);
    ctx.fillStyle = 'rgba(255, 214, 140, 0.38)';
    ctx.fillRect(0, GROUND_Y, W, 3);
    ctx.save();
    ctx.strokeStyle = 'rgba(255, 206, 120, 0.13)';
    ctx.lineWidth = 2;
    for (let k = 0; k < 6; k++) {
      const y0 = GROUND_Y + 20 + k * 18;
      ctx.beginPath();
      for (let x = 0; x <= W; x += 40) {
        const yy = y0 + Math.sin((x + scroll * 0.9) * 0.012 + k) * 4;
        if (x === 0) ctx.moveTo(x, yy); else ctx.lineTo(x, yy);
      }
      ctx.stroke();
    }
    ctx.restore();
    for (const cr of this.tunnelFloor) {
      const x = ((cr.x - scroll * 0.95) % 1320 + 1320) % 1320 - 60;
      ctx.save();
      ctx.translate(x, GROUND_Y);
      ctx.fillStyle = rgba(cr.color, 0.55);
      ctx.beginPath();
      ctx.moveTo(-cr.w, 0); ctx.lineTo(0, -cr.len); ctx.lineTo(cr.w, 0);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    // 飄浮金塵
    for (const sp of this.tunnelSparks) {
      const x = ((sp.x - scroll * 0.4 + time * sp.vx) % 1320 + 1320) % 1320 - 20;
      const y = sp.y + Math.sin(time * sp.speed + sp.phase) * 14;
      const a = 0.22 + 0.34 * (0.5 + 0.5 * Math.sin(time * 2.4 + sp.phase));
      ctx.fillStyle = `rgba(255, 226, 160, ${a.toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(x, y, sp.r, 0, TAU);
      ctx.fill();
    }

    // 出口光門：快到出口時從右側滑向玩家
    if (remaining < 1700) {
      const ex = 260 + remaining * (1020 / 1700);
      const pulse = 0.6 + 0.4 * Math.sin(time * 5);
      const eg = ctx.createRadialGradient(ex, GROUND_Y - 120, 4, ex, GROUND_Y - 120, 160);
      eg.addColorStop(0, `rgba(255, 250, 220, ${(0.5 + 0.25 * pulse).toFixed(3)})`);
      eg.addColorStop(0.45, 'rgba(255, 224, 150, 0.26)');
      eg.addColorStop(1, 'rgba(255, 224, 150, 0)');
      ctx.fillStyle = eg;
      ctx.fillRect(ex - 170, 180, 340, 460);
      ctx.save();
      ctx.strokeStyle = `rgba(255, 240, 190, ${(0.6 + 0.3 * pulse).toFixed(3)})`;
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.ellipse(ex, GROUND_Y - 4, 58, 132, 0, Math.PI, TAU);
      ctx.stroke();
      ctx.restore();
      ctx.save();
      ctx.font = 'bold 20px "Microsoft JhengHei", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = 'rgba(255, 244, 214, 0.85)';
      ctx.fillText('出口 →', ex, GROUND_Y - 158);
      ctx.restore();
    }

    // 底部進度條：寶藏地道還剩多遠
    const barW = 360;
    const bx = (W - barW) / 2;
    const by = H - 30;
    const prog = tunnel ? clamp(scroll / TUNNEL.rideDistance, 0, 1) : 0;
    ctx.save();
    roundRect(ctx, bx - 14, by - 20, barW + 28, 34, 17);
    ctx.fillStyle = 'rgba(10, 7, 14, 0.62)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 214, 140, 0.35)';
    ctx.lineWidth = 1.2;
    ctx.stroke();
    roundRect(ctx, bx, by - 4, barW, 8, 4);
    ctx.fillStyle = 'rgba(255, 224, 150, 0.16)';
    ctx.fill();
    roundRect(ctx, bx, by - 4, Math.max(8, barW * prog), 8, 4);
    ctx.fillStyle = '#ffe08a';
    ctx.fill();
    ctx.font = 'bold 13px "Microsoft JhengHei", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#ffe9b8';
    const metersLeft = Math.max(0, Math.ceil(remaining / 10));
    ctx.fillText(`寶藏地道　剩餘 ${metersLeft} m → 出口`, W / 2, by + 12);
    ctx.restore();
  }

  drawPowerup(p, world) {
    const ctx = this.ctx;
    const type = p.type || 'shield';
    const style = {
      shield: { main: '#8fd8c4', soft: '143, 216, 196', dark: '#0f2a2a' },
      magnet: { main: '#8fb8e8', soft: '143, 184, 232', dark: '#111f36' },
      star: { main: '#f0d68c', soft: '240, 214, 140', dark: '#2d2614' },
      slow: { main: '#b9b0e8', soft: '185, 176, 232', dark: '#1a1836' },
      spring: { main: '#9fe3b0', soft: '159, 227, 176', dark: '#12261a' },
      double: { main: '#f2c66d', soft: '242, 198, 109', dark: '#2b2210' },
      dash: { main: '#ffb36b', soft: '255, 179, 107', dark: '#2c1a0e' },
      feather: { main: '#ffb27a', soft: '255, 178, 122', dark: '#2c140c' },
    }[type] || { main: '#8fd8c4', soft: '143, 216, 196', dark: '#0f2a2a' };

    const bob = Math.sin(world.time * 3 + p.x * 0.02) * 5;
    ctx.save();
    ctx.translate(p.x, p.y + bob);

    // 柔和光暈
    const halo = ctx.createRadialGradient(0, 0, 4, 0, 0, 36);
    halo.addColorStop(0, `rgba(${style.soft}, 0.24)`);
    halo.addColorStop(1, `rgba(${style.soft}, 0)`);
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(0, 0, 36, 0, TAU);
    ctx.fill();

    // 旋轉虛線環
    ctx.save();
    ctx.strokeStyle = `rgba(${style.soft}, 0.55)`;
    ctx.lineWidth = 1.6;
    ctx.setLineDash([5, 8]);
    ctx.lineDashOffset = -world.time * 26;
    ctx.beginPath();
    ctx.arc(0, 0, 26, 0, TAU);
    ctx.stroke();
    ctx.restore();

    // 核心圓
    ctx.fillStyle = style.dark;
    ctx.beginPath();
    ctx.arc(0, 0, 17, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = style.main;
    ctx.lineWidth = 2;
    ctx.stroke();

    // 圖示
    ctx.fillStyle = style.main;
    ctx.strokeStyle = style.main;
    if (type === 'shield') {
      ctx.beginPath();
      ctx.moveTo(0, -9.5);
      ctx.lineTo(8, -5.5);
      ctx.lineTo(8, 1.5);
      ctx.quadraticCurveTo(8, 7.5, 0, 11);
      ctx.quadraticCurveTo(-8, 7.5, -8, 1.5);
      ctx.lineTo(-8, -5.5);
      ctx.closePath();
      ctx.fill();
    } else if (type === 'magnet') {
      ctx.lineWidth = 4.6;
      ctx.lineCap = 'butt';
      ctx.beginPath();
      ctx.arc(0, 0, 7, 0, Math.PI);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-7, 0);
      ctx.lineTo(-7, -7);
      ctx.moveTo(7, 0);
      ctx.lineTo(7, -7);
      ctx.stroke();
      ctx.strokeStyle = '#e9f1fa';
      ctx.beginPath();
      ctx.moveTo(-7, -7);
      ctx.lineTo(-7, -2.6);
      ctx.moveTo(7, -7);
      ctx.lineTo(7, -2.6);
      ctx.stroke();
    } else if (type === 'star') {
      starPath(ctx, 0, 0.5, 10.5, 4.6);
      ctx.fill();
    } else if (type === 'spring') {
      // 彈簧鞋：底部彈簧線圈＋往上的箭頭（三段跳）
      ctx.lineWidth = 2.4;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(-8, 9.5);
      ctx.lineTo(7, 9.5);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-7, 6);
      ctx.lineTo(7, 3.2);
      ctx.lineTo(-7, 0.4);
      ctx.lineTo(7, -2.4);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, -3);
      ctx.lineTo(0, -10.5);
      ctx.moveTo(-4.6, -6.2);
      ctx.lineTo(0, -10.8);
      ctx.lineTo(4.6, -6.2);
      ctx.stroke();
    } else if (type === 'double') {
      // 雙倍金幣：一枚金幣寫著 ×2
      ctx.beginPath();
      ctx.arc(0, 0.5, 10.6, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = style.dark;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(0, 0.5, 8, 0, TAU);
      ctx.stroke();
      ctx.fillStyle = style.dark;
      ctx.font = 'bold 10.5px "Microsoft JhengHei", Arial, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('×2', 0, 1);
    } else if (type === 'dash') {
      // 衝刺暴走：向右的雙箭頭＋速度短線
      ctx.lineWidth = 3;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      for (const ox of [-3, 4]) {
        ctx.beginPath();
        ctx.moveTo(ox - 4, -7);
        ctx.lineTo(ox + 4, 0);
        ctx.lineTo(ox - 4, 7);
        ctx.stroke();
      }
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(-11, -5.5);
      ctx.lineTo(-11, 5.5);
      ctx.moveTo(-12, 0);
      ctx.lineTo(-8, 0);
      ctx.stroke();
    } else if (type === 'feather') {
      // 不死鳥之羽：斜向的暖橘色羽毛＋中央羽軸
      ctx.save();
      ctx.rotate(-0.5);
      ctx.beginPath();
      ctx.moveTo(0, -11);
      ctx.bezierCurveTo(8.8, -5.5, 8.8, 5.5, 0, 11);
      ctx.bezierCurveTo(-8.8, 5.5, -8.8, -5.5, 0, -11);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = style.dark;
      ctx.lineWidth = 1.7;
      ctx.beginPath();
      ctx.moveTo(0, -9);
      ctx.lineTo(0, 12.5);
      ctx.stroke();
      ctx.restore();
    } else {
      // 沙漏
      ctx.beginPath();
      ctx.moveTo(-6.5, -8);
      ctx.lineTo(6.5, -8);
      ctx.lineTo(0, 0);
      ctx.closePath();
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(-6.5, 8);
      ctx.lineTo(6.5, 8);
      ctx.lineTo(0, 0);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#f1eefb';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-7.5, -9);
      ctx.lineTo(7.5, -9);
      ctx.moveTo(-7.5, 9);
      ctx.lineTo(7.5, 9);
      ctx.stroke();
    }
    ctx.restore();
  }

  drawPit(o) {
    if (o.type === 'ceilingPit') {
      this.drawCeilingPit(o);
      return;
    }
    const ctx = this.ctx;
    const top = GROUND_Y;
    ctx.save();
    // 坑洞：比地面更深的暗色
    const g = ctx.createLinearGradient(0, top, 0, top + 150);
    g.addColorStop(0, '#05050b');
    g.addColorStop(0.5, '#070711');
    g.addColorStop(1, '#0b0b18');
    ctx.fillStyle = g;
    ctx.fillRect(o.x, top, o.w, H - top);
    // 左右坑壁
    ctx.fillStyle = 'rgba(222, 170, 128, 0.2)';
    ctx.fillRect(o.x, top, 5, H - top);
    ctx.fillRect(o.x + o.w - 5, top, 5, H - top);
    // 頂部陰影
    const sh = ctx.createLinearGradient(0, top, 0, top + 44);
    sh.addColorStop(0, 'rgba(0, 0, 0, 0.55)');
    sh.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = sh;
    ctx.fillRect(o.x, top, o.w, 44);
    // 坑口兩側的沙色邊緣
    ctx.fillStyle = 'rgba(224, 177, 132, 0.42)';
    ctx.fillRect(o.x - 18, top - 2, 18, 3);
    ctx.fillRect(o.x + o.w, top - 2, 18, 3);
    // 向下的警示箭頭
    const cx = o.x + o.w / 2;
    ctx.strokeStyle = 'rgba(224, 177, 132, 0.55)';
    ctx.lineWidth = 2.6;
    ctx.lineCap = 'round';
    for (let i = 0; i < 2; i++) {
      const y = top + 16 + i * 13;
      ctx.globalAlpha = 0.8 - i * 0.3;
      ctx.beginPath();
      ctx.moveTo(cx - 10, y);
      ctx.lineTo(cx, y + 8);
      ctx.lineTo(cx + 10, y);
      ctx.stroke();
    }
    ctx.restore();
  }

  // 天花板缺口：倒立時若貼著天花板會掉下去，需要往地板方向跳過或回到地面
  drawCeilingPit(o) {
    const ctx = this.ctx;
    ctx.save();
    const g = ctx.createLinearGradient(0, 0, 0, CEILING_Y);
    g.addColorStop(0, '#0a0a18');
    g.addColorStop(0.5, '#06060f');
    g.addColorStop(1, '#030308');
    ctx.fillStyle = g;
    ctx.fillRect(o.x, 0, o.w, CEILING_Y + 2);
    // 左右斷壁
    ctx.fillStyle = 'rgba(205, 225, 240, 0.16)';
    ctx.fillRect(o.x, 0, 5, CEILING_Y);
    ctx.fillRect(o.x + o.w - 5, 0, 5, CEILING_Y);
    // 底部陰影
    const sh = ctx.createLinearGradient(0, CEILING_Y - 38, 0, CEILING_Y);
    sh.addColorStop(0, 'rgba(0, 0, 0, 0)');
    sh.addColorStop(1, 'rgba(0, 0, 0, 0.6)');
    ctx.fillStyle = sh;
    ctx.fillRect(o.x, CEILING_Y - 38, o.w, 38);
    // 缺口兩側的天花板邊緣
    ctx.fillStyle = 'rgba(190, 215, 238, 0.38)';
    ctx.fillRect(o.x - 18, CEILING_Y - 1, 18, 3);
    ctx.fillRect(o.x + o.w, CEILING_Y - 1, 18, 3);
    // 向上的警示箭頭（提示倒立時要跳開）
    const cx = o.x + o.w / 2;
    ctx.strokeStyle = 'rgba(190, 215, 238, 0.5)';
    ctx.lineWidth = 2.6;
    ctx.lineCap = 'round';
    for (let i = 0; i < 2; i++) {
      const y = CEILING_Y - 18 - i * 13;
      ctx.globalAlpha = 0.75 - i * 0.28;
      ctx.beginPath();
      ctx.moveTo(cx - 10, y);
      ctx.lineTo(cx, y - 8);
      ctx.lineTo(cx + 10, y);
      ctx.stroke();
    }
    ctx.restore();
  }

  drawObstacle(o, world) {
    if (o.type === 'spike') this.drawSpike(o);
    else if (o.type === 'ceilingSpike') this.drawCeilingSpike(o);
    else if (o.type === 'drone') this.drawDrone(o, world);
    else if (o.type === 'wall' || o.type === 'ceilingWall') this.drawWall(o);
    else if (o.type === 'vines') this.drawVines(o, world);
    else if (o.type === 'laserGate') this.drawLaserGate(o, world);
    else if (o.type === 'beam') this.drawBeam(o);
    else if (o.type === 'swing') this.drawSwing(o, world);
    else if (o.type === 'geyser') this.drawGeyser(o, world);
    else if (o.type === 'log') this.drawLog(o);
    else if (o.type === 'icicle') this.drawIcicle(o);
    else if (o.type === 'gantry') this.drawGantry(o, world);
    else if (o.type === 'sandstorm') this.drawSandstorm(o, world);
    else if (o.type === 'bog') this.drawBog(o, world);
    else if (o.type === 'icefall') this.drawIcefall(o, world);
  }

  // 天花板尖刺：從天花板往下垂的尖刺（倒立時要往地板方向跳開）
  drawCeilingSpike(o) {
    const ctx = this.ctx;
    const baseY = o.y; // 天花板底面
    const tipY = o.y + o.h;
    ctx.save();
    // 天花板上的柔和警示光
    const warn = ctx.createRadialGradient(o.x + o.w / 2, baseY, 2, o.x + o.w / 2, baseY, o.w * 0.95);
    warn.addColorStop(0, 'rgba(208, 104, 104, 0.2)');
    warn.addColorStop(1, 'rgba(208, 104, 104, 0)');
    ctx.fillStyle = warn;
    ctx.fillRect(o.x - 30, baseY - 18, o.w + 60, 40);

    ctx.shadowColor = 'rgba(208, 104, 104, 0.5)';
    ctx.shadowBlur = 8;
    const g = ctx.createLinearGradient(0, baseY, 0, tipY);
    g.addColorStop(0, '#d06868');
    g.addColorStop(0.55, '#e49a72');
    g.addColorStop(1, '#f3d9a0');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(o.x + o.w / 2, tipY);
    ctx.lineTo(o.x + o.w, baseY);
    ctx.lineTo(o.x, baseY);
    ctx.closePath();
    ctx.fill();

    ctx.shadowBlur = 0;
    ctx.fillStyle = 'rgba(255, 255, 255, 0.24)';
    ctx.beginPath();
    ctx.moveTo(o.x + o.w / 2, tipY - 8);
    ctx.lineTo(o.x + o.w / 2 + 5, baseY + 4);
    ctx.lineTo(o.x + o.w / 2 - 3, baseY + 4);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  // 低樑（夾擊門、夾層使用）：需要壓低身體或換車道
  drawBeam(o) {
    const ctx = this.ctx;
    ctx.save();
    const g = ctx.createLinearGradient(o.x, o.y, o.x + o.w, o.y + o.h);
    g.addColorStop(0, '#2c2644');
    g.addColorStop(0.5, '#191730');
    g.addColorStop(1, '#272042');
    ctx.fillStyle = g;
    roundRect(ctx, o.x, o.y, o.w, o.h, 8);
    ctx.fill();
    // 警告斜紋
    ctx.save();
    roundRect(ctx, o.x, o.y, o.w, o.h, 8);
    ctx.clip();
    ctx.strokeStyle = 'rgba(222, 170, 128, 0.24)';
    ctx.lineWidth = 8;
    for (let d = -o.h; d < o.w + o.h; d += 26) {
      ctx.beginPath();
      ctx.moveTo(o.x + d, o.y + o.h);
      ctx.lineTo(o.x + d + o.h, o.y);
      ctx.stroke();
    }
    ctx.restore();
    // 邊框
    ctx.strokeStyle = 'rgba(222, 170, 128, 0.75)';
    ctx.lineWidth = 2.2;
    roundRect(ctx, o.x + 1.2, o.y + 1.2, o.w - 2.4, o.h - 2.4, 8);
    ctx.stroke();
    // 底部指示燈
    ctx.fillStyle = '#e0b184';
    roundRect(ctx, o.x + o.w / 2 - 12, o.y + o.h - 9, 24, 4, 2);
    ctx.fill();
    // 向下的箭頭（提示往下壓低）
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.3)';
    ctx.lineWidth = 2.6;
    for (let i = 0; i < 2; i++) {
      const ay = o.y + o.h / 2 - 8 + i * 12;
      ctx.beginPath();
      ctx.moveTo(o.x + o.w / 2 - 9, ay);
      ctx.lineTo(o.x + o.w / 2, ay + 7);
      ctx.lineTo(o.x + o.w / 2 + 9, ay);
      ctx.stroke();
    }
    ctx.restore();
  }

  drawSpike(o) {
    const ctx = this.ctx;
    const baseY = o.y + o.h;
    ctx.save();
    // 地面柔和警示光
    const warn = ctx.createRadialGradient(o.x + o.w / 2, baseY, 2, o.x + o.w / 2, baseY, o.w * 0.95);
    warn.addColorStop(0, 'rgba(208, 104, 104, 0.22)');
    warn.addColorStop(1, 'rgba(208, 104, 104, 0)');
    ctx.fillStyle = warn;
    ctx.fillRect(o.x - 30, baseY - 14, o.w + 60, 34);

    ctx.shadowColor = 'rgba(208, 104, 104, 0.55)';
    ctx.shadowBlur = 8;
    const g = ctx.createLinearGradient(0, o.y, 0, baseY);
    g.addColorStop(0, '#f3d9a0');
    g.addColorStop(0.45, '#e49a72');
    g.addColorStop(1, '#d06868');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(o.x + o.w / 2, o.y);
    ctx.lineTo(o.x + o.w, baseY);
    ctx.lineTo(o.x, baseY);
    ctx.closePath();
    ctx.fill();

    ctx.shadowBlur = 0;
    ctx.fillStyle = 'rgba(255, 255, 255, 0.28)';
    ctx.beginPath();
    ctx.moveTo(o.x + o.w / 2, o.y + 8);
    ctx.lineTo(o.x + o.w / 2 + 5, baseY - 4);
    ctx.lineTo(o.x + o.w / 2 - 3, baseY - 4);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  drawDrone(o, world) {
    const ctx = this.ctx;
    const bob = Math.sin(world.time * 5 + o.x * 0.01) * 3.5;
    const y = o.y + bob;
    const cx = o.x + o.w / 2;
    ctx.save();

    // 掃描光束（柔和）
    const beam = ctx.createLinearGradient(0, y + o.h - 4, 0, GROUND_Y);
    beam.addColorStop(0, 'rgba(165, 133, 214, 0.16)');
    beam.addColorStop(1, 'rgba(165, 133, 214, 0)');
    ctx.fillStyle = beam;
    ctx.beginPath();
    ctx.moveTo(cx - 14, y + o.h - 4);
    ctx.lineTo(cx + 14, y + o.h - 4);
    ctx.lineTo(cx + 34, GROUND_Y);
    ctx.lineTo(cx - 34, GROUND_Y);
    ctx.closePath();
    ctx.fill();

    // 機身
    ctx.shadowColor = 'rgba(165, 133, 214, 0.5)';
    ctx.shadowBlur = 8;
    const body = ctx.createLinearGradient(0, y, 0, y + o.h);
    body.addColorStop(0, '#c58ad8');
    body.addColorStop(0.5, '#8a5cc0');
    body.addColorStop(1, '#4a2c7a');
    ctx.fillStyle = body;
    ctx.beginPath();
    ctx.ellipse(cx, y + o.h * 0.55, o.w / 2, o.h / 2, 0, 0, TAU);
    ctx.fill();
    ctx.lineWidth = 1.8;
    ctx.strokeStyle = 'rgba(232, 210, 245, 0.7)';
    ctx.stroke();

    // 座艙
    ctx.shadowBlur = 0;
    ctx.fillStyle = '#15122e';
    ctx.beginPath();
    ctx.arc(cx, y + o.h * 0.42, 9.5, Math.PI, TAU);
    ctx.fill();
    ctx.strokeStyle = 'rgba(159, 216, 232, 0.8)';
    ctx.lineWidth = 1.8;
    ctx.stroke();
    ctx.fillStyle = 'rgba(159, 216, 232, 0.45)';
    ctx.beginPath();
    ctx.arc(cx - 3, y + o.h * 0.36, 2.6, 0, TAU);
    ctx.fill();

    // 兩側推進器
    ctx.fillStyle = '#e8c48a';
    ctx.beginPath();
    ctx.arc(o.x + 6, y + o.h * 0.62, 3.6, 0, TAU);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(o.x + o.w - 6, y + o.h * 0.62, 3.6, 0, TAU);
    ctx.fill();

    // 底部警示燈
    const blink = 0.45 + 0.5 * Math.abs(Math.sin(world.time * 7 + o.x));
    ctx.globalAlpha = blink;
    ctx.fillStyle = '#e67f8a';
    ctx.beginPath();
    ctx.arc(cx, y + o.h * 0.86, 4, 0, TAU);
    ctx.fill();
    ctx.restore();
  }

  drawWall(o) {
    const ctx = this.ctx;
    const isCeil = o.type === 'ceilingWall';
    // wall = 月夜港灣的貨櫃（紫藍＋瓦楞線）；ceilingWall = 暮色沙丘的天花板岩壁（暖棕＋裂縫）
    const pal = isCeil
      ? { c0: '#5a4536', c1: '#352821', c2: '#46362b', stripe: 'rgba(226, 178, 128, 0.16)', glow: 'rgba(214, 160, 110, 0.4)', edge: 'rgba(226, 178, 128, 0.85)', lamp: '#f0c48a', band: 'rgba(240, 196, 138, 0.10)' }
      : { c0: '#2a2450', c1: '#191735', c2: '#241c40', stripe: 'rgba(199, 123, 184, 0.18)', glow: 'rgba(199, 123, 184, 0.45)', edge: 'rgba(199, 123, 184, 0.85)', lamp: '#9fd8e4', band: 'rgba(159, 200, 226, 0.08)' };
    ctx.save();
    ctx.shadowColor = pal.glow;
    ctx.shadowBlur = 8;
    const g = ctx.createLinearGradient(o.x, o.y, o.x + o.w, o.y + o.h);
    g.addColorStop(0, pal.c0);
    g.addColorStop(0.55, pal.c1);
    g.addColorStop(1, pal.c2);
    ctx.fillStyle = g;
    roundRect(ctx, o.x, o.y, o.w, o.h, 10);
    ctx.fill();

    ctx.save();
    roundRect(ctx, o.x, o.y, o.w, o.h, 10);
    ctx.clip();
    ctx.shadowBlur = 0;
    if (!isCeil) {
      // 貨櫃：斜紋＋垂直瓦楞
      ctx.strokeStyle = pal.stripe;
      ctx.lineWidth = 9;
      for (let d = -o.h; d < o.w + o.h; d += 30) {
        ctx.beginPath();
        ctx.moveTo(o.x + d, o.y + o.h);
        ctx.lineTo(o.x + d + o.h, o.y);
        ctx.stroke();
      }
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.055)';
      ctx.lineWidth = 2;
      for (let lx = o.x + 11; lx < o.x + o.w - 4; lx += 12) {
        ctx.beginPath();
        ctx.moveTo(lx, o.y + 26);
        ctx.lineTo(lx, o.y + o.h - 4);
        ctx.stroke();
      }
    } else {
      // 岩壁：不規則裂縫
      ctx.strokeStyle = 'rgba(30, 20, 14, 0.38)';
      ctx.lineWidth = 1.8;
      const cracks = [
        [0.2, 0.05, 0.34, 0.22, 0.28, 0.4],
        [0.62, 0.18, 0.72, 0.34, 0.6, 0.52],
        [0.3, 0.55, 0.46, 0.7, 0.38, 0.86],
        [0.74, 0.62, 0.62, 0.78, 0.7, 0.96],
      ];
      for (const c of cracks) {
        ctx.beginPath();
        ctx.moveTo(o.x + c[0] * o.w, o.y + c[1] * o.h);
        ctx.lineTo(o.x + c[2] * o.w, o.y + c[3] * o.h);
        ctx.lineTo(o.x + c[4] * o.w, o.y + c[5] * o.h);
        ctx.stroke();
      }
      // 斜向岩層紋
      ctx.strokeStyle = pal.stripe;
      ctx.lineWidth = 6;
      for (let d = -o.h; d < o.w + o.h; d += 44) {
        ctx.beginPath();
        ctx.moveTo(o.x + d, o.y + o.h);
        ctx.lineTo(o.x + d + o.h, o.y);
        ctx.stroke();
      }
    }
    ctx.fillStyle = pal.band;
    if (isCeil) ctx.fillRect(o.x, o.y + o.h - 22, o.w, 22);
    else ctx.fillRect(o.x, o.y, o.w, 22);
    ctx.restore();

    // 邊框
    ctx.shadowBlur = 0;
    ctx.strokeStyle = pal.edge;
    ctx.lineWidth = 2.4;
    roundRect(ctx, o.x + 1.4, o.y + 1.4, o.w - 2.8, o.h - 2.8, 10);
    ctx.stroke();

    // 指示燈（地面貨櫃在頂端、天花板岩壁在底端）
    ctx.fillStyle = pal.lamp;
    roundRect(ctx, o.x + o.w / 2 - 12, isCeil ? o.y + o.h - 13 : o.y + 9, 24, 4, 2);
    ctx.fill();

    // 箭頭：地面高牆指向上（往上跳），天花板垂壁指向下（往地板方向跳）
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.38)';
    ctx.lineWidth = 3;
    const ax = o.x + o.w / 2;
    for (let i = 0; i < 2; i++) {
      const ay = o.y + (isCeil ? 64 : 52) + i * 20;
      ctx.beginPath();
      if (isCeil) {
        ctx.moveTo(ax - 9, ay);
        ctx.lineTo(ax, ay + 7);
        ctx.lineTo(ax + 9, ay);
      } else {
        ctx.moveTo(ax - 9, ay + 7);
        ctx.lineTo(ax, ay);
        ctx.lineTo(ax + 9, ay + 7);
      }
      ctx.stroke();
    }
    ctx.restore();
  }

  // 月夜港灣：擺盪吊鉤——天花板滑軌、吊鏈與吊鉤球（位置由 world 依時間更新）
  drawSwing(o, world) {
    const ctx = this.ctx;
    const bobCx = o.x + o.w / 2;
    const bobCy = o.y + o.h / 2;
    const pivotX = o.anchorCx ?? bobCx;
    const pivotY = CEILING_Y;
    ctx.save();
    // 滑軌
    ctx.strokeStyle = 'rgba(159, 216, 232, 0.22)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(pivotX - o.amp - 14, pivotY + 5);
    ctx.lineTo(pivotX + o.amp + 14, pivotY + 5);
    ctx.stroke();
    // 吊鏈
    ctx.strokeStyle = '#8fa6b8';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(pivotX, pivotY + 4);
    ctx.lineTo(bobCx, bobCy - o.h / 2 + 8);
    ctx.stroke();
    ctx.fillStyle = 'rgba(224, 238, 246, 0.6)';
    for (let i = 1; i <= 3; i++) {
      const t = i / 4;
      ctx.beginPath();
      ctx.arc(pivotX + (bobCx - pivotX) * t, pivotY + 4 + (bobCy - 8 - pivotY - 4) * t, 2.2, 0, TAU);
      ctx.fill();
    }
    // 樞軸
    ctx.fillStyle = '#3a4a5c';
    ctx.beginPath();
    ctx.arc(pivotX, pivotY + 4, 7, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#9fd8e4';
    ctx.beginPath();
    ctx.arc(pivotX, pivotY + 4, 2.6, 0, TAU);
    ctx.fill();
    // 吊鉤球
    ctx.shadowColor = 'rgba(240, 168, 106, 0.45)';
    ctx.shadowBlur = 9;
    const g = ctx.createRadialGradient(bobCx - 8, bobCy - 10, 4, bobCx, bobCy, o.w * 0.72);
    g.addColorStop(0, '#f0d9b0');
    g.addColorStop(0.45, '#c9925a');
    g.addColorStop(1, '#6b4a34');
    ctx.fillStyle = g;
    roundRect(ctx, o.x, o.y, o.w, o.h, 14);
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.save();
    roundRect(ctx, o.x, o.y, o.w, o.h, 14);
    ctx.clip();
    ctx.strokeStyle = 'rgba(30, 20, 16, 0.35)';
    ctx.lineWidth = 7;
    for (let d = -o.h; d < o.w + o.h; d += 20) {
      ctx.beginPath();
      ctx.moveTo(o.x + d, o.y + o.h);
      ctx.lineTo(o.x + d + o.h, o.y);
      ctx.stroke();
    }
    ctx.restore();
    ctx.strokeStyle = 'rgba(255, 236, 200, 0.7)';
    ctx.lineWidth = 2;
    roundRect(ctx, o.x + 1.5, o.y + 1.5, o.w - 3, o.h - 3, 13);
    ctx.stroke();
    // 中心警示燈
    ctx.globalAlpha = 0.55 + 0.4 * Math.abs(Math.sin(world.time * 5));
    ctx.fillStyle = '#ffd98a';
    ctx.beginPath();
    ctx.arc(bobCx, bobCy, 6, 0, TAU);
    ctx.fill();
    ctx.restore();
  }

  // 暮色沙丘：沙暴噴柱——噴口常駐；預警時冒泡閃爍、噴發時竖起沙柱
  drawGeyser(o, world) {
    const ctx = this.ctx;
    const cx = o.x + o.w / 2;
    const active = o.active === true;
    const warning = o.warning === true && !active;
    ctx.save();
    // 地面噴口
    const vent = ctx.createLinearGradient(0, GROUND_Y - 12, 0, GROUND_Y + 10);
    vent.addColorStop(0, '#8a6a4a');
    vent.addColorStop(1, '#3e2c20');
    ctx.fillStyle = vent;
    ctx.beginPath();
    ctx.ellipse(cx, GROUND_Y + 2, o.w / 2 + 12, 9, 0, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = 'rgba(240, 196, 138, 0.45)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(cx, GROUND_Y + 2, o.w / 2 + 6, 5, 0, 0, TAU);
    ctx.stroke();

    if (active) {
      const topY = o.y;
      const g = ctx.createLinearGradient(0, topY, 0, GROUND_Y);
      g.addColorStop(0, 'rgba(246, 214, 160, 0.92)');
      g.addColorStop(0.5, 'rgba(214, 152, 96, 0.95)');
      g.addColorStop(1, 'rgba(150, 98, 66, 0.95)');
      ctx.shadowColor = 'rgba(240, 180, 110, 0.45)';
      ctx.shadowBlur = 10;
      ctx.fillStyle = g;
      const wob = Math.sin(world.time * 22) * 3;
      ctx.beginPath();
      ctx.moveTo(cx - o.w / 2 - wob, GROUND_Y);
      ctx.quadraticCurveTo(cx - o.w / 2 + 6 + wob, (topY + GROUND_Y) / 2, cx - o.w / 2 + 4, topY + 12);
      ctx.quadraticCurveTo(cx, topY - 12, cx + o.w / 2 - 4, topY + 12);
      ctx.quadraticCurveTo(cx + o.w / 2 - 6 - wob, (topY + GROUND_Y) / 2, cx + o.w / 2 + wob, GROUND_Y);
      ctx.closePath();
      ctx.fill();
      ctx.shadowBlur = 0;
      // 沙粒
      ctx.fillStyle = 'rgba(255, 240, 210, 0.65)';
      for (let i = 0; i < 7; i++) {
        const py = topY + 16 + ((i * 53 + ((world.time * 170) % 64)) % (GROUND_Y - topY - 22));
        const px = cx + Math.sin(i * 2.1 + world.time * 9) * (o.w / 2 - 7);
        ctx.beginPath();
        ctx.arc(px, py, 1.8 + (i % 3) * 0.7, 0, TAU);
        ctx.fill();
      }
      // 頂端噴發光
      const cap = ctx.createRadialGradient(cx, topY + 6, 2, cx, topY + 6, 36);
      cap.addColorStop(0, 'rgba(255, 226, 170, 0.5)');
      cap.addColorStop(1, 'rgba(255, 200, 120, 0)');
      ctx.fillStyle = cap;
      ctx.beginPath();
      ctx.arc(cx, topY + 6, 36, 0, TAU);
      ctx.fill();
    } else if (warning) {
      const k = 0.5 + 0.5 * Math.sin(world.time * 24);
      ctx.globalAlpha = 0.4 + 0.45 * k;
      ctx.fillStyle = '#f2c88e';
      for (let i = 0; i < 3; i++) {
        const rise = (world.time * 95 + i * 22) % 30;
        ctx.beginPath();
        ctx.arc(cx - 12 + i * 12, GROUND_Y - 4 - rise, 3.2 - i * 0.4, 0, TAU);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
      ctx.strokeStyle = `rgba(242, 190, 120, ${(0.28 + 0.55 * k).toFixed(3)})`;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.ellipse(cx, GROUND_Y + 2, o.w / 2 + 4, 6, 0, 0, TAU);
      ctx.stroke();
    } else {
      ctx.fillStyle = 'rgba(90, 66, 50, 0.9)';
      ctx.beginPath();
      ctx.ellipse(cx, GROUND_Y + 1, o.w / 2 + 2, 4.5, 0, 0, TAU);
      ctx.fill();
    }
    ctx.restore();
  }

  // 霧之森林：滾木——帶年輪與青苔的橫向圓木
  drawLog(o) {
    const ctx = this.ctx;
    const { x, y, w, h } = o;
    ctx.save();
    // 地面影子
    ctx.fillStyle = 'rgba(0, 0, 0, 0.3)';
    ctx.beginPath();
    ctx.ellipse(x + w / 2, GROUND_Y + 6, w / 2 + 6, 7, 0, 0, TAU);
    ctx.fill();
    // 樹幹
    const g = ctx.createLinearGradient(0, y, 0, y + h);
    g.addColorStop(0, '#8a6448');
    g.addColorStop(0.45, '#6b4a36');
    g.addColorStop(1, '#3e2a1f');
    ctx.fillStyle = g;
    roundRect(ctx, x, y, w, h, h / 2);
    ctx.fill();
    // 木紋
    ctx.strokeStyle = 'rgba(40, 24, 16, 0.35)';
    ctx.lineWidth = 2.4;
    ctx.lineCap = 'round';
    for (let i = 0; i < 3; i++) {
      const ly = y + 18 + (i * (h - 30)) / 2;
      ctx.beginPath();
      ctx.moveTo(x + 18, ly);
      ctx.quadraticCurveTo(x + w * 0.4, ly - 5, x + w - 18, ly + 1);
      ctx.stroke();
    }
    // 青苔
    ctx.fillStyle = 'rgba(120, 168, 120, 0.5)';
    roundRect(ctx, x + w * 0.28, y + 2, w * 0.34, 9, 4.5);
    ctx.fill();
    // 兩端年輪
    for (const ex of [x + 13, x + w - 13]) {
      ctx.fillStyle = '#c79a6a';
      ctx.beginPath();
      ctx.ellipse(ex, y + h / 2, 10, h / 2 - 7, 0, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = 'rgba(90, 60, 40, 0.6)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.ellipse(ex, y + h / 2, 6.2, h / 2 - 14, 0, 0, TAU);
      ctx.stroke();
      ctx.beginPath();
      ctx.ellipse(ex, y + h / 2, 2.6, h / 2 - 22, 0, 0, TAU);
      ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(232, 196, 150, 0.35)';
    ctx.lineWidth = 2;
    roundRect(ctx, x + 1.5, y + 1.5, w - 3, h - 3, h / 2 - 1.5);
    ctx.stroke();
    ctx.restore();
  }

  // 極光雪原：冰柱——垂掛（尖端朝下）、掉落中（附速度線）、落地後插在地面（尖端朝上）
  drawIcicle(o) {
    const ctx = this.ctx;
    const { x, y, w, h } = o;
    const cx = x + w / 2;
    const landed = o.state === 'landed';
    ctx.save();
    ctx.shadowColor = 'rgba(159, 208, 238, 0.55)';
    ctx.shadowBlur = 9;
    const g = ctx.createLinearGradient(0, y, 0, y + h);
    g.addColorStop(0, '#e6f6ff');
    g.addColorStop(0.45, '#a8d6ee');
    g.addColorStop(1, '#6aa6cf');
    ctx.fillStyle = g;
    ctx.beginPath();
    if (landed) {
      ctx.moveTo(cx, y);
      ctx.lineTo(x + w - 2, y + h * 0.55);
      ctx.lineTo(x + w, y + h);
      ctx.lineTo(x, y + h);
      ctx.lineTo(x + 2, y + h * 0.55);
    } else {
      ctx.moveTo(cx, y + h);
      ctx.lineTo(x + w - 2, y + h * 0.42);
      ctx.lineTo(x + w, y);
      ctx.lineTo(x, y);
      ctx.lineTo(x + 2, y + h * 0.42);
    }
    ctx.closePath();
    ctx.fill();
    ctx.shadowBlur = 0;
    // 反光
    ctx.fillStyle = 'rgba(255, 255, 255, 0.45)';
    ctx.beginPath();
    if (landed) {
      ctx.moveTo(cx - 2, y + 12);
      ctx.lineTo(cx - 6, y + h - 8);
      ctx.lineTo(cx - 1, y + h - 8);
    } else {
      ctx.moveTo(cx - 2, y + h - 12);
      ctx.lineTo(cx - 6, y + 8);
      ctx.lineTo(cx - 1, y + 8);
    }
    ctx.closePath();
    ctx.fill();
    // 掉落中的速度線
    if (o.state === 'fall') {
      ctx.strokeStyle = 'rgba(210, 236, 250, 0.35)';
      ctx.lineWidth = 2;
      for (const dx of [-9, 0, 9]) {
        ctx.beginPath();
        ctx.moveTo(cx + dx, y - 28);
        ctx.lineTo(cx + dx, y - 6);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  // 月夜港灣：低空輸送帶——起重鋼纜吊著一整排貨櫃（y 196–542），只能壓扁或走天花板
  drawGantry(o, world) {
    const ctx = this.ctx;
    const { x, y, w, h } = o;
    const bottom = y + h;
    const t = world.time;
    ctx.save();
    // 起重鋼纜與天花板吊點
    ctx.strokeStyle = 'rgba(160, 178, 196, 0.75)';
    ctx.lineWidth = 4;
    for (const cx of [x + 54, x + w - 54]) {
      ctx.beginPath();
      ctx.moveTo(cx, CEILING_Y);
      ctx.lineTo(cx, y);
      ctx.stroke();
      ctx.fillStyle = '#3a4a5c';
      ctx.beginPath();
      ctx.arc(cx, CEILING_Y + 6, 6, 0, TAU);
      ctx.fill();
    }
    // 貨櫃主體
    ctx.shadowColor = 'rgba(114, 207, 221, 0.35)';
    ctx.shadowBlur = 10;
    const g = ctx.createLinearGradient(0, y, 0, bottom);
    g.addColorStop(0, '#2c2a5e');
    g.addColorStop(0.45, '#1b1a3f');
    g.addColorStop(1, '#242050');
    ctx.fillStyle = g;
    roundRect(ctx, x, y, w, h, 12);
    ctx.fill();
    ctx.shadowBlur = 0;
    // 瓦楞與斜紋
    ctx.save();
    roundRect(ctx, x, y, w, h, 12);
    ctx.clip();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.055)';
    ctx.lineWidth = 2.5;
    for (let lx = x + 16; lx < x + w - 8; lx += 16) {
      ctx.beginPath();
      ctx.moveTo(lx, y + 10);
      ctx.lineTo(lx, bottom - 26);
      ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(224, 177, 132, 0.16)';
    ctx.lineWidth = 10;
    for (let d = -h; d < w + h; d += 34) {
      ctx.beginPath();
      ctx.moveTo(x + d, bottom - 34);
      ctx.lineTo(x + d + 110, bottom - 144);
      ctx.stroke();
    }
    ctx.restore();
    // 上緣受光與下緣發光
    ctx.fillStyle = 'rgba(159, 216, 232, 0.1)';
    roundRect(ctx, x, y, w, 18, 9);
    ctx.fill();
    ctx.fillStyle = 'rgba(159, 216, 232, 0.2)';
    roundRect(ctx, x + 6, bottom - 34, w - 12, 26, 8);
    ctx.fill();
    // 邊框
    ctx.strokeStyle = 'rgba(140, 150, 230, 0.8)';
    ctx.lineWidth = 2.4;
    roundRect(ctx, x + 1.5, y + 1.5, w - 3, h - 3, 12);
    ctx.stroke();
    // 底部指示燈
    for (let i = 0; i < 5; i++) {
      const lx = x + w / 2 + (i - 2) * 44;
      ctx.fillStyle = 'rgba(159, 216, 232, 0.85)';
      roundRect(ctx, lx - 8, bottom - 15, 16, 4, 2);
      ctx.fill();
    }
    // 向下箭頭（提示 ↓ 壓扁）
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
    ctx.lineWidth = 3.4;
    ctx.lineCap = 'round';
    for (let i = 0; i < 3; i++) {
      const ax = x + w / 2 + (i - 1) * 54;
      const ay = bottom - 70 + Math.sin(t * 4 + i) * 3;
      ctx.beginPath();
      ctx.moveTo(ax - 11, ay);
      ctx.lineTo(ax, ay + 10);
      ctx.lineTo(ax + 11, ay);
      ctx.stroke();
    }
    ctx.restore();
  }

  // 暮色沙丘：沙塵暴——從地面湧上的沙牆（y 200–600），頂端以上的天花板車道是唯一安全的路
  drawSandstorm(o, world) {
    const ctx = this.ctx;
    const { x, y, w } = o;
    const bottom = o.y + o.h;
    const t = world.time;
    ctx.save();
    // 主體：上淡下濃的沙牆
    const g = ctx.createLinearGradient(0, y, 0, bottom);
    g.addColorStop(0, 'rgba(232, 190, 140, 0.05)');
    g.addColorStop(0.12, 'rgba(226, 176, 124, 0.28)');
    g.addColorStop(0.45, 'rgba(206, 146, 98, 0.56)');
    g.addColorStop(1, 'rgba(150, 98, 66, 0.88)');
    ctx.fillStyle = g;
    const steps = 14;
    ctx.beginPath();
    for (let i = 0; i <= steps; i++) {
      const yy = y + ((bottom - y) * i) / steps;
      const wob = Math.sin(yy * 0.045 + t * 5) * 7 + Math.sin(yy * 0.018 - t * 3.2) * 5;
      if (i === 0) ctx.moveTo(x + wob, yy);
      else ctx.lineTo(x + wob, yy);
    }
    for (let i = steps; i >= 0; i--) {
      const yy = y + ((bottom - y) * i) / steps;
      const wob = Math.sin(yy * 0.05 - t * 4.4 + 1.3) * 7 + Math.sin(yy * 0.02 + t * 2.8) * 5;
      ctx.lineTo(x + w + wob, yy);
    }
    ctx.closePath();
    ctx.fill();
    // 沙流帶與風紋
    ctx.save();
    ctx.beginPath();
    ctx.rect(x - 12, y + 26, w + 24, bottom - y - 26);
    ctx.clip();
    for (let k = 0; k < 3; k++) {
      const off = ((t * 90 + k * 140) % (w + 160)) - 80;
      const sg = ctx.createLinearGradient(x + off, 0, x + off + 90, 0);
      sg.addColorStop(0, 'rgba(250, 226, 180, 0)');
      sg.addColorStop(0.5, 'rgba(250, 226, 180, 0.16)');
      sg.addColorStop(1, 'rgba(250, 226, 180, 0)');
      ctx.fillStyle = sg;
      ctx.fillRect(x + off, y + 26, 90, bottom - y - 26);
    }
    ctx.strokeStyle = 'rgba(252, 232, 196, 0.45)';
    ctx.lineWidth = 2.2;
    ctx.lineCap = 'round';
    for (let i = 0; i < 16; i++) {
      const sx = x + ((i * 97) % w);
      const sy = y + 44 + ((i * 53) % (bottom - y - 78));
      const ph = t * (3.4 + (i % 4) * 0.7) + i * 1.7;
      const len = 26 + (i % 5) * 8;
      ctx.globalAlpha = 0.35 + 0.25 * Math.sin(ph);
      ctx.beginPath();
      ctx.moveTo(sx + 12 + Math.sin(ph) * 10, sy);
      ctx.quadraticCurveTo(sx, sy - 4, sx - len, sy + Math.sin(ph * 1.3) * 4);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    ctx.restore();
    // 頂端柔和亮邊
    const top = ctx.createLinearGradient(0, y - 14, 0, y + 30);
    top.addColorStop(0, 'rgba(240, 200, 150, 0)');
    top.addColorStop(0.5, 'rgba(240, 200, 150, 0.28)');
    top.addColorStop(1, 'rgba(240, 200, 150, 0)');
    ctx.fillStyle = top;
    ctx.fillRect(x - 4, y - 14, w + 8, 44);
    // 地面沙堆
    ctx.fillStyle = 'rgba(120, 80, 54, 0.55)';
    ctx.beginPath();
    ctx.ellipse(x + w / 2, GROUND_Y + 4, w / 2 + 10, 9, 0, 0, TAU);
    ctx.fill();
    ctx.restore();
  }

  // 霧之森林：林間泥沼——地面上的寬泥坑（蘆葦、沼氣泡泡與泥面）
  drawBog(o, world) {
    const ctx = this.ctx;
    const x = o.x;
    const w = o.w;
    const top = GROUND_Y;
    const t = world.time;
    ctx.save();
    const g = ctx.createLinearGradient(0, top, 0, top + 110);
    g.addColorStop(0, '#1c2a1c');
    g.addColorStop(0.45, '#0f1a12');
    g.addColorStop(1, '#060c08');
    ctx.fillStyle = g;
    ctx.fillRect(x, top, w, 110);
    // 左右泥壁
    ctx.fillStyle = 'rgba(120, 104, 80, 0.35)';
    ctx.fillRect(x, top, 5, 110);
    ctx.fillRect(x + w - 5, top, 5, 110);
    // 泥面
    ctx.fillStyle = '#3c5536';
    ctx.beginPath();
    ctx.moveTo(x, top + 8);
    for (let i = 0; i <= 12; i++) {
      const px = x + (w * i) / 12;
      const py = top + 6 + Math.sin(t * 2.2 + i * 0.9) * 2.4;
      ctx.lineTo(px, py);
    }
    ctx.lineTo(x + w, top + 16);
    ctx.lineTo(x, top + 16);
    ctx.closePath();
    ctx.fill();
    // 蘆葦與香蒲（長在泥沼後方）
    ctx.strokeStyle = '#4e6a46';
    ctx.lineWidth = 2.6;
    ctx.lineCap = 'round';
    for (const [dx, hgt] of [[18, 34], [32, 46], [w - 20, 38], [w - 36, 48]]) {
      ctx.beginPath();
      ctx.moveTo(x + dx, top + 8);
      ctx.quadraticCurveTo(x + dx + 4, top - hgt * 0.6, x + dx + 8, top - hgt);
      ctx.stroke();
      ctx.fillStyle = '#7a5a3a';
      roundRect(ctx, x + dx + 5, top - hgt - 12, 7, 16, 3);
      ctx.fill();
    }
    // 沼氣泡泡
    for (let i = 0; i < 6; i++) {
      const bx = x + 24 + ((i * 67) % (w - 48));
      const cyc = (t * 0.7 + i * 0.37) % 1;
      const by = top - 2 - cyc * 16;
      ctx.globalAlpha = Math.max(0, 0.7 - cyc * 0.7);
      ctx.strokeStyle = 'rgba(170, 200, 140, 0.75)';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(bx, by, 4 + (i % 3), 0, TAU);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    // 向下箭頭
    ctx.strokeStyle = 'rgba(200, 220, 180, 0.5)';
    ctx.lineWidth = 2.6;
    for (let i = 0; i < 2; i++) {
      const y2 = GROUND_Y + 24 + i * 13;
      ctx.beginPath();
      ctx.moveTo(x + w / 2 - 10, y2);
      ctx.lineTo(x + w / 2, y2 + 8);
      ctx.lineTo(x + w / 2 + 10, y2);
      ctx.stroke();
    }
    ctx.restore();
  }

  // 極光雪原：冰瀑隧道——從天花板垂到離地 58px 的冰壁（y 120–542），只有壓扁鑽得過
  drawIcefall(o, world) {
    const ctx = this.ctx;
    const { x, y, w, h } = o;
    const bottom = y + h;
    const t = world.time;
    ctx.save();
    // 冰瀑主體
    const g = ctx.createLinearGradient(0, y, 0, bottom);
    g.addColorStop(0, 'rgba(150, 196, 228, 0.34)');
    g.addColorStop(0.5, 'rgba(176, 216, 240, 0.52)');
    g.addColorStop(1, 'rgba(214, 238, 250, 0.78)');
    ctx.fillStyle = g;
    ctx.fillRect(x, y, w, h);
    // 垂直冰紋與雪光點
    ctx.save();
    ctx.beginPath();
    ctx.rect(x, y, w, h);
    ctx.clip();
    for (let i = 0; i < 9; i++) {
      const sx = x + 18 + ((i * 41) % (w - 36));
      const lg = ctx.createLinearGradient(0, y, 0, bottom);
      lg.addColorStop(0, 'rgba(255, 255, 255, 0)');
      lg.addColorStop(0.4, 'rgba(255, 255, 255, 0.22)');
      lg.addColorStop(1, 'rgba(255, 255, 255, 0.05)');
      ctx.fillStyle = lg;
      ctx.fillRect(sx, y, 6 + (i % 3) * 3, h);
    }
    for (let i = 0; i < 14; i++) {
      const sx = x + ((i * 73) % w);
      const sy = y + 20 + ((i * 47) % (h - 40));
      ctx.globalAlpha = 0.25 + 0.35 * Math.abs(Math.sin(t * 2 + i * 1.9));
      ctx.fillStyle = '#f2fbff';
      ctx.beginPath();
      ctx.arc(sx, sy, 1.6 + (i % 3) * 0.6, 0, TAU);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    ctx.restore();
    // 底部冰柱鋸齒（垂到 bottom+12，仍高於壓扁玩家）
    ctx.fillStyle = 'rgba(214, 238, 250, 0.85)';
    ctx.beginPath();
    ctx.moveTo(x, bottom);
    for (let i = 0; i < 10; i++) {
      const sx = x + (w * i) / 10;
      const ex = x + (w * (i + 1)) / 10;
      ctx.lineTo(sx + (ex - sx) * 0.5, bottom + 8 + (i % 3) * 3);
    }
    ctx.lineTo(x + w, bottom);
    ctx.closePath();
    ctx.fill();
    // 兩側冰壁
    ctx.fillStyle = 'rgba(230, 246, 255, 0.5)';
    ctx.fillRect(x, y, 4, h);
    ctx.fillRect(x + w - 4, y, 4, h);
    // 底部向下箭頭（提示 ↓ 壓扁）
    ctx.strokeStyle = `rgba(240, 250, 255, ${(0.6 + 0.25 * Math.sin(t * 4)).toFixed(3)})`;
    ctx.lineWidth = 3.4;
    ctx.lineCap = 'round';
    for (let i = 0; i < 3; i++) {
      const ax = x + w / 2 + (i - 1) * 54;
      const ay = bottom - 68 + Math.sin(t * 4 + i) * 3;
      ctx.beginPath();
      ctx.moveTo(ax - 11, ay);
      ctx.lineTo(ax, ay + 10);
      ctx.lineTo(ax + 11, ay);
      ctx.stroke();
    }
    // 邊框
    ctx.strokeStyle = 'rgba(190, 226, 246, 0.7)';
    ctx.lineWidth = 2.2;
    ctx.strokeRect(x + 1, y, w - 2, h);
    ctx.restore();
  }

  drawVines(o, world) {
    const ctx = this.ctx;
    const sway = Math.sin(world.time * 1.8 + o.x * 0.01) * 2.5;
    const barY = o.y - 20;
    ctx.save();
    // 上方橫向粗藤
    ctx.fillStyle = '#25352b';
    roundRect(ctx, o.x - 6, barY, o.w + 12, 16, 8);
    ctx.fill();
    ctx.fillStyle = 'rgba(122, 152, 112, 0.22)';
    roundRect(ctx, o.x - 6, barY, o.w + 12, 4, 2);
    ctx.fill();

    const strands = 4;
    for (let i = 0; i < strands; i++) {
      const sx = o.x + 11 + (i * (o.w - 22)) / (strands - 1);
      const len = o.h + 8 + (i % 2 === 0 ? 4 : 0);
      const dir = i % 2 === 0 ? 1 : -1;
      const tipX = sx + sway * dir;
      const tipY = barY + 12 + len;
      ctx.strokeStyle = i % 2 === 0 ? '#4d6b52' : '#3d5945';
      ctx.lineWidth = i % 2 === 0 ? 5 : 4.4;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(sx, barY + 12);
      ctx.quadraticCurveTo(sx + (i - 1.5) * 5, barY + 12 + len * 0.5, tipX, tipY);
      ctx.stroke();

      // 葉片
      ctx.fillStyle = 'rgba(86, 120, 88, 0.8)';
      ctx.beginPath();
      ctx.ellipse(sx + dir * 8, barY + 36 + i * 7, 8, 3.6, dir * 0.55, 0, TAU);
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(sx - dir * 7, barY + 54 + i * 6, 7, 3.2, -dir * 0.5, 0, TAU);
      ctx.fill();

      // 荊棘
      ctx.fillStyle = '#7c9774';
      for (let k = 0; k < 3; k++) {
        const ty = barY + 28 + k * 24 + (i % 2) * 6;
        const side = (k + i) % 2 === 0 ? 1 : -1;
        ctx.beginPath();
        ctx.moveTo(sx + side * 2, ty);
        ctx.lineTo(sx + side * 10, ty + 5);
        ctx.lineTo(sx + side * 2, ty + 8);
        ctx.closePath();
        ctx.fill();
      }
    }
    ctx.restore();
  }

  drawLaserGate(o, world) {
    const ctx = this.ctx;
    const pulse = 0.72 + 0.28 * Math.sin(world.time * 4 + o.x * 0.02);
    ctx.save();
    // 半透明能量面板
    roundRect(ctx, o.x + 2, o.y - 6, o.w - 4, o.h + 12, 10);
    ctx.fillStyle = 'rgba(12, 22, 40, 0.42)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(159, 216, 232, 0.32)';
    ctx.lineWidth = 1.8;
    ctx.stroke();

    // 三條光束
    ctx.save();
    ctx.shadowColor = 'rgba(159, 216, 232, 0.7)';
    ctx.shadowBlur = 7;
    ctx.strokeStyle = `rgba(176, 226, 240, ${0.75 * pulse})`;
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    for (const y of [o.y + 12, o.y + o.h / 2, o.y + o.h - 12]) {
      ctx.beginPath();
      ctx.moveTo(o.x + 14, y);
      ctx.lineTo(o.x + o.w - 14, y);
      ctx.stroke();
    }
    ctx.restore();

    // 兩側發射器
    for (const ex of [o.x + 3, o.x + o.w - 13]) {
      roundRect(ctx, ex, o.y + 2, 10, o.h - 4, 5);
      ctx.fillStyle = '#1a2a44';
      ctx.fill();
      ctx.strokeStyle = 'rgba(176, 226, 240, 0.6)';
      ctx.lineWidth = 1.6;
      ctx.stroke();
      ctx.fillStyle = 'rgba(240, 201, 138, 0.85)';
      ctx.beginPath();
      ctx.arc(ex + 5, o.y + 9, 2, 0, TAU);
      ctx.fill();
    }
    ctx.restore();
  }

  // ============================================================ 玩家
  // 三種姿態：地面站立／跳躍、地面「壓扁」、天花板倒立（垂直翻轉後沿用同一套跑步身體）
  drawPlayer(player, world, isMenu, dt = 0) {
    const ctx = this.ctx;
    const cx = player.x + PLAYER.width / 2;
    const phase = this.animTime * 15;
    const lane = isMenu ? 'ground' : player.lane;
    const flat = !isMenu && lane === 'ground' && player.flat;
    const height = flat ? PLAYER.flatHeight : player.height;

    // ---- 轉場動畫（上天花板／壓扁；0.14 秒，附翻轉） ----
    let visualY = player.y;
    let rot = 0;
    const tw = this.poseTween;
    if (tw && !isMenu) {
      tw.t += dt;
      const e = Math.min(1, tw.t / tw.dur);
      const ease = e * e * (3 - 2 * e);
      visualY = lerp(tw.fromY, tw.toY, ease);
      rot = (1 - ease) * Math.PI;
      if (e >= 1) this.poseTween = null;
    }

    // ---- 影子（依所在車道畫在地面或天花板） ----
    ctx.save();
    if (lane === 'ceiling') {
      const dist = Math.max(0, player.y - CEILING_Y);
      const sc = clamp(1 - dist / 430, 0.3, 1);
      ctx.fillStyle = `rgba(0, 0, 0, ${0.3 * sc})`;
      ctx.beginPath();
      ctx.ellipse(cx, CEILING_Y + 6, 32 * sc, 6 * sc, 0, 0, TAU);
      ctx.fill();
    } else {
      const dist = Math.max(0, GROUND_Y - player.y);
      const sc = clamp(1 - dist / 430, 0.3, 1);
      ctx.fillStyle = `rgba(0, 0, 0, ${0.32 * sc})`;
      ctx.beginPath();
      ctx.ellipse(cx, GROUND_Y + 7, (flat ? 40 : 34) * sc, 8 * sc, 0, 0, TAU);
      ctx.fill();
    }
    ctx.restore();

    // ---- 無敵星／磁鐵光環（以身體中心為圓心） ----
    const cy = lane === 'ceiling' ? player.y + height / 2 : player.y - height / 2;
    const ringR = flat ? 42 : 52;
    if (player.star > 0 && !isMenu) {
      ctx.save();
      ctx.strokeStyle = `rgba(240, 214, 140, ${0.42 + 0.16 * Math.sin(world.time * 6)})`;
      ctx.lineWidth = 2;
      ctx.setLineDash([7, 9]);
      ctx.lineDashOffset = -world.time * 38;
      ctx.beginPath();
      ctx.arc(cx, cy, ringR, 0, TAU);
      ctx.stroke();
      ctx.restore();
    }
    if (player.magnet > 0 && !isMenu) {
      ctx.save();
      ctx.strokeStyle = 'rgba(143, 184, 232, 0.45)';
      ctx.lineWidth = 2;
      const r = ringR + Math.sin(world.time * 5) * 2.5;
      for (let k = 0; k < 2; k++) {
        ctx.beginPath();
        ctx.arc(cx, cy, r, world.time * 2.2 + k * Math.PI, world.time * 2.2 + k * Math.PI + 1.05);
        ctx.stroke();
      }
      ctx.restore();
    }
    if (player.spring > 0 && !isMenu) {
      // 彈簧鞋：三枚循環往上飄的綠色小箭頭
      ctx.save();
      ctx.strokeStyle = 'rgba(159, 227, 176, 0.85)';
      ctx.lineWidth = 2.4;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      for (let k = 0; k < 3; k++) {
        const ph = (world.time * 1.7 + k / 3) % 1;
        const ax = cx - 26 + k * 26;
        const ay = cy + 34 - ph * 46;
        ctx.globalAlpha = 0.2 + 0.65 * Math.sin(ph * Math.PI);
        ctx.beginPath();
        ctx.moveTo(ax - 6, ay + 5);
        ctx.lineTo(ax, ay);
        ctx.lineTo(ax + 6, ay + 5);
        ctx.stroke();
      }
      ctx.restore();
    }
    if (player.double > 0 && !isMenu) {
      // 雙倍金幣：金色光圈＋飄浮的「×2」字樣
      ctx.save();
      ctx.strokeStyle = `rgba(242, 198, 109, ${0.45 + 0.18 * Math.sin(world.time * 5)})`;
      ctx.lineWidth = 2;
      ctx.setLineDash([10, 7]);
      ctx.lineDashOffset = world.time * 30;
      ctx.beginPath();
      ctx.arc(cx, cy, ringR + 6, 0, TAU);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.font = 'bold 15px "Microsoft JhengHei", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineWidth = 3.5;
      ctx.strokeStyle = 'rgba(43, 34, 16, 0.85)';
      ctx.fillStyle = '#fbe3a6';
      const ty = (lane === 'ceiling' ? cy + ringR + 14 : cy - ringR - 14) + Math.sin(world.time * 4) * 2;
      ctx.strokeText('×2', cx, ty);
      ctx.fillText('×2', cx, ty);
      ctx.restore();
    }
    if (player.dash > 0 && !isMenu) {
      // 衝刺暴走：向左拖出的橘色火焰尾流＋橘色虛線光環
      ctx.save();
      const pulse = 0.72 + 0.28 * Math.sin(world.time * 22);
      ctx.lineCap = 'round';
      for (let k = 0; k < 4; k++) {
        const yy = cy - 21 + k * 14;
        const len = 34 + ((k * 13 + Math.floor(world.time * 20) * 19) % 26);
        const lg = ctx.createLinearGradient(cx - 20 - len, 0, cx - 12, 0);
        lg.addColorStop(0, 'rgba(255, 140, 70, 0)');
        lg.addColorStop(1, `rgba(255, 190, 112, ${(0.72 * pulse).toFixed(3)})`);
        ctx.strokeStyle = lg;
        ctx.lineWidth = 6.2 - k * 0.8;
        ctx.beginPath();
        ctx.moveTo(cx - 20 - len * pulse, yy);
        ctx.lineTo(cx - 10, yy);
        ctx.stroke();
      }
      ctx.strokeStyle = `rgba(255, 170, 96, ${(0.65 + 0.25 * Math.sin(world.time * 14)).toFixed(3)})`;
      ctx.lineWidth = 2.6;
      ctx.setLineDash([6, 6]);
      ctx.lineDashOffset = world.time * 46;
      ctx.beginPath();
      ctx.arc(cx + 2, cy, ringR - 4, 0, TAU);
      ctx.stroke();
      ctx.restore();
    }
    if (player.feather && !isMenu) {
      // 不死鳥之羽：暖橘色柔和光環＋三枚環繞的小羽毛火星
      ctx.save();
      const fg = ctx.createRadialGradient(cx, cy, ringR * 0.5, cx, cy, ringR + 14);
      fg.addColorStop(0, 'rgba(255, 150, 90, 0.0)');
      fg.addColorStop(1, 'rgba(255, 150, 90, 0.20)');
      ctx.fillStyle = fg;
      ctx.beginPath();
      ctx.arc(cx, cy, ringR + 14, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = `rgba(255, 178, 122, ${(0.5 + 0.22 * Math.sin(world.time * 5.5)).toFixed(3)})`;
      ctx.lineWidth = 2;
      ctx.setLineDash([5, 8]);
      ctx.lineDashOffset = -world.time * 30;
      ctx.beginPath();
      ctx.arc(cx, cy, ringR + 4, 0, TAU);
      ctx.stroke();
      ctx.setLineDash([]);
      for (let k = 0; k < 3; k++) {
        const a = world.time * 1.8 + k * (TAU / 3);
        const fx = cx + Math.cos(a) * (ringR + 8);
        const fy = cy + Math.sin(a) * (ringR * 0.62) - 4;
        ctx.fillStyle = 'rgba(255, 206, 150, 0.9)';
        ctx.beginPath();
        ctx.ellipse(fx, fy, 3.2, 5.2, a + Math.PI / 2, 0, TAU);
        ctx.fill();
        ctx.fillStyle = 'rgba(255, 240, 220, 0.85)';
        ctx.beginPath();
        ctx.arc(fx, fy, 1.4, 0, TAU);
        ctx.fill();
      }
      ctx.restore();
    }
    if (world.fever > 0 && !isMenu) {
      // 金幣狂熱：金橘色脈動光環＋上升火星
      ctx.save();
      const fp = 1 + Math.sin(world.time * 9) * 0.06;
      ctx.strokeStyle = `rgba(255, 196, 84, ${(0.5 + 0.25 * Math.sin(world.time * 9)).toFixed(3)})`;
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.arc(cx, cy, (ringR + 10) * fp, 0, TAU);
      ctx.stroke();
      ctx.fillStyle = 'rgba(255, 214, 120, 0.8)';
      for (let k = 0; k < 5; k++) {
        const ph = (world.time * 1.6 + k / 5) % 1;
        const ax = cx - 30 + k * 15 + Math.sin(world.time * 5 + k) * 4;
        const ay = cy + 28 - ph * 66;
        ctx.globalAlpha = 0.75 * Math.sin(ph * Math.PI);
        ctx.beginPath();
        ctx.arc(ax, ay, 2.2, 0, TAU);
        ctx.fill();
      }
      ctx.restore();
    }

    // ---- 身體 ----
    const flicker = player.invincible > 0 && Math.floor(world.time * 24) % 2 === 0 && !isMenu;
    ctx.save();
    ctx.globalAlpha = flicker ? 0.5 : 1;
    ctx.translate(cx, visualY);
    if (rot !== 0) ctx.rotate(rot);
    // 第十一版：依 world.skin 選用時裝調色盤（只影響外觀）
    const skin = SKINS.find((sk) => sk.id === world.skin) || SKINS[0];
    const pal = skin.palette;
    if (flat && lane === 'ground') {
      this.drawFlatLocal(player, phase, pal);
    } else {
      ctx.save();
      if (lane === 'ceiling') ctx.scale(1, -1);
      this.drawRunLocal(player, phase, pal);
      ctx.restore();
    }
    ctx.restore();

    // ---- 護盾泡泡（柔和薄荷綠） ----
    if (player.shield) {
      const radius = flat ? 42 : 52;
      const pulse = 1 + Math.sin(world.time * 5) * 0.035;
      ctx.save();
      const g = ctx.createRadialGradient(cx, cy, radius * 0.45, cx, cy, radius * pulse);
      g.addColorStop(0, 'rgba(143, 216, 196, 0.02)');
      g.addColorStop(0.8, 'rgba(143, 216, 196, 0.08)');
      g.addColorStop(1, 'rgba(143, 216, 196, 0.2)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(cx, cy, radius * pulse, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = 'rgba(174, 232, 215, 0.85)';
      ctx.lineWidth = 2;
      ctx.shadowColor = '#8fd8c4';
      ctx.shadowBlur = 8;
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(cx, cy, radius * pulse - 7, world.time * 2.0, world.time * 2.0 + 0.65);
      ctx.stroke();
      ctx.restore();
    }

    this.poseFeetY = visualY;
  }

  // 以「腳底在原點、身體往 -y 延伸」的區域座標繪製跑步／跳躍身體。
  // 天花板車道只要先用 ctx.scale(1, -1) 翻轉，就能沿用同一套動作。
  drawRunLocal(player, phase, pal = SKINS[0].palette) {
    const ctx = this.ctx;
    const airborne = !player.onGround;
    const rising = player.lane === 'ceiling' ? player.vy > 60 : player.vy < -60;
    const limb = pal.limb;
    const accent = pal.scarf;

    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    // 圍巾
    const wave = Math.sin(phase * 1.15) * 5;
    ctx.save();
    ctx.strokeStyle = accent;
    ctx.shadowColor = rgba(pal.scarf, 0.6);
    ctx.shadowBlur = 6;
    ctx.lineWidth = 6.5;
    ctx.beginPath();
    ctx.moveTo(-6, -49);
    ctx.quadraticCurveTo(-28, -55 + wave, -54, -46 - wave);
    ctx.stroke();
    ctx.lineWidth = 4.5;
    ctx.beginPath();
    ctx.moveTo(-6, -45);
    ctx.quadraticCurveTo(-24, -37 + wave, -45, -37 + wave);
    ctx.stroke();
    ctx.restore();

    // 後手臂
    const armSwing = airborne ? -0.7 : Math.sin(phase + Math.PI);
    ctx.strokeStyle = pal.limbBack;
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(0, -47);
    ctx.lineTo(-armSwing * 13, -38);
    ctx.lineTo(-armSwing * 17 - 4, -27);
    ctx.stroke();

    // 雙腿
    ctx.shadowColor = rgba(pal.suit[1], 0.45);
    ctx.shadowBlur = 5;
    if (airborne) {
      const tuck = rising ? 1 : 0.55;
      ctx.strokeStyle = limb;
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.moveTo(0, -26);
      ctx.lineTo(13 * tuck + 2, -15);
      ctx.lineTo(17 * tuck + 2, -4);
      ctx.stroke();
      ctx.strokeStyle = pal.limbBack;
      ctx.beginPath();
      ctx.moveTo(0, -26);
      ctx.lineTo(-13, -19);
      ctx.lineTo(-24 - 4 * tuck, -10 - 3 * tuck);
      ctx.stroke();
    } else {
      for (const [offset, color] of [[0, pal.limbBack], [Math.PI, limb]]) {
        const swing = Math.sin(phase + offset);
        ctx.strokeStyle = color;
        ctx.lineWidth = 7;
        ctx.beginPath();
        ctx.moveTo(0, -26);
        ctx.lineTo(swing * 9, -14 + Math.max(0, -swing) * 2);
        ctx.lineTo(swing * 21, -1 - Math.max(0, swing) * 5);
        ctx.stroke();
      }
    }

    // 身體
    ctx.shadowColor = rgba(pal.suit[1], 0.5);
    ctx.shadowBlur = 8;
    const suit = ctx.createLinearGradient(0, -56, 0, -24);
    suit.addColorStop(0, pal.suit[0]);
    suit.addColorStop(0.45, pal.suit[1]);
    suit.addColorStop(1, pal.suit[2]);
    ctx.fillStyle = suit;
    roundRect(ctx, -13, -56, 26, 33, 9);
    ctx.fill();

    // 胸前發光條（柔和暖色）
    ctx.shadowBlur = 4;
    ctx.shadowColor = rgba(pal.stripe, 0.5);
    ctx.fillStyle = pal.stripe;
    roundRect(ctx, -3, -49, 11, 4, 2);
    ctx.fill();
    roundRect(ctx, -3, -42, 7, 3, 1.5);
    ctx.fill();

    // 前手臂
    ctx.shadowColor = rgba(pal.suit[1], 0.45);
    ctx.shadowBlur = 5;
    ctx.strokeStyle = limb;
    ctx.lineWidth = 6.5;
    ctx.beginPath();
    ctx.moveTo(2, -47);
    ctx.lineTo(armSwing * 15 + 2, -38);
    ctx.lineTo(armSwing * 21 + 4, -28);
    ctx.stroke();

    // 頭
    ctx.shadowColor = rgba(pal.suit[1], 0.45);
    ctx.shadowBlur = 6;
    ctx.fillStyle = pal.head;
    ctx.beginPath();
    ctx.arc(2, -64, 11, 0, TAU);
    ctx.fill();

    // 面罩
    ctx.shadowBlur = 0;
    ctx.fillStyle = pal.visor;
    roundRect(ctx, 3, -69, 12, 8, 4);
    ctx.fill();
    ctx.fillStyle = pal.eye;
    roundRect(ctx, 6, -67, 6, 2.5, 1.2);
    ctx.fill();

    ctx.restore();
  }

  // 壓扁姿態：只有約 30px 高的扁扁跑者（可穿過離地 58px 的障礙）
  drawFlatLocal(player, phase, pal = SKINS[0].palette) {
    const ctx = this.ctx;
    const limb = pal.limb;
    const accent = pal.scarf;
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    // 圍巾（拖在後面）
    const wave = Math.sin(phase * 1.2) * 3;
    ctx.strokeStyle = accent;
    ctx.shadowColor = rgba(pal.scarf, 0.55);
    ctx.shadowBlur = 5;
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(-14, -16);
    ctx.quadraticCurveTo(-34, -20 + wave, -52, -12 - wave);
    ctx.stroke();

    // 小短腿（快速擺動）
    const kick = Math.sin(phase) * 3;
    ctx.strokeStyle = limb;
    ctx.shadowColor = rgba(pal.suit[1], 0.4);
    ctx.shadowBlur = 4;
    ctx.lineWidth = 5.5;
    ctx.beginPath();
    ctx.moveTo(-8, -8);
    ctx.lineTo(-12 - kick, -2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(6, -8);
    ctx.lineTo(10 + kick, -2);
    ctx.stroke();

    // 被壓扁的身體
    ctx.shadowColor = rgba(pal.suit[1], 0.45);
    ctx.shadowBlur = 6;
    const suit = ctx.createLinearGradient(0, -26, 0, -4);
    suit.addColorStop(0, pal.suit[0]);
    suit.addColorStop(0.55, pal.suit[1]);
    suit.addColorStop(1, pal.suit[2]);
    ctx.fillStyle = suit;
    roundRect(ctx, -22, -26, 42, 20, 9);
    ctx.fill();

    // 胸前暖色條
    ctx.shadowBlur = 3;
    ctx.fillStyle = pal.stripe;
    roundRect(ctx, 0, -19, 9, 3.5, 1.7);
    ctx.fill();

    // 被壓扁的頭
    ctx.shadowColor = rgba(pal.suit[1], 0.4);
    ctx.shadowBlur = 5;
    ctx.fillStyle = pal.head;
    ctx.beginPath();
    ctx.ellipse(24, -14, 12, 8.5, 0, 0, TAU);
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.fillStyle = pal.visor;
    roundRect(ctx, 27, -17, 9.5, 5.5, 2.6);
    ctx.fill();
    ctx.fillStyle = pal.eye;
    roundRect(ctx, 30, -15.6, 4.6, 2.2, 1.1);
    ctx.fill();

    ctx.restore();
  }

  // ---------- 飄浮提示文字 ----------
  drawFloaters() {
    if (this.floaters.length === 0) return;
    const ctx = this.ctx;
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    for (const f of this.floaters) {
      const a = clamp(f.life / f.max, 0, 1);
      const pop = f.life > f.max - 0.12 ? 0.7 + 0.3 * ((f.max - f.life) / 0.12) : 1;
      ctx.globalAlpha = Math.min(1, a * 1.6);
      ctx.font = `bold ${Math.round(f.size * pop)}px "Microsoft JhengHei", sans-serif`;
      ctx.lineWidth = Math.max(3, f.size * 0.24);
      ctx.strokeStyle = 'rgba(8, 7, 26, 0.82)';
      ctx.strokeText(f.text, f.x, f.y);
      ctx.fillStyle = f.color;
      ctx.fillText(f.text, f.x, f.y);
    }
    ctx.restore();
  }

  // ---------- 粒子 ----------
  drawParticles() {
    const ctx = this.ctx;
    if (this.particles.length === 0) return;
    ctx.save();
    for (const p of this.particles) {
      const alpha = clamp(p.life / Math.min(0.4, p.max), 0, 1);
      ctx.globalAlpha = alpha * 0.85;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size * (0.45 + 0.55 * alpha), 0, TAU);
      ctx.fill();
    }
    ctx.restore();
  }
}
