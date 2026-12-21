import { ZONE } from '../config.js';

// 背景區域的純邏輯（不碰 canvas，可在 Node 測試）。
export const ZONE_NAMES = ZONE.names;
export const ZONE_HINTS = ZONE.hints;

// 已跑了幾個「區域長度」：0 = 第一個區域、1 = 已解鎖第二個區域……（無限成長）
export function zoneLevelAt(distance) {
  const d = Number.isFinite(distance) ? Math.max(0, distance) : 0;
  return Math.floor(d / ZONE.length);
}

// 目前要顯示的區域索引（0..count-1，循環）
export function zoneIndexAt(distance, level = null) {
  const lv = level === null ? zoneLevelAt(distance) : level;
  const count = ZONE.count;
  return ((lv % count) + count) % count;
}

// 進入新區域後的淡入進度：1 = 剛進入（舊背景仍完全顯示）、0 = 已完成轉換
export function zoneTransitionAt(distance) {
  const d = Number.isFinite(distance) ? Math.max(0, distance) : 0;
  const level = zoneLevelAt(d);
  if (level === 0) return 0;
  const within = d - level * ZONE.length;
  return Math.max(0, Math.min(1, 1 - within / ZONE.transition));
}
