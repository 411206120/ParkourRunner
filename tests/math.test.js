import test from 'node:test';
import assert from 'node:assert/strict';
import { aabbOverlap, clamp, formatScore, lerp, mulberry32, randRange } from '../src/core/math.js';

test('clamp 限制上下界', () => {
  assert.equal(clamp(5, 0, 10), 5);
  assert.equal(clamp(-3, 0, 10), 0);
  assert.equal(clamp(99, 0, 10), 10);
});

test('lerp 線性插值', () => {
  assert.equal(lerp(0, 10, 0), 0);
  assert.equal(lerp(0, 10, 0.5), 5);
  assert.equal(lerp(100, 200, 1), 200);
});

test('aabbOverlap 重疊與分離', () => {
  const a = { x: 0, y: 0, w: 10, h: 10 };
  assert.equal(aabbOverlap(a, { x: 9, y: 9, w: 10, h: 10 }), true);
  assert.equal(aabbOverlap(a, { x: 10, y: 0, w: 10, h: 10 }), false, '邊對邊不算重疊');
  assert.equal(aabbOverlap(a, { x: -10, y: 0, w: 10, h: 10 }), false);
  assert.equal(aabbOverlap(a, { x: 2, y: 2, w: 3, h: 3 }), true, '完全包住也算重疊');
});

test('mulberry32 可重現且落在 [0, 1)', () => {
  const a = mulberry32(42);
  const b = mulberry32(42);
  const seqA = Array.from({ length: 20 }, () => a());
  const seqB = Array.from({ length: 20 }, () => b());
  assert.deepEqual(seqA, seqB);
  for (const v of seqA) {
    assert.ok(v >= 0 && v < 1);
  }
  const c = mulberry32(43);
  assert.notEqual(c(), seqA[0], '不同種子應產生不同序列');
});

test('randRange 與 formatScore', () => {
  const rng = mulberry32(7);
  for (let i = 0; i < 50; i++) {
    const v = randRange(rng, 5, 8);
    assert.ok(v >= 5 && v <= 8);
  }
  assert.equal(formatScore(123), '000123');
  assert.equal(formatScore(-5), '000000');
  assert.equal(formatScore(1234567), '1234567');
});
