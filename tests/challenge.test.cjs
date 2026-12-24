const assert = require('node:assert/strict');
const test = require('node:test');
const { Flight, sampleMechanic } = require('../assets/scripts/Flight.ts');
const { LEVEL_CATALOG, calculateLevelStars } = require('../assets/scripts/LevelCatalog.ts');
const { ProgressStore, emptyProgress } = require('../assets/scripts/ProgressStore.ts');
const fixtures = require('./fixtures/chapter-one-replays.json');
const levels = LEVEL_CATALOG[0].levels;

function memory() {
  let raw = null;
  return { getItem: () => raw, setItem: (_, value) => { raw = value; } };
}

test('eight challenge routes have the agreed speeds, duration and increasing obstacle counts', () => {
  assert.deepEqual(levels.map(l => l.speed), [180,184,188,192,196,202,208,216]);
  assert.deepEqual(levels.map(l => l.finishDistance / l.speed), [18,22,25,28,28,30,32,38]);
  assert.deepEqual(levels.map(l => l.course.length), [8,10,12,14,14,16,18,20]);
  assert.ok(levels.every(l => l.targetCollectibles > 0 && l.targets.map(t => t.kind).join() === 'finish,collect,perfect'));
  for (const l of levels) for (const beat of l.course) {
    assert.ok(beat.atDistance >= 300 && beat.atDistance < l.finishDistance - 400);
    assert.ok(beat.tuning.minGap >= 140);
  }
});

test('human-rate recorded inputs finish every challenge with all collectibles across frame rates and viewports', () => {
  for (const level of levels) {
    const replay = fixtures.replays.find(r => r.levelId === level.id);
    assert.ok(replay);
    for (let i = 0; i < replay.taps.length; i++) {
      assert.equal(replay.taps[i] % 12, 0);
      if (i) assert.ok(replay.taps[i] - replay.taps[i - 1] >= 24);
    }
    for (const fps of [30,60,120]) for (const bounds of [[0,712,0],[-80,792,0],[0,712,67]]) {
      const f = new Flight(); f.setBounds(...bounds); f.startLevel(level);
      const taps = new Set(replay.taps);
      for (let frame = 0; frame < fps * 45 && f.state === 'playing'; frame++) {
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

test('levels 3-8 cannot be completed by blind fixed-height control, including top and bottom routes', () => {
  for (const level of levels.slice(2)) for (const bounds of [[0,712],[-80,792]]) {
    for (let target = bounds[0] + 20; target < bounds[1] - 16; target += 8) {
      const f = new Flight(); f.setBounds(...bounds); f.startLevel(level);
      for (let tick = 0; tick < 5000 && f.state === 'playing'; tick++) {
        if (tick % 12 === 0 && f.y > target && f.velocity > 0) f.flap();
        f.tick();
      }
      assert.equal(f.completed, false, level.id + ' trivial height ' + target);
    }
  }
});

test('first-chapter stars require collecting every moonlight, and perfect collection without revive', () => {
  for (const level of levels) for (const completed of [false,true]) for (const revived of [false,true]) {
    for (const collected of [0, level.targetCollectibles - 1, level.targetCollectibles]) {
      const stars = calculateLevelStars(level, { completed, revived, collected, score: level.course.length });
      const all = collected === level.targetCollectibles;
      assert.equal(stars, completed ? all ? revived ? 2 : 3 : 1 : 0);
    }
  }
  const old = LEVEL_CATALOG[1].levels[0];
  assert.equal(calculateLevelStars(old, { completed:true, revived:false, collected:0, score:8 }), 3);
  assert.equal(calculateLevelStars(old, { completed:true, revived:true, collected:0, score:8 }), 2);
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
