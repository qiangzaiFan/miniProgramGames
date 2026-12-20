const assert = require('node:assert/strict');
const fs = require('node:fs');
const { ProgressStore, PROGRESS_KEY } = require('../assets/scripts/ProgressStore.ts');
const { RewardedAdService } = require('../assets/scripts/RewardedAdService.ts');
const { getFirstLevel } = require('../assets/scripts/LevelCatalog.ts');
const results = [];
const checks = [];
const check = (id, title, fn) => checks.push({ id, title, fn });
const storeFor = raw => new ProgressStore({ getItem: () => raw, setItem() {} });
const deferred = () => { let resolve; const promise = new Promise(r => { resolve = r; }); return { promise, resolve }; };
const flush = async () => { for (let i = 0; i < 12; i++) await Promise.resolve(); };
function mockAd(overrides = {}) {
  const close = new Set(), errors = new Set();
  let shows = 0, loads = 0;
  const ad = {
    load() { loads++; return Promise.resolve(); }, show() { shows++; return Promise.resolve(); },
    onClose(fn) { close.add(fn); }, offClose(fn) { close.delete(fn); },
    onError(fn) { errors.add(fn); }, offError(fn) { errors.delete(fn); },
    ...overrides,
  };
  return { ad, close, errors, get shows() { return shows; }, get loads() { return loads; },
    emit(value) { for (const fn of [...close]) fn(value); } };
}
async function withAd(fn, overrides) {
  const mock = mockAd(overrides);
  global.wx = { createRewardedVideoAd: () => mock.ad };
  let service;
  try { service = new RewardedAdService('test-unit'); await fn(service, mock); }
  finally { service?.dispose?.(); delete global.wx; }
}
check('SEC-01', 'malformed JSON falls back without crashing', () => {
  for (const raw of ['', '{broken', 'null', '[]', '"text"']) {
    const result = storeFor(raw).load(); assert.equal(result.version, 2); assert.ok(Number.isFinite(result.totalStars));
  }
});
check('SEC-02', 'infinite values and out-of-range progress are bounded integers', () => {
  const p = storeFor('{"moonlight":1e309,"unlockedLevel":1e309,"levelStars":{"chapter-1-level-1":2.9}}').load();
  assert.ok(Number.isSafeInteger(p.moonlight)); assert.ok(Number.isSafeInteger(p.unlockedLevel));
  assert.ok(p.unlockedLevel >= 1 && p.unlockedLevel <= 49); assert.equal(p.levelStars['chapter-1-level-1'], 2);
});
check('SEC-03', 'unknown level IDs cannot increase total stars', () => {
  const p = storeFor(JSON.stringify({ levelStars: { fake: 3, 'chapter-7-level-1': 3, 'chapter-1-level-1': 2 } })).load();
  assert.equal(p.totalStars, 2); assert.deepEqual(Object.keys(p.levelStars), ['chapter-1-level-1']);
});
check('SEC-04', 'prototype keys cannot pollute application objects', () => {
  const p = storeFor('{"levelStars":{"__proto__":{"polluted":true},"constructor":3}}').load();
  assert.equal({}.polluted, undefined); assert.equal(Object.hasOwn(p.levelStars, 'constructor'), false);
});
check('SEC-05', 'invalid skins always retain the default skin', () => {
  const p = storeFor('{"unlockedSkins":[1,null,"<img src=x onerror=alert(1)>"]}').load();
  assert.deepEqual(p.unlockedSkins, ['default']);
});
check('SEC-06', '500 malformed save payloads preserve finite bounded values', () => {
  let state = 91;
  const random = () => (state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 4294967296;
  const values = [null, false, -100, 1e30, 2.99, '1e309', 'bad', {}, [], ['default']];
  for (let i = 0; i < 500; i++) {
    const value = () => values[Math.floor(random() * values.length)];
    const p = storeFor(JSON.stringify({ unlockedLevel: value(), moonlight: value(), levelStars: { fake: value(), 'chapter-1-level-1': value() }, unlockedSkins: value() })).load();
    assert.ok(Number.isSafeInteger(p.totalStars) && p.totalStars >= 0 && p.totalStars <= 144);
    assert.ok(Number.isSafeInteger(p.moonlight) && p.moonlight >= 0);
    assert.ok(Number.isSafeInteger(p.unlockedLevel) && p.unlockedLevel >= 1 && p.unlockedLevel <= 49);
    assert.ok(p.unlockedSkins.includes('default'));
  }
});
check('SEC-07', 'invalid result numbers do not poison a recorded save', () => {
  const p = storeFor(null).recordLevel(getFirstLevel(), NaN, Infinity);
  assert.ok(Number.isSafeInteger(p.totalStars)); assert.ok(Number.isSafeInteger(p.moonlight));
});
check('SEC-08', 'storage access and write failures do not crash completion', () => {
  const store = new ProgressStore({ getItem() { throw Error('denied'); }, setItem() { throw Error('quota'); } });
  assert.equal(store.load().totalStars, 0); assert.equal(store.recordLevel(getFirstLevel(), 3, 2).totalStars, 3);
});
check('SEC-09', 'missing ad unit never grants a reward', async () => {
  assert.deepEqual(await new RewardedAdService('').show(), { granted: false, reason: 'unavailable' });
});
check('SEC-10', 'cancelled, missing and incorrectly typed close results never grant rewards', async () => {
  await withAd(async (s, m) => {
    for (const value of [{ isEnded: false }, undefined, {}, { isEnded: 'true' }]) {
      await s.preload(); const pending = s.show(); await flush(); m.emit(value);
      assert.equal((await pending).granted, false); assert.equal(m.close.size, 0);
    }
  });
});
check('SEC-11', 'only a completed video grants one reward and cleans up handlers', async () => {
  await withAd(async (s, m) => {
    await s.preload(); const pending = s.show(); await flush(); const close = [...m.close][0];
    m.emit({ isEnded: true }); close({ isEnded: true });
    assert.deepEqual(await pending, { granted: true, reason: 'completed' }); assert.equal(m.close.size, 0);
  });
});
check('SEC-12', 'ad construction failure degrades safely', async () => {
  global.wx = { createRewardedVideoAd() { throw Error('invalid unit'); } };
  try { const s = new RewardedAdService('invalid'); assert.equal((await s.show()).granted, false); }
  finally { delete global.wx; }
});
check('SEC-13', 'ad load rejection degrades safely', async () => {
  await withAd(async s => assert.deepEqual(await s.show(), { granted: false, reason: 'unavailable' }), { load: () => Promise.reject(Error('network')) });
});
check('SEC-14', 'concurrent show calls during loading cannot open multiple videos', async () => {
  const load = deferred();
  await withAd(async (s, m) => {
    const first = s.show(), second = s.show(); load.resolve(); await flush(); m.emit({ isEnded: true });
    const outcomes = await Promise.all([first, second]);
    assert.equal(m.shows, 1); assert.equal(outcomes.filter(r => r.granted).length, 1);
  }, { load: () => load.promise });
});
check('SEC-15', 'synchronous show exceptions release the lock and listeners', async () => {
  await withAd(async (s, m) => {
    await s.preload(); const result = await s.show();
    assert.equal(result.reason, 'error'); assert.equal(m.close.size, 0); assert.equal(s.showing, false);
  }, { show() { throw Error('sync SDK failure'); } });
});
check('SEC-16', 'asynchronous show failures release the lock and listeners', async () => {
  await withAd(async (s, m) => {
    await s.preload(); assert.equal((await s.show()).reason, 'error'); assert.equal(m.close.size, 0);
  }, { show: () => Promise.reject(Error('network')) });
});
check('SEC-17', 'disposing the service resolves a pending request and unregisters handlers', async () => {
  await withAd(async (s, m) => {
    await s.preload(); const pending = s.show(); await flush(); s.dispose();
    assert.equal((await pending).granted, false); assert.equal(m.close.size, 0); assert.equal(m.errors.size, 0);
  });
});
check('SEC-18', 'oversized storage is rejected before parsing', () => {
  assert.equal(storeFor(JSON.stringify({ moonlight: 9, padding: 'x'.repeat(65536) })).load().moonlight, 0);
});
check('SEC-19', 'unknown or mismatched level results cannot unlock progress', () => {
  assert.equal(storeFor(null).recordLevel({ ...getFirstLevel(), id: 'constructor' }, 3, 9).totalStars, 0);
  assert.equal(storeFor(null).recordLevel({ ...getFirstLevel(), index: 99 }, 3, 9).unlockedLevel, 1);
});
check('SEC-20', 'disposing during a hung preload resolves show without granting', async () => {
  await withAd(async (s, m) => {
    const pending = s.show(); s.dispose();
    assert.equal((await pending).granted, false); assert.equal(m.errors.size, 0);
    assert.equal((await s.show()).granted, false);
  }, { load: () => new Promise(() => {}) });
});
check('SEC-21', 'synchronous preload failure degrades safely', async () => {
  await withAd(async s => assert.equal((await s.show()).reason, 'unavailable'), { load() { throw Error('sync load'); } });
});
check('SEC-22', 'a stalled ad preload times out without granting a reward', async () => {
  const nativeTimeout = global.setTimeout;
  let timeout;
  global.setTimeout = callback => { timeout = callback; return undefined; };
  try {
    await withAd(async s => {
      const pending = s.show(); timeout();
      assert.equal((await pending).reason, 'unavailable'); assert.equal(s.showing, false);
    }, { load: () => new Promise(() => {}) });
  } finally { global.setTimeout = nativeTimeout; }
});
(async () => {
  for (const { id, title, fn } of checks) {
    try { await fn(); results.push({ id, title, status: 'PASS' }); }
    catch (error) { results.push({ id, title, status: 'FAIL', error: error.message }); }
  }
  const report = { total: results.length, passed: results.filter(r => r.status === 'PASS').length, results };
  const target = process.argv[2] || 'output/acceptance/security-cases.json';
  fs.mkdirSync(require('node:path').dirname(target), { recursive: true }); fs.writeFileSync(target, JSON.stringify(report, null, 2));
  console.log(JSON.stringify({ total: report.total, passed: report.passed, failed: results.filter(r => r.status === 'FAIL') }, null, 2));
  if (report.passed !== report.total) process.exitCode = 1;
})();
