const assert = require('node:assert/strict');
const test = require('node:test');
const { Flight, PLAYER_X, WIDTH, STEP, SHOT_RADIUS, RADIUS, shotHits, sampleMechanic } = require('../assets/scripts/Flight.ts');
const { LEVEL_CATALOG, calculateLevelStars } = require('../assets/scripts/LevelCatalog.ts');
const { ProgressStore, emptyProgress } = require('../assets/scripts/ProgressStore.ts');
const { fixturePath } = require('../tools/record_chapter_one.cjs');
const windFixtures = require('./fixtures/chapter-two-replays.json');
const levels = LEVEL_CATALOG[0].levels;
const windLevels = LEVEL_CATALOG[1].levels.slice(0, 3);
const challenges = LEVEL_CATALOG.flatMap(c => c.levels);

function memory() {
  let raw = null;
  return { getItem: () => raw, setItem: (_, value) => { raw = value; } };
}

function playUntil(f, level, condition, omitShotTaps = false) {
  const replay = require(fixturePath(level.chapter)).replays[level.index - 1];
  const taps = new Set(replay.taps);
  for (let tick = Math.round(f.elapsed / STEP); tick < replay.ticks && f.state === 'playing'; tick++) {
    if (taps.has(tick) && !(omitShotTaps && f.projectiles.length)) f.flap();
    f.tick();
    if (condition()) return;
  }
  assert.fail('Missing event in ' + level.id + ' at ' + f.elapsed);
}

test('all attack gates give full warnings, fire once from the visible source and clear before the next wave', () => {
  assert.deepEqual(levels.map(l => l.attacks.length), [0,0,1,2,2,3,3,4]);
  const kinds = new Set();
  for (const level of challenges) {
    const gates = level.course.filter(b => b.attack);
    assert.deepEqual(gates, level.attacks);
    if (!gates.length) { assert.ok(challenges.indexOf(level) < 2); continue; }
    let warned, locked, fired = -10, count = 0, crossing = 0;
    const f = new Flight(event => {
      if (event === 'lock') {
        locked = f.elapsed;
        assert.ok(locked - warned >= .44);
      } else if (event === 'fire') {
        const gate = gates[count++];
        assert.ok(f.elapsed - locked >= .63 && f.elapsed - fired >= 5);
        fired = f.elapsed;
        assert.equal(f.wave.sourceDistance, gate.atDistance);
        assert.equal(f.projectiles.length, gate.attack === 'split' ? 2 : 1);
        assert.ok(gate.pickup && gate.behavior === 'static');
        const pair = f.pairs.find(p => p.sourceDistance === gate.atDistance);
        for (const p of f.projectiles) {
          assert.ok(p.x <= WIDTH && p.x - PLAYER_X >= 195 && Math.abs(p.x - pair.x) < 1e-5);
          assert.ok(p.y === pair.upper || p.y === pair.lower);
        }
        kinds.add(gate.attack);
      }
    });
    f.startLevel(level);
    playUntil(f, level, () => {
      if (f.wave?.phase === 'warning' && (warned === undefined || warned < fired)) {
        warned = f.elapsed;
        assert.ok(PLAYER_X + f.wave.sourceDistance - f.distance > WIDTH);
      }
      for (const p of f.projectiles) if (p.x <= PLAYER_X && p.x - p.vx * STEP > PLAYER_X) crossing++;
      return f.completed;
    });
    assert.equal(count, gates.length);
    assert.equal(crossing, gates.reduce((n,g) => n + (g.attack === 'split' ? 2 : 1), 0));
    assert.equal(f.wave, undefined);
    assert.equal(f.projectiles.length, 0);
  }
  assert.equal(kinds.size, 4);
});

test('aim locks before firing, never homes, and both warning and live shots survive pause and simulation copies', () => {
  const level = levels[5];
  const f = new Flight(); f.startLevel(level);
  playUntil(f, level, () => f.wave?.phase === 'locked');
  const y = f.y;
  assert.equal(f.wave.kind, 'aim');
  assert.equal(f.wave.shots[0].targetY, y);
  for (const phase of ['locked','fired']) {
    const before = f.captureCheckpoint();
    assert.equal(before.wave.phase, phase);
    f.pause(); for (let t = 0; t < 90; t++) f.tick();
    f.resume(); for (let t = 0; t < 360; t++) f.tick();
    assert.deepEqual(f.captureCheckpoint(), before);
    const copy = new Flight(); copy.startLevel(level); copy.restoreCheckpoint(before);
    assert.deepEqual(copy.captureCheckpoint(), before);
    copy.wave.shots[0].targetY += 10;
    assert.equal(f.wave.shots[0].targetY, y);
    if (phase === 'locked') {
      playUntil(f, level, () => f.wave?.phase === 'fired');
      const p = f.projectiles[0];
      assert.ok(Math.abs(p.y + p.vy * (PLAYER_X - p.x) / p.vx - y) < .001);
    } else {
      const vy = f.projectiles[0].vy;
      copy.projectiles[0].vy += 10;
      playUntil(f, level, () => f.projectiles[0].age > .3);
      assert.equal(f.projectiles[0].vy, vy);
      assert.notEqual(f.y, y);
    }
  }
});

test('only the solid projectile can kill, including when player and projectile cross between samples', () => {
  const reach = RADIUS + SHOT_RADIUS;
  assert.equal(shotHits(210,250,20,400,400,250), true);
  assert.equal(shotHits(210,300,20,300,300+reach,300+reach), true);
  assert.equal(shotHits(210,300,20,300,301+reach,301+reach), false);
  const hits = [];
  const f = new Flight(e => { if (e === 'hit') hits.push(f.lastHit); });
  f.startLevel(levels[2]);
  playUntil(f, levels[2], () => f.state === 'dying', true);
  for(let i=0; i<90; i++) f.tick();
  assert.equal(f.state,'reviveOffer');
  assert.deepEqual(hits.map(h => h.cause), ['projectile']);
  f.start(13);
  assert.equal(f.lastHit, undefined);
  assert.equal(f.wave, undefined);
  assert.equal(f.projectiles.length, 0);
});

test('reviving clears active attacks, skips protected slots and leaves the next warning intact', () => {
  const level = levels[6];
  for (const phase of ['warning','locked','fired']) {
    const f = new Flight(); f.startLevel(level);
    playUntil(f, level, () => f.wave?.phase === phase);
    f.checkpoint = f.captureCheckpoint();
    f.y = f.floor + 10;
    for (let t=0;t<60;t++) f.tick();
    assert.ok(f.revive());
    for (let t=0;t<240;t++) f.tick();
    assert.equal(f.invincibleTime, 2);
    assert.equal(f.wave, undefined);
    assert.equal(f.projectiles.length, 0);
    playUntil(f, level, () => f.wave !== undefined);
    assert.equal(f.wave.phase, 'warning');
    assert.equal(f.wave.sourceDistance, level.attacks[1].atDistance);
    assert.ok((f.wave.sourceDistance - f.distance) / level.speed > 2.24);
  }
  const f = new Flight(); f.startLevel(level);
  playUntil(f, level, () => (level.attacks[0].atDistance - f.distance) / level.speed < 2.6);
  f.invincibleTime = 1;
  playUntil(f, level, () => f.wave !== undefined);
  assert.equal(f.wave.sourceDistance, level.attacks[1].atDistance);
});

test('a late attack is skipped and shots disappear on solid scenery, expiry or leaving the screen', () => {
  const level = levels[6];
  const late = new Flight(); late.startLevel(level);
  late.distance = level.attacks[0].atDistance - 150;
  late.tick();
  assert.equal(late.nextAttack, 1);
  assert.equal(late.wave, undefined);
  const f = new Flight(); f.startLevel(level);
  playUntil(f, level, () => f.wave?.phase === 'fired');
  const state = f.captureCheckpoint();
  f.projectiles[0].age = 1.25;
  f.projectiles[1].y = -100;
  f.tick();
  assert.equal(f.projectiles.length, 0);
  f.restoreCheckpoint(state);
  const shot = f.projectiles[0];
  const gate = level.attacks[0];
  // Move the lower wall clear of the second shot, so only the upper shot is absorbed.
  f.spawn(shot.x, {...gate, atDistance: 1, center: gate.center + 30, gap: gate.gap + 60});
  shot.y = f.pairs.at(-1).skyY;
  f.tick();
  assert.equal(f.projectiles.length, 1);
  assert.ok(f.projectiles[0].vy < 0);
});

test('eight challenge routes have the agreed speeds, duration and increasing obstacle counts', () => {
  assert.deepEqual(levels.map(l => l.speed), [180,184,188,192,196,202,208,216]);
  assert.deepEqual(levels.map(l => l.finishDistance / l.speed), [18,22,28,34,34,39,41,50]);
  assert.deepEqual(levels.map(l => l.course.length), [8,10,13,16,16,19,21,24]);
  assert.deepEqual(levels.map(l => l.course.filter(b => !b.attack).length), [8,10,12,14,14,16,18,20]);
  assert.ok(levels.every(l => l.targetCollectibles > 0 && l.targets.map(t => t.kind).join() === 'finish,collect,perfect'));
  for (const l of levels) for (const beat of l.course) {
    assert.ok(beat.atDistance >= 300 && beat.atDistance < l.finishDistance - 400);
    assert.ok(beat.tuning.minGap >= 140);
  }
});

test('wind lessons teach assisted climbs, countercurrents, then an optional edge route', () => {
  assert.deepEqual(windLevels.map(l => [l.speed, l.finishDistance / l.speed, l.course.length, l.targetCollectibles]), [
    [196, 29, 13, 11], [204, 33, 16, 12], [212, 39, 19, 13],
  ]);
  for (const level of windLevels) {
    assert.ok(level.challengeHint);
    assert.deepEqual(level.targets.map(t => t.kind), ['finish', 'collect', 'perfect']);
    assert.equal(level.course[0].behavior, 'static');
    assert.equal(level.course.at(-1).behavior, 'static');
    assert.ok(level.course.every((b,i) => b.tuning && (!i || b.atDistance - level.course[i - 1].atDistance >= 300)));
    assert.ok(level.course.some(b => b.tuning.windAcceleration > 0));
    assert.ok(level.course.some(b => b.tuning.windAcceleration < 0));
    const f = new Flight(); f.startLevel(level);
    for (const beat of level.course) {
      f.spawn(300, beat);
      const pair = f.pairs.at(-1);
      assert.equal(pair.illustrated, true);
      assert.equal(pair.wind, beat.tuning.windAcceleration);
    }
  }
  const [first, second, third] = windLevels;
  for (const [level, direction] of [[first, 1], [second, -1]]) {
    level.course.forEach((beat, i) => {
      if (beat.behavior === 'cloud-current') {
        const change = beat.center - level.course[i - 1].center;
        assert.equal(Math.sign(change * beat.tuning.windAcceleration), direction);
      }
    });
  }
  assert.ok(third.course.some(b => b.behavior === 'petal-drift' && b.tuning.amplitude > 0));
  assert.equal(third.course.filter(b => b.pickup && Math.abs(b.pickupOffset) >= 56).length, 6);
});

test('human-rate recorded inputs finish every challenge with all collectibles across frame rates and viewports', () => {
  for (const level of challenges) {
    const replay = require(fixturePath(level.chapter)).replays.find(r => r.levelId === level.id);
    assert.ok(replay);
    assert.ok(replay.taps[0] >= 24);
    for (let i = 0; i < replay.taps.length; i++) {
      assert.equal(replay.taps[i] % 12, 0);
      if (i) assert.ok(replay.taps[i] - replay.taps[i - 1] >= 24);
    }
    for (const fps of [30,60,120]) for (const bounds of [[0,712,0],[-80,792,0],[0,712,67]]) {
      const f = new Flight(); f.setBounds(...bounds); f.startLevel(level);
      const taps = new Set(replay.taps);
      for (let frame = 0; frame < fps * (level.finishDistance / level.speed + 1) && f.state === 'playing'; frame++) {
        if (taps.has(Math.round(frame * 120 / fps))) f.flap();
        f.advance(1 / fps);
      }
      assert.equal(f.completed, true, level.id + ' FPS ' + fps + ' bounds ' + bounds);
      assert.equal(f.collected, level.targetCollectibles, level.id);
      assert.equal(calculateLevelStars(level, f), 3);
      assert.ok(Math.abs(f.elapsed - level.finishDistance / level.speed) < 0.02);
    }
  }
});

test('wind lesson three also has a safe route passing every gate without edge pickups', () => {
  const level = windLevels[2], { levelId, taps } = windFixtures.centerRoute;
  assert.equal(level.id, levelId);
  assert.ok(taps.every((t, i) => t % 12 === 0 && t - (taps[i - 1] ?? 0) >= 24));
  const f = new Flight(); f.startLevel(level);
  const inputs = new Set(taps);
  for (let tick = 0; tick < 5000 && f.state === 'playing'; tick++) {
    if (inputs.has(tick)) f.flap();
    f.tick();
  }
  assert.equal(f.completed, true);
  assert.equal(f.score, level.course.length);
  assert.ok(f.collected < level.targets[1].value);
  assert.ok(!f.collectibles.some(p => p.kind === 'risk' && p.collected));
  assert.equal(f.grazeCount, 0);
  assert.equal(calculateLevelStars(level, f), 1);
});

test('all 46 stages after the tutorial resist fixed heights, including top and bottom routes', () => {
  for (const level of challenges.slice(2)) for (const bounds of [[0,712],[-80,792]]) {
    for (let target = bounds[0] + 20; target < bounds[1] - 16; target += 8) {
      const f = new Flight(); f.setBounds(...bounds); f.startLevel(level);
      for (let tick = 0; tick < (level.finishDistance / level.speed + 1) * 120 && f.state === 'playing'; tick++) {
        if (tick % 12 === 0 && f.y > target && f.velocity > 0) f.flap();
        f.tick();
      }
      assert.equal(f.completed, false, level.id + ' trivial height ' + target);
    }
  }
});

test('only clears count, 80 percent earns two stars and all pickups without revive earn three', () => {
  for (const level of challenges) for (const completed of [false,true]) for (const revived of [false,true]) {
    assert.deepEqual(level.targets.map(t => t.kind), ['finish', 'collect', 'perfect']);
    for (let collected = 0; collected <= level.targetCollectibles; collected++) {
      const stars = calculateLevelStars(level, { completed, revived, collected, score: level.course.length });
      const all = collected === level.targetCollectibles;
      const expected = all && !revived ? 3 : collected / level.targetCollectibles >= 0.8 ? 2 : 1;
      assert.equal(stars, completed ? expected : 0, level.id);
    }
  }
});

test('every route opens with guidance, adds optional detours and rewards the final run', () => {
  const ranges = [[7,15],[11,17],[13,19],[15,21],[15,24],[19,27]];
  for (const level of challenges) {
    const [min, max] = ranges[level.chapter - 1];
    assert.ok(level.targetCollectibles >= min && level.targetCollectibles <= max, level.id);
    const { pickups, speed } = level;
    assert.equal(pickups[0].kind, 'guide');
    assert.ok(pickups[0].atDistance <= speed * 2);
    assert.ok(pickups.every((p, i) => !i || (p.atDistance > pickups[i - 1].atDistance &&
      p.atDistance - pickups[i - 1].atDistance <= speed * 6)), level.id);
    assert.ok(pickups.slice(-3).every(p => p.kind === 'reward' && p.atDistance < level.finishDistance));
    if (level !== levels[0]) assert.ok(pickups.some(p => p.kind === 'risk'), level.id);
  }
});

test('each chapter builds to a mid-stage trial, a recovery stage, and a longer finale', () => {
  for (const { levels } of LEVEL_CATALOG) {
    const [,, lead, trial, relief,,, finale] = levels;
    assert.ok(trial.speed > lead.speed && trial.course.length > lead.course.length);
    assert.ok(relief.speed < trial.speed || relief.course[1].gap > trial.course[1].gap);
    assert.ok(levels.slice(0, 7).every(l => l.speed < finale.speed && l.course.length < finale.course.length));
    assert.ok(finale.course.some(b => b.behavior !== 'static'));
  }
});

test('frost and bridges warn before changing and have distinct arrival windows', () => {
  for (const [chapter, behavior] of [[3, 'frost-pulse'], [4, 'star-bridge']]) {
    const level = LEVEL_CATALOG[chapter - 1].levels[0];
    const windows = level.course.filter(b => b.behavior === behavior).map(b => {
      const arrival = b.atDistance / level.speed;
      const phase = sampleMechanic(behavior, b.tuning, arrival);
      const active = behavior === 'frost-pulse' ? phase.reduction > 0 : phase.solid;
      if (active) assert.equal(sampleMechanic(behavior, b.tuning, arrival - .8).telegraph, true);
      return active;
    });
    assert.ok(windows.includes(true) && windows.includes(false));
  }
});

test('mechanics are independent of spawn viewport and freeze across preparation and pause', () => {
  const level = levels[6], beat = level.course[1];
  const values = [];
  for (const padding of [0,80,220]) {
    const f = new Flight(); f.setBounds(-80,792,padding); f.startLevel(level);
    f.elapsed = 2.35; f.spawn(300,beat);
    const p = f.pairs.at(-1); f.updateObstacle(p,0);
    values.push([p.center,p.gap,p.wind,p.telegraph]);
  }
  assert.deepEqual(values[0], values[1]); assert.deepEqual(values[1], values[2]);
  const f = new Flight(); f.startLevel(level,1.8);
  const before = JSON.stringify([f.elapsed,f.pairs]);
  for (let i=0;i<120;i++) f.tick();
  assert.equal(JSON.stringify([f.elapsed,f.pairs]),before);
  f.pause(); for(let i=0;i<120;i++)f.tick();
  assert.equal(JSON.stringify([f.elapsed,f.pairs]),before);
  const tuning = {...beat.tuning,phaseSeconds:0};
  assert.equal(sampleMechanic('moon-gate',tuning,0.31).telegraph,true);
  assert.equal(sampleMechanic('moon-gate',tuning,1.09).telegraph,true);
  assert.equal(sampleMechanic('moon-gate',tuning,1.11).telegraph,false);
  assert.ok(sampleMechanic('moon-gate',tuning,1.11).reduction>0);
});

test('best progress migrates old saves, persists monotonically and survives stale reads and write failure', () => {
  const storage=memory();
  const old=emptyProgress(); delete old.levelBestProgress;
  old.levelStars[levels[0].id]=3; old.unlockedLevel=2; old.moonlight=9;
  storage.setItem('',JSON.stringify(old));
  const store=new ProgressStore(storage);
  assert.equal(store.load().levelBestProgress[levels[0].id],100);
  store.recordAttempt(levels[1].id,62);
  store.recordAttempt(levels[1].id,28);
  const loaded=new ProgressStore(storage).load();
  assert.equal(loaded.levelBestProgress[levels[1].id],62);
  assert.equal(loaded.levelStars[levels[0].id],3);
  assert.equal(loaded.moonlight,9); assert.equal(loaded.unlockedLevel,2);
  const broken=new ProgressStore({getItem:()=>JSON.stringify(old),setItem(){throw Error('quota')}});
  broken.recordAttempt(levels[1].id,73);
  assert.equal(broken.lastSaveSucceeded,false);
  assert.equal(broken.recordAttempt(levels[1].id,25).levelBestProgress[levels[1].id],73);
  assert.equal(broken.load().levelBestProgress[levels[0].id],100);
  assert.equal(Object.prototype.hasOwnProperty.call(broken.recordAttempt('__proto__',100).levelBestProgress,'__proto__'),false);
});

test('collision exposes its cause and new runs clear the previous failure point', () => {
  const f=new Flight(); f.startLevel(levels[0]); f.y=900; f.tick();
  assert.equal(f.lastHit.cause,'floor'); assert.equal(f.state,'dying');
  f.startLevel(levels[0],1.8); assert.equal(f.lastHit,undefined);
});
