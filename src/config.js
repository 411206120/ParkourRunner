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
  firstDelay: 1600, // 開局後多少 px 出現第一枚
  respawnMin: 2600, // 第十一版：出現頻率降低（金幣總量減少）
  respawnMax: 4200,
  bonus: 20,
};

// 第十一版：自由金幣編隊——不再每段空隙都給，只在一部分空隙出現 3–5 枚（原本每段 4–6 枚）
export const FREE_COINS = {
  chance: 0.62, // 有多少比例的空隙會補上編隊
  min: 3,
  max: 5,
  stepMin: 42,
  stepMax: 50,
};

// 金幣雨：每隔一段距離隨機降下一陣「會掉下來的金幣」。
export const COIN_RAIN = {
  firstDelay: 3600,
  respawnMin: 9000, // 第十一版：金幣雨更稀有
  respawnMax: 14000,
  duration: 2.6, // 持續秒數（原本 3.6 秒）
  spawnEvery: 0.18, // 每隔幾秒掉一批（原本 0.13 秒）
  batchMin: 1,
  batchMax: 2,
  fallSpeed: 250,
};

// 寶箱：稀有、要跳起來才碰得到；打開一次噴出 20 枚金幣與 +100 分。
export const CHEST = {
  width: 56,
  height: 46,
  rise: 100, // 一般區域：離地 100px（要小跳）
  ceilingRise: 92, // 火山區：從天花板往下 92px（倒立時要跳）
  coins: 12, // 第十一版：開箱金幣 20 → 12（金幣總量減少）
  bonus: 100,
  firstDelay: 2400,
  respawnMin: 6200, // 第十一版：寶箱更稀有
  respawnMax: 9800,
};

// 寶藏地道（第十版）：地面／天花板上的發光地道口，進入後騎乘一段「寶藏地道」地圖，
// 裡面沒有致命障礙、只有大量金幣與 2 個寶箱；出口直接把你送到「下一片地圖」的開頭附近。
export const TUNNEL = {
  width: 132,
  height: 154,
  firstDelay: 5000, // 開局後多少 px 才可能出現第一個地道口
  respawnMin: 14000, // 第十一版：地道口間隔大幅拉長（原本 5,200–8,200px，300 秒剩約 5 次）
  respawnMax: 22000,
  retryMin: 3200, // 這次沒抽中（chance）時，多久後再試（原本 700–1,200px）
  retryMax: 5600,
  chance: 0.22, // 第十一版：出現機率 0.72 → 0.22（地道不再滿街都是）
  rideDistance: 4200, // 寶藏地道長度（px，約 6–7 秒）
  exitWarp: 240, // 出口傳送到下一區起點後多少 px
  coins: 40, // 地道內金幣總數（原本 66 枚）
  chests: 1, // 地道內寶箱（原本 2 個）
  bonus: 200, // 離開地道時的探索獎勵分
};

// ====================================================================
// 第十一版：角色時裝（金幣商店兌換，只改外觀，不影響能力與公平性）
// 第十二版：金幣價格全面調漲（時裝 900／1,100／1,300／1,800 金幣）
// ====================================================================
// palette：suit[上,中,下漸層]、limb 前肢、limbBack 後肢、scarf 圍巾、
//          stripe 胸前發光條、head 頭盔、visor 面罩、eye 護目鏡。
export const SKINS = [
  {
    id: 'default', name: '霓虹跑者', desc: '經典青藍跑裝＋桃紅圍巾（預設）', price: 0,
    palette: { suit: ['#b6ebf1', '#72cfdd', '#4a9dbb'], limb: '#e8f2f4', limbBack: '#a7c6d0', scarf: '#e07a9f', stripe: '#f0a86a', head: '#e9f4f6', visor: '#0e1a2a', eye: '#8fd8e4' },
  },
  {
    id: 'phoenix', name: '熾焰鳳凰', desc: '烈焰橘紅跑裝＋金黃圍巾，像不死鳥一樣衝刺', price: 900,
    palette: { suit: ['#ffe2a6', '#ff9a5c', '#c8422e'], limb: '#fff0d8', limbBack: '#f0b07a', scarf: '#ffd166', stripe: '#fff1c9', head: '#fff3df', visor: '#3a1410', eye: '#ffd166' },
  },
  {
    id: 'aurora', name: '極光精靈', desc: '薄荷極光跑裝＋薰衣草紫圍巾，冷冷地發光', price: 1100,
    palette: { suit: ['#d7fff2', '#74e6c6', '#2b9e9a'], limb: '#e6fff8', limbBack: '#8fd9cc', scarf: '#c3b0ff', stripe: '#eaffff', head: '#f0fffb', visor: '#0d2b2e', eye: '#b8fff0' },
  },
  {
    id: 'midnight', name: '午夜忍者', desc: '深藍夜色跑裝＋霓虹綠圍巾，低調又銳利', price: 1300,
    palette: { suit: ['#5b6bd6', '#2a328a', '#151a4a'], limb: '#aab4ee', limbBack: '#6c77bd', scarf: '#7dffb0', stripe: '#9ff7ff', head: '#c8d2ff', visor: '#070a1f', eye: '#7dffb0' },
  },
  {
    id: 'legend', name: '黃金傳說', desc: '閃耀金黃跑裝＋純白圍巾，傳說跑者的象徵', price: 1800,
    palette: { suit: ['#fff7d1', '#ffd45e', '#c98a1e'], limb: '#fff3cf', limbBack: '#e6bd77', scarf: '#ffffff', stripe: '#fffbe8', head: '#fffbe8', visor: '#3d2a09', eye: '#ffd45e' },
  },
];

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

// 第八版：金幣的用途——局內復活（第十一版 50／100；第十二版調漲為 200／400，每局最多 2 次）
export const REVIVE = {
  costs: [200, 400],
  invincible: 2.2, // 復活後無敵秒數（可安全穿過撞死你的障礙）
};

// 第八版：金幣的用途——商店永久升級（每項限購一次，存於 localStorage；第十二版價格調漲）
export const SHOP_ITEMS = [
  { id: 'startShield', name: '開局護盾', desc: '每局開局自帶護盾（可擋一次撞擊）', price: 500 },
  { id: 'magnetPlus', name: '磁鐵強化', desc: '磁鐵持續時間 7 秒 → 10 秒', price: 650 },
  { id: 'feverPlus', name: '狂熱延長', desc: '金幣狂熱持續時間 6 秒 → 8 秒', price: 800 },
];

// ====================================================================
// 第十二版：天賦系統——金幣的第二個長期去處（六種天賦、每種 5 級、逐級變貴）
// 天賦只增加能力與容錯，不改變既有關卡的可行解法（19 項公平性模擬不受影響）。
// ====================================================================
export const TALENT = {
  maxLevel: 5,
  costs: [200, 400, 700, 1100, 1600], // 升到 Lv.1..Lv.5 的價格（每項天賦相同，全部滿級 4,000）
  ids: ['greed', 'wealth', 'combo', 'fever', 'luck', 'haggle'],
  greedRadiusPerLevel: 36, // 聚寶磁場：被動吸引半徑（px／級；Lv.5 = 180px）
  greedPull: 520, // 聚寶磁場：每秒把金幣拉近的距離（px/s）
  wealthPerLevel: 2, // 點石成金：每枚金幣額外分數（分／級；Lv.5 = 每枚 20 分）
  comboPerLevel: 0.25, // 連擊大師：連擊維持時間（秒／級；Lv.5 = 4.25 秒）
  feverPerLevel: 0.5, // 狂熱續航：金幣狂熱持續時間（秒／級；Lv.5 = +2.5 秒）
  luckPerLevel: 0.06, // 幸運星：道具生成間隔縮短比例（／級；Lv.5 = −30%）
  hagglePerLevel: 0.08, // 復活談判：復活費用折扣（／級；Lv.5 = −40%）
};

// 天賦清單（順序即商店顯示順序）；value(level) 回傳「目前等級的效果文字」
export const TALENTS = [
  { id: 'greed', name: '聚寶磁場', glyph: '磁', color: '#5cf6ff', desc: '被動吸引附近金幣（不必碰到也能吸過來）', per: '吸引半徑 +36px／級', value: (lv) => `${TALENT.greedRadiusPerLevel * lv}px` },
  { id: 'wealth', name: '點石成金', glyph: '金', color: '#ffe66d', desc: '每枚金幣額外分數，撿金幣更划算', per: '每枚金幣 +2 分／級', value: (lv) => `+${TALENT.wealthPerLevel * lv} 分` },
  { id: 'combo', name: '連擊大師', glyph: '連', color: '#7dffb0', desc: '連擊維持時間更長，更不容易中斷', per: '連擊維持 +0.25 秒／級', value: (lv) => `+${TALENT.comboPerLevel * lv} 秒` },
  { id: 'fever', name: '狂熱續航', glyph: '狂', color: '#ff7ac8', desc: '金幣狂熱持續更久（可與「狂熱延長」疊加）', per: '狂熱持續 +0.5 秒／級', value: (lv) => `+${TALENT.feverPerLevel * lv} 秒` },
  { id: 'luck', name: '幸運星', glyph: '運', color: '#b7a6ff', desc: '稀有道具更快再次出現', per: '道具間隔 −6%／級', value: (lv) => `−${Math.round(TALENT.luckPerLevel * lv * 100)}% 間隔` },
  { id: 'haggle', name: '復活談判', glyph: '活', color: '#ffb46b', desc: 'GAME OVER 用金幣復活更便宜', per: '復活費用 −8%／級', value: (lv) => `−${Math.round(TALENT.hagglePerLevel * lv * 100)}% 費用` },
];

// 第十二版：復活費用（套用「復活談判」天賦折扣，四捨五入到 10 金幣；used 為本局第幾次復活，0 起算）
export function reviveCostFor(used, haggleLevel = 0) {
  const base = REVIVE.costs[used];
  if (base === undefined) return undefined;
  const lv = Math.max(0, Math.min(TALENT.maxLevel, Math.floor(Number(haggleLevel) || 0)));
  const factor = 1 - TALENT.hagglePerLevel * lv;
  return Math.max(10, Math.round((base * factor) / 10) * 10);
}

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
