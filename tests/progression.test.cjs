const assert = require('node:assert/strict');
const test = require('node:test');
const { Flight, HEIGHT, PLAYER_X, RADIUS, PREPARATION_COUNTDOWN_SECONDS, formatPreparationCountdown } = require('../assets/scripts/Flight.ts');
const { LEVEL_CATALOG, getLevel, isChapterUnlocked } = require('../assets/scripts/LevelCatalog.ts');
const { ProgressStore, emptyProgress } = require('../assets/scripts/ProgressStore.ts');
const { RewardedAdService } = require('../assets/scripts/RewardedAdService.ts');
const { createDeviceStorage } = require('../assets/scripts/DeviceStorage.ts');
const { fixturePath } = require('../tools/record_chapter_one.cjs');

function memoryStorage(initial) {
  const values = new Map(Object.entries(initial || {}));
  return {
    getItem(key) { return values.has(key) ? values.get(key) : null; },
    setItem(key, value) { values.set(key, value); },
  };
}

test('all 48 chapter levels have distinct, reproducible courses and reachable collectible lanes', () => {
  assert.equal(LEVEL_CATALOG.length, 6);
  assert.ok(LEVEL_CATALOG.every((chapter) => chapter.levels.length === 8));
  assert.equal(new Set(LEVEL_CATALOG.flatMap((chapter) => chapter.levels.map((level) => level.id))).size, 48);
  assert.equal(new Set(LEVEL_CATALOG.flatMap((chapter) => chapter.levels.map((level) => level.title))).size, 48);
  assert.equal(getLevel('chapter-1-level-1').finishDistance, 3240);
  assert.equal(getLevel('chapter-4-level-4').mechanic, 'star-bridge');
  assert.equal(getLevel('chapter-1-level-2').course[1].behavior, 'cloud-current');
  assert.equal(getLevel('chapter-1-level-8').course.at(-1).behavior, 'moon-gate');
  for (const chapter of LEVEL_CATALOG) {
    const patterns = chapter.levels.map((level) => level.course.map((beat) => [beat.center, beat.sky, beat.ground, beat.behavior].join('/')).join('|'));
    assert.equal(new Set(patterns).size, 8, 'chapter ' + chapter.id + ' should not repeat one course');
    for (const level of chapter.levels) {
      assert.ok(level.course.length >= (chapter.id === 1 ? 8 : chapter.id === 2 ? 11 : 15), level.id);
      assert.ok(level.course.every((beat, index, beats) =>
        beat.gap >= 140 && beat.center - beat.gap / 2 > 150 && beat.center + beat.gap / 2 < HEIGHT - 140 &&
        beat.atDistance < level.finishDistance - 300 &&
        (index === 0 || (beat.atDistance - beats[index - 1].atDistance) / level.speed >= 1.35)), level.id);
      assert.equal(level.targetCollectibles, level.pickups.length);
      assert.equal(level.targetCollectibles, level.course.filter(beat => beat.pickup).length + 2);
      assert.ok(level.course.filter((beat) => beat.pickup).every((beat) =>
        Math.abs(beat.pickupOffset ?? 42) <= beat.gap / 2 - 24));
    }
  }
});

test('chapters open when their first level is available, regardless of accumulated stars', () => {
  for (const chapter of LEVEL_CATALOG) {
    const first = (chapter.id - 1) * 8 + 1;
    assert.equal(isChapterUnlocked(chapter.id, first - 1), false);
    assert.equal(isChapterUnlocked(chapter.id, first), true);
    assert.equal(isChapterUnlocked(chapter.id, 49), true);
  }
  assert.equal(isChapterUnlocked(0, 49), false);
  assert.equal(isChapterUnlocked(7, 49), false);
  const store = new ProgressStore(memoryStorage());
  for (const level of LEVEL_CATALOG[0].levels) {
    const saved = store.recordLevel(level, 3, 0);
    assert.equal(isChapterUnlocked(2, saved.unlockedLevel), level.index === 8);
  }
  const storage = memoryStorage();
  const oneStar = new ProgressStore(storage);
  for (const level of LEVEL_CATALOG[0].levels) {
    assert.equal(oneStar.recordLevel(level, 0, 0).unlockedLevel, level.index);
    oneStar.recordLevel(level, 1, 0);
  }
  const restored = new ProgressStore(storage).load();
  assert.equal(restored.totalStars, 8);
  assert.equal(isChapterUnlocked(2, restored.unlockedLevel), true);
});

test('every designed course can finish naturally and collect all targets', () => {
  const replays = LEVEL_CATALOG.flatMap(chapter => require(fixturePath(chapter.id)).replays);
  for (const level of LEVEL_CATALOG.flatMap((chapter) => chapter.levels)) {
    const events = [];
    const flight = new Flight((event) => events.push(event));
    flight.setBounds(-65, HEIGHT + 65);
    flight.startLevel(level);
    const replay = replays.find(item => item.levelId === level.id);
    assert.ok(replay, level.id);
    const taps = new Set(replay.taps);
    assert.equal(flight.mode, 'level');
    assert.equal(flight.levelId, level.id);
    assert.equal(flight.targetCollectibles, level.targetCollectibles);
    for (let tick = 0; tick < 20000 && flight.state === 'playing'; tick += 1) {
      if (taps.has(tick)) flight.flap();
      flight.tick();
    }
    assert.equal(flight.state, 'result', level.id);
    assert.equal(flight.completed, true, level.id);
    assert.ok(events.includes('complete'), level.id);
    assert.ok(flight.distance >= level.finishDistance, level.id);
    assert.ok(flight.portalX <= PLAYER_X + 2, level.id);
    assert.equal(flight.collected, level.targetCollectibles, level.id + ' collect targets');
    assert.equal(events.filter(e => e === 'collect').length, level.targetCollectibles);
    assert.equal(flight.lastPickup.kind, 'reward');
    flight.reset();
    assert.equal(flight.lastPickup, undefined);
  }
});

test('a rewarded revive restores the last safe checkpoint and grants one protected countdown', () => {
  const level = getLevel('chapter-1-level-4');
  assert.ok(level);
  const events = [];
  const flight = new Flight((event) => events.push(event));
  flight.setBounds(-65, HEIGHT + 65);
  flight.startLevel(level);
  flight.score = 2;
  const passed = flight.pairs[0];
  passed.x = PLAYER_X - 120;
  flight.y = flight.center;
  flight.pendingFlap = false;
  flight.tick();
  assert.equal(flight.score, 3);
  const checkpoint = flight.checkpoint;
  assert.ok(checkpoint);
  assert.ok(checkpoint.distance > 0);
  flight.y = HEIGHT + 65 - RADIUS;
  flight.velocity = 480;
  flight.tick();
  for (let tick = 0; tick < 60 && flight.state !== 'reviveOffer'; tick += 1) flight.tick();
  assert.equal(flight.state, 'reviveOffer');
  assert.equal(flight.revive(), true);
  assert.equal(flight.state, 'countdown');
  assert.equal(flight.distance, checkpoint.distance);
  assert.equal(flight.score, checkpoint.score);
  assert.deepEqual(flight.pairs.map((pair) => [pair.x, pair.center]), checkpoint.pairs.map((pair) => [pair.x, pair.center]));
  for (let tick = 0; tick < 240; tick += 1) flight.tick();
  assert.equal(flight.state, 'playing');
  assert.equal(flight.invincibleTime, 2);
  assert.equal(flight.revive(), false);
  flight.y = HEIGHT + 65;
  flight.tick();
  assert.equal(flight.state, 'playing', 'revive protection also covers visible boundaries');
  flight.invincibleTime = 0;
  flight.pendingFlap = false;
  flight.y = HEIGHT + 65 - RADIUS;
  flight.velocity = 480;
  flight.tick();
  for (let tick = 0; tick < 60 && flight.state !== 'result'; tick += 1) flight.tick();
  assert.equal(flight.state, 'result');
  assert.ok(events.includes('reviveOffer'));
  assert.ok(events.includes('revive'));
  assert.ok(events.includes('result'));
});

test('endless ad revive keeps all earned points, restores the course and is limited to once per run', () => {
  const events = [];
  const flight = new Flight((event) => events.push(event));
  flight.setBounds(-65, HEIGHT + 65);
  flight.start(91265);
  for (let tick = 0; tick < 30000 && flight.state === 'playing' && flight.score < 14; tick++) {
    const next = flight.pairs.find((pair) => !pair.scored);
    if (flight.y > next.center + 25 && flight.velocity > 0) flight.flap();
    flight.tick();
  }
  assert.equal(flight.score, 14);
  const checkpoint = flight.checkpoint;
  const bag = flight.bag.map((pair) => ({ ...pair }));
  const pairs = flight.pairs.map((pair) => ({ ...pair }));
  flight.y = flight.floor;
  for (let i = 0; i < 60; i++) flight.tick();
  assert.equal(flight.state, 'reviveOffer');
  assert.equal(flight.score, 14);
  assert.equal(flight.revive(), true);
  assert.equal(flight.score, 14);
  assert.equal(flight.distance, checkpoint.distance);
  assert.deepEqual(flight.bag, bag);
  assert.deepEqual(flight.pairs, pairs);
  assert.equal(flight.state, 'countdown');
  for (let i = 0; i < 240; i++) flight.tick();
  assert.equal(flight.state, 'playing');
  assert.equal(flight.invincibleTime, 2);
  for (let tick = 0; tick < 10000 && flight.state === 'playing' && flight.score < 16; tick++) {
    const next = flight.pairs.find((pair) => !pair.scored);
    if (flight.y > next.center + 25 && flight.velocity > 0) flight.flap();
    flight.tick();
  }
  assert.equal(flight.score, 16, 'after a revive, normal scoring and obstacle spawning continue');
  flight.invincibleTime = 0;
  flight.y = flight.floor;
  for (let i = 0; i < 60; i++) flight.tick();
  assert.equal(flight.state, 'result');
  assert.equal(flight.revive(), false);
  assert.equal(events.filter((event) => event === 'reviveOffer').length, 1);
  assert.equal(events.filter((event) => event === 'revive').length, 1);
  flight.start(7);
  assert.equal(flight.revived, false);
  flight.y = flight.floor;
  for (let i = 0; i < 60; i++) flight.tick();
  assert.equal(flight.state, 'reviveOffer');
  assert.equal(flight.revive(), true, 'death before earning a point also has a safe initial checkpoint');
  assert.equal(flight.score, 0);
});

test('progress keeps the highest star result and migrates malformed storage', () => {
  const storage = memoryStorage({ 'change-wont-fly-progress-v2': '{bad json' });
  const store = new ProgressStore(storage);
  assert.deepEqual(store.load(), emptyProgress());
  const level = getLevel('chapter-1-level-1');
  assert.ok(level);
  const first = store.recordLevel(level, 2, 3);
  assert.equal(first.totalStars, 2);
  assert.equal(first.unlockedLevel, 2);
  const second = store.recordLevel(level, 1, 5);
  assert.equal(second.totalStars, 2);
  assert.equal(second.levelStars[level.id], 2);
  assert.equal(second.moonlight, 8);
});

test('rewarded ads fail closed when no ad unit is configured', async () => {
  const service = new RewardedAdService('');
  assert.deepEqual(await service.preload(), false);
  assert.deepEqual(await service.show(), { granted: false, reason: 'unavailable' });
});

test('level preparation shows each number for 0.5 seconds and takeoff for 0.3 seconds, ignores taps and lifts at takeoff', () => {
  const f = new Flight();
  f.startLevel(getLevel('chapter-1-level-1'), PREPARATION_COUNTDOWN_SECONDS);
  assert.equal(f.countdown, PREPARATION_COUNTDOWN_SECONDS);
  assert.equal(formatPreparationCountdown(f.countdown), '3');
  const snapshot = () => JSON.stringify([f.y, f.distance, f.elapsed, f.score, f.pairs, f.collectibles]);
  const before = snapshot();
  f.pendingFlap = false;
  for (const [number, next] of [['3', '2'], ['2', '1'], ['1', '起飞']]) {
    for (let i = 0; i < 59; i++) { f.flap(); f.tick(); }
    assert.equal(formatPreparationCountdown(f.countdown), number);
    f.flap(); f.tick();
    assert.equal(formatPreparationCountdown(f.countdown), next);
  }
  for (let i = 0; i < 35; i++) { f.flap(); f.tick(); }
  assert.equal(f.state, 'countdown');
  assert.equal(formatPreparationCountdown(f.countdown), '起飞');
  assert.equal(f.pendingFlap, false);
  assert.equal(snapshot(), before);
  f.tick();
  assert.equal(f.state, 'playing');
  assert.equal(f.preparing, false);
  assert.equal(f.pendingFlap, true);
  assert.equal(snapshot(), before);
  f.tick();
  assert.ok(f.y < HEIGHT / 2);
  assert.ok(f.distance > 0);
  f.startLevel(getLevel('chapter-1-level-2'), PREPARATION_COUNTDOWN_SECONDS);
  f.pause(); f.resume();
  assert.equal(f.countdown, PREPARATION_COUNTDOWN_SECONDS);
  for (let i = 0; i < PREPARATION_COUNTDOWN_SECONDS * 120; i++) f.tick();
  f.tick();
  assert.ok(f.velocity < 0, 'backgrounding during preparation keeps the takeoff impulse');
});

test('device storage uses browser persistence and native WeChat storage including object saves', () => {
  const browser = memoryStorage();
  const first = getLevel('chapter-1-level-1');
  new ProgressStore(createDeviceStorage(browser)).recordLevel(first, 3, 4);
  assert.equal(new ProgressStore(createDeviceStorage(browser)).load().unlockedLevel, 2);
  const native = new Map();
  global.wx = { getStorageSync: key => native.get(key), setStorageSync: (key, value) => native.set(key, value), removeStorageSync: key => native.delete(key) };
  try {
    const storage = createDeviceStorage({ getItem() { throw Error('wrong storage'); }, setItem() { throw Error('wrong storage'); } });
    assert.equal(storage.getItem('absent'), null);
    new ProgressStore(storage).recordLevel(first, 3, 4);
    native.set('change-wont-fly-progress-v2', JSON.parse(native.get('change-wont-fly-progress-v2')));
    const loaded = new ProgressStore(createDeviceStorage(browser)).load();
    assert.equal(loaded.totalStars, 3);
    assert.equal(loaded.unlockedLevel, 2);
    assert.equal(loaded.levelStars[first.id], 3);
    storage.removeItem('change-wont-fly-progress-v2');
    assert.equal(native.has('change-wont-fly-progress-v2'), false);
  } finally { delete global.wx; }
});

test('failed and stale storage reads retain cleared levels for this session and report write failures', () => {
  let raw = JSON.stringify(emptyProgress()), fail = true;
  const store = new ProgressStore({ getItem() { return raw; }, setItem(_, value) { if (fail) throw Error('quota'); raw = value; } });
  store.recordLevel(getLevel('chapter-1-level-1'), 3, 4);
  assert.equal(store.lastSaveSucceeded, false);
  const p = store.recordLevel(getLevel('chapter-1-level-2'), 2, 1);
  assert.equal(p.totalStars, 5);
  assert.equal(p.unlockedLevel, 3);
  assert.equal(p.moonlight, 5);
  p.levelStars['chapter-1-level-1'] = 0;
  assert.equal(store.load().levelStars['chapter-1-level-1'], 3, 'callers cannot mutate the session backup');
  fail = false;
  store.recordLevel(getLevel('chapter-1-level-2'), 1, 0);
  assert.equal(store.lastSaveSucceeded, true);
  const reloaded = new ProgressStore({ getItem() { return raw; }, setItem() {} }).load();
  assert.equal(reloaded.totalStars, 5);
  assert.equal(reloaded.unlockedLevel, 3);
});

test('rewarded ads grant only a completed video and remove per-show listeners after cancellation', async () => {
  let closeHandlers = [];
  let errorHandlers = [];
  const ad = {
    load: async () => {},
    show: async () => {},
    onClose(callback) { closeHandlers.push(callback); },
    offClose(callback) { closeHandlers = closeHandlers.filter((entry) => entry !== callback); },
    onError(callback) { errorHandlers.push(callback); },
    offError(callback) { errorHandlers = errorHandlers.filter((entry) => entry !== callback); },
  };
  global.wx = { createRewardedVideoAd: () => ad };
  try {
    const service = new RewardedAdService('test-unit');
    await service.preload();
    const cancelled = service.show();
    closeHandlers[closeHandlers.length - 1]({ isEnded: false });
    assert.deepEqual(await cancelled, { granted: false, reason: 'cancelled' });
    assert.equal(closeHandlers.length, 0);

    await service.preload();
    const completed = service.show();
    closeHandlers[closeHandlers.length - 1]({ isEnded: true });
    assert.deepEqual(await completed, { granted: true, reason: 'completed' });
    assert.equal(closeHandlers.length, 0);
  } finally {
    delete global.wx;
  }
});
