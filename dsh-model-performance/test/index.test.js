import test from 'node:test';
import assert from 'node:assert/strict';
import { sessionMayOverlapWindow } from '../index.js';

const HOUR = 60 * 60 * 1000;
const FROM = 1_000_000_000_000;

test('window prefilter skips sessions whose last prompt is safely before the window', () => {
  assert.equal(sessionMayOverlapWindow({ updatedAt: FROM - 24 * HOUR - 1 }, { from: FROM }), false);
  assert.equal(sessionMayOverlapWindow({ updatedAt: FROM - 24 * HOUR }, { from: FROM }), true);
  assert.equal(sessionMayOverlapWindow({ updatedAt: FROM - HOUR }, { from: FROM }), true);
  assert.equal(sessionMayOverlapWindow({ updatedAt: FROM + HOUR }, { from: FROM }), true);
});

test('window prefilter keeps running and unknown-timestamp sessions', () => {
  assert.equal(sessionMayOverlapWindow({ updatedAt: FROM - 100 * HOUR, running: true }, { from: FROM }), true);
  assert.equal(sessionMayOverlapWindow({ updatedAt: undefined }, { from: FROM }), true);
  assert.equal(sessionMayOverlapWindow({ updatedAt: NaN }, { from: FROM }), true);
  assert.equal(sessionMayOverlapWindow({}, { from: FROM }), true);
});

test('window prefilter includes every session when the window has no lower bound', () => {
  assert.equal(sessionMayOverlapWindow({ updatedAt: 0 }, { from: null }), true);
  assert.equal(sessionMayOverlapWindow({ updatedAt: 0 }, {}), true);
  assert.equal(sessionMayOverlapWindow({ updatedAt: 0 }, undefined), true);
});

test('window prefilter accepts a caller-supplied lookback', () => {
  assert.equal(sessionMayOverlapWindow({ updatedAt: FROM - 2 * HOUR }, { from: FROM }, HOUR), false);
  assert.equal(sessionMayOverlapWindow({ updatedAt: FROM - 30 * 60 * 1000 }, { from: FROM }, HOUR), true);
});
