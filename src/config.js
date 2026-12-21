// 遊戲設定集中管理：所有數值調整都在這裡，方便平衡與測試。
export const VIEW = { width: 1280, height: 720 };
export const GROUND_Y = 600;
export const CEILING_Y = 120; // 天花板底面（玩家倒立時腳底的位置；頂部 0–120px 是天花板厚板）

export const PLAYER = {
  x: 240,
  width: 44,
  height: 72,
  flatHeight: 30, // 「壓扁」在跑道上行走時的高度
  gravity: 2600,
  jumpVelocity: -1050, // 地面起跳（往上）
  doubleJumpVelocity: -930,
  maxFallSpeed: 1500,
  jumpCutVelocity: -420,
  coyoteTime: 0.08,
  jumpBufferTime: 0.1,
  invincibleTime: 1.2,
  flipCooldown: 0.22, // 上／下切換車道（天花板／壓扁）的冷卻時間
};

// 速度曲線刻意保持溫和：難度主要來自「更多、更複雜的障礙圖樣」，而不是一味加速。
// 500 → 780 px/s（+56%），1,800 公尺封頂。
export const SPEED = {
  base: 500,
  max: 780,
  rampDistance: 18000,
};

// 障礙難度 d：0 → 1 的區間比速度曲線長（3,600 公尺才到 1），
// 所以速度封頂後，圖樣池仍會持續往更難的圖樣傾斜。
export const DIFFICULTY = {
  rampDistance: 36000,
};

// 背景區域：每跑 ZONE.length（12,000px = 1,200 公尺）進入下一個區域，六個區域循環。
// 每個區域有專屬的障礙圖樣（見 spawner.js 的 zones）；
// 第 5 區「熔岩火山」與第 6 區「雷電雲海」是極端地形區（見 HAZARD）。
export const ZONE = {
  length: 12000,
  count: 6,
  names: ['月夜港灣', '暮色沙丘', '霧之森林', '極光雪原', '熔岩火山', '雷電雲海'],
  hints: ['', '', '', '', '地面是岩漿！按 ↑ 抓緊天花板', '天花板帶電！按 ↓ 回到地面'],
  transition: 650, // 進入新區域後用多少 px 的距離平滑淡出淡入（約 1 秒）
};

// 第九版：極端地形區（六區循環中的第 5、6 區，相反設計）
// - 熔岩火山（lavaZone 4）：地面全是岩漿，只能走天花板；在地面車道且腳底貼近地面就會被燒到
// - 雷電雲海（stormZone 5）：天花板是帶電雷雲，只能待在地面；只要待在頭頂車道就會觸電
// 進入該區後的前 onset px（約 1 秒）是緩衝區，讓玩家看到提示後有時間按 ↑／↓ 切換車道。
export const HAZARD = {
  onset: 600,
  lavaZone: 4,
  stormZone: 5,
  lavaMargin: 6,
};

export const OBSTACLE = {
  // 通用（所有區域）
  spike: { w: 46, h: 46 },
  // 月夜港灣：貨櫃、無人機、天花板吊鉤尖刺、擺盪吊鉤
  drone: { w: 64, h: 42, hover: 58 },
  wall: { w: 58, h: 230 },
  ceilingSpike: { w: 46, h: 46 },
  swing: { w: 56, h: 56, hangY: 184, amp: 70, period: 2.8 }, // 吊鉤球：y 184–240、左右擺盪 ±70px
  beam: { w: 104, h: 36, clearance: 58 },
  // 暮色沙丘：流沙坑、沙暴噴柱、天花板岩壁
  pit: { w: 168, depth: 110 },
  geyser: { w: 56, h: 140, warn: 0.6, active: 0.9, period: 2.6 }, // 沙暴噴柱：0.6 秒預警 → 0.9 秒噴發
  ceilingWall: { w: 58, h: 230 },
  // 霧之森林：滾木、垂掛荊棘、樹冠缺口
  log: { w: 110, h: 68 },
  vines: { w: 96, h: 90, clearance: 58 },
  ceilingPit: { w: 168 },
  // 極光雪原：雷射閘、冰柱、冰壁夾層
  laserGate: { w: 112, h: 64, clearance: 58 },
  icicle: { w: 36, h: 78, triggerTime: 0.52, fallVy: 300, gravity: 3200, rest: 1.0 }, // 冰柱：玩家接近時掉落
  beamTall: { w: 104, h: 124, clearance: 58 },
  // 第五版：與地圖連動的大型環境陷阱（每個背景一種，強迫玩家使用特定路線）
  // 月夜港灣：低空輸送帶——佔 y = 196..542，只能「↓ 壓扁」或「↑ 天花板」
  gantry: { w: 360, topY: 196, clearance: 58 },
  // 暮色沙丘：沙塵暴——佔 y = 200..600，只能「↑ 天花板倒立」（跳躍、二段跳都躲不過）
  sandstorm: { w: 380, topY: 200 },
  // 霧之森林：林間泥沼——地面上的寬泥坑，要跳過或走天花板
  bog: { w: 260, depth: 110 },
  // 極光雪原：冰瀑隧道——從天花板垂到離地 58px，只能「↓ 壓扁」鑽過去
  icefall: { w: 340, clearance: 58 },
};

export const COIN = { radius: 13, hitRadius: 12 };

// ====================================================================
// 第十版：金幣進化、寶藏地道與冒險事件
// ====================================================================

// 誘惑金幣（bait，紅金色）：刻意放在危險旁的高分金幣。
// 它仍是一枚金幣（照常算金幣數、連擊與加倍），撿到再額外 +bonus 分。
export const BAIT = {
  firstDelay: 1400, // 開局後多少 px 出現第一枚
  respawnMin: 1900,
  respawnMax: 3200,
  bonus: 20,
};

// 金幣雨：每隔一段距離隨機降下一陣「會掉下來的金幣」。
export const COIN_RAIN = {
  firstDelay: 2400,
  respawnMin: 5400,
  respawnMax: 9000,
  duration: 3.6, // 持續秒數
  spawnEvery: 0.13, // 每隔幾秒掉一批
  batchMin: 2,
  batchMax: 3,
  fallSpeed: 250,
};

// 寶箱：稀有、要跳起來才碰得到；打開一次噴出 20 枚金幣與 +100 分。
export const CHEST = {
  width: 56,
  height: 46,
  rise: 100, // 一般區域：離地 100px（要小跳）
  ceilingRise: 92, // 火山區：從天花板往下 92px（倒立時要跳）
  coins: 20,
  bonus: 100,
  firstDelay: 1900,
  respawnMin: 4700,
  respawnMax: 7600,
};

// 寶藏地道（第十版）：地面／天花板上的發光地道口，進入後騎乘一段「寶藏地道」地圖，
// 裡面沒有致命障礙、只有大量金幣與 2 個寶箱；出口直接把你送到「下一片地圖」的開頭附近。
export const TUNNEL = {
  width: 132,
  height: 154,
  firstDelay: 2600, // 開局後多少 px 才可能出現第一個地道口
  respawnMin: 5200, // 下一個地道口的距離間隔
  respawnMax: 8200,
  retryMin: 700, // 這次沒抽中（chance）時，多久後再試
  retryMax: 1200,
  chance: 0.72,
  rideDistance: 4800, // 寶藏地道長度（px，約 6–8 秒）
  exitWarp: 240, // 出口傳送到下一區起點後多少 px
  coins: 66, // 地道內金幣總數（隨機編隊）
  chests: 2,
  bonus: 200, // 離開地道時的探索獎勵分
};

// 第十版：結算評價（依本局分數）
export const RANKS = [
  { letter: 'S', title: '傳說霓虹跑者', min: 15000 },
  { letter: 'A', title: '霓虹高手', min: 8000 },
  { letter: 'B', title: '街頭好手', min: 3000 },
  { letter: 'C', title: '見習跑者', min: 800 },
  { letter: 'D', title: '暖身中', min: 0 },
];

// 八種道具（收集型）：護盾、彈簧鞋、磁鐵、時光沙漏、雙倍金幣、衝刺暴走、無敵星、不死鳥之羽
// 第六版：道具出現頻率調低（約每 3.6–5.6 公里一次，比第五版稀有 2 倍以上），並新增「彈簧鞋」與「雙倍金幣」
export const POWERUP = {
  radius: 18,
  height: 118, // 距離地面高度
  firstDelay: 1600, // 開局後多少 px 出現第一個道具
  respawnMin: 3600,
  respawnMax: 5600,
  magnet: { duration: 7, radius: 300, pull: 950 },
  star: { duration: 6 },
  slow: { duration: 6, factor: 0.78 },
  spring: { duration: 8, extraJumps: 1 }, // 彈簧鞋：時效內可額外多一次空中跳（共三段跳）
  double: { duration: 8, multiplier: 2 }, // 雙倍金幣：每枚金幣算 2 枚（分數與連擊加倍）
  dash: { duration: 4, speedFactor: 1.5, coinRadius: 170, coinPull: 1100 }, // 第七版：衝刺暴走——無敵向前衝、加速 1.5 倍、撞碎一般障礙、自動吸金幣
  feather: { invincible: 1.6 }, // 第九版：不死鳥之羽——致命一擊時消耗羽毛、原地重生並獲得 1.6 秒無敵（非計時型道具）
};

// 第七版：連擊狂熱（FEVER）——連擊數每跨過 20 的倍數就觸發 6 秒，期間每枚金幣算 2 枚（可與雙倍金幣疊加為 ×4）
export const FEVER = {
  threshold: 20,
  duration: 6,
  multiplier: 2,
};

// 第七版：極限閃避（GRAZE）——障礙邊緣在 16px 內擦身而過且未碰撞，每個障礙只算一次，+15 分
export const GRAZE = {
  range: 16,
  bonus: 15,
};

// 第八版：金幣的用途——局內復活（同一局第 1 次 50 金幣、第 2 次 100 金幣，每局最多 2 次）
export const REVIVE = {
  costs: [50, 100],
  invincible: 2.2, // 復活後無敵秒數（可安全穿過撞死你的障礙）
};

// 第八版：金幣的用途——商店永久升級（每項限購一次，存於 localStorage）
export const SHOP_ITEMS = [
  { id: 'startShield', name: '開局護盾', desc: '每局開局自帶護盾（可擋一次撞擊）', price: 120 },
  { id: 'magnetPlus', name: '磁鐵強化', desc: '磁鐵持續時間 7 秒 → 10 秒', price: 150 },
  { id: 'feverPlus', name: '狂熱延長', desc: '金幣狂熱持續時間 6 秒 → 8 秒', price: 180 },
];

export const SCORING = {
  distanceDivisor: 10, // 10 px = 1 公尺
  coinValue: 10, // 每枚金幣 10 分
  comboWindow: 3.0, // 連續收集金幣的連擊維持時間（秒）
  comboStep: 5, // 每 5 枚金幣觸發一次連擊獎勵
  comboBonus: 10, // 第一階連擊獎勵 10 分，之後每階 +10
  comboMaxTier: 3, // 連擊獎勵最多 3 階（+30 分）
  smashBonus: 20, // 無敵星撞碎一個障礙物的加分
};

export const SPAWN = {
  x: VIEW.width + 80,
  // 生成間隔（秒）＝ min + rng × max；越後期越短（但速度已封頂，所以不會無限變快）
  gapTimeMin: { early: 1.02, late: 0.84 },
  gapTimeMax: { early: 0.50, late: 0.34 },
};
