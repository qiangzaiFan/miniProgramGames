const assert = require('node:assert/strict');
const test = require('node:test');
const { Flight, HEIGHT, PLAYER_X, RADIUS } = require('../assets/scripts/Flight.ts');
const { LEVEL_CATALOG, getLevel, isChapterUnlocked } = require('../assets/scripts/LevelCatalog.ts');
const { ProgressStore, emptyProgress } = require('../assets/scripts/ProgressStore.ts');
const { RewardedAdService } = require('../assets/scripts/RewardedAdService.ts');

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
  assert.equal(getLevel('chapter-1-level-1').finishDistance, 2520);
  assert.equal(getLevel('chapter-4-level-4').mechanic, 'star-bridge');
  assert.equal(getLevel('chapter-1-level-2').course[1].behavior, 'cloud-current');
  assert.equal(getLevel('chapter-1-level-8').course[6].behavior, 'moon-gate');
  for (const chapter of LEVEL_CATALOG) {
    const patterns = chapter.levels.map((level) => level.course.map((beat) => [beat.center, beat.sky, beat.ground, beat.behavior].join('/')).join('|'));
    assert.equal(new Set(patterns).size, 8, 'chapter ' + chapter.id + ' should not repeat one course');
    for (const level of chapter.levels) {
      assert.equal(level.course.length, 8);
      assert.ok(level.course.every((beat, index, beats) =>
        beat.gap >= 206 && beat.center - beat.gap / 2 > 150 && beat.center + beat.gap / 2 < HEIGHT - 140 &&
        beat.atDistance < level.finishDistance - 300 &&
        (index === 0 || beat.atDistance > beats[index - 1].atDistance)));
      assert.equal(level.targetCollectibles, level.course.filter((beat) => beat.pickup).length);
      assert.ok(level.course.filter((beat) => beat.pickup).every((beat) =>
        beat.center - beat.gap / 2 + 30 < beat.center + 42 && beat.center + 42 < beat.center + beat.gap / 2 - 30 ||
        beat.center - beat.gap / 2 + 30 < beat.center - 42 && beat.center - 42 < beat.center + beat.gap / 2 - 30));
    }
  }
  assert.equal(isChapterUnlocked(1, 0), true);
  assert.equal(isChapterUnlocked(2, 7), false);
  assert.equal(isChapterUnlocked(2, 8), true);
});

test('every designed course can finish naturally and collect all targets', () => {
  for (const level of LEVEL_CATALOG.flatMap((chapter) => chapter.levels)) {
    const events = [];
    const flight = new Flight((event) => events.push(event));
    flight.setBounds(-65, HEIGHT + 65);
    flight.startLevel(level);
    assert.equal(flight.mode, 'level');
    assert.equal(flight.levelId, level.id);
    assert.equal(flight.targetCollectibles, level.targetCollectibles);
    for (let tick = 0; tick < 20000 && flight.state === 'playing'; tick += 1) {
      const next = flight.pairs.find((pair) => pair.x + Math.max(pair.skyWidth, pair.groundWidth) / 2 > PLAYER_X);
      const item = flight.collectibles.find((item) => !item.collected && item.x > PLAYER_X - 20 && item.x < PLAYER_X + 190);
      const targetY = item ? item.y : next?.center ?? HEIGHT / 2;
      if (flight.y > targetY + 14 && flight.velocity > 0) flight.flap();
      flight.tick();
    }
    assert.equal(flight.state, 'result', level.id);
    assert.equal(flight.completed, true, level.id);
    assert.ok(events.includes('complete'), level.id);
    assert.ok(flight.distance >= level.finishDistance, level.id);
    assert.ok(flight.portalX <= PLAYER_X + 2, level.id);
    assert.equal(flight.collected, level.targetCollectibles, level.id + ' collect targets');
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
