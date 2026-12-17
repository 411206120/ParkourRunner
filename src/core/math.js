// 純數學工具：不依賴瀏覽器，可直接在 Node 測試。
export function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

export function lerp(a, b, t) {
  return a + (b - a) * t;
}

// 軸對齊矩形碰撞（AABB）。矩形格式：{ x, y, w, h }
export function aabbOverlap(a, b) {
  return (
    a.x < b.x + b.w &&
    a.x + a.w > b.x &&
    a.y < b.y + b.h &&
    a.y + a.h > b.y
  );
}

// 讓可重複的偽隨機數產生器，回傳 [0, 1) 的函式。
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function randRange(rng, min, max) {
  return min + (max - min) * rng();
}

export function pickFrom(rng, list) {
  return list[Math.floor(rng() * list.length)];
}

export function formatScore(score) {
  return String(Math.max(0, Math.floor(score))).padStart(6, '0');
}
