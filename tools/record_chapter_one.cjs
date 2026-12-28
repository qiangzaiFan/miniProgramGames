/* Offline reachability check: 100 ms decisions, at most five taps/second. */
const fs = require('node:fs');
const path = require('node:path');
const { Flight, PLAYER_X, RADIUS } = require('../assets/scripts/Flight.ts');
const { LEVEL_CATALOG, calculateLevelStars } = require('../assets/scripts/LevelCatalog.ts');
const chapters = ['one', 'two', 'three', 'four', 'five', 'six'];
const decisionTicks = 12;
const minimumTapIntervalTicks = 24;

function copyFlight(f) {
  const copy = new Flight();
  copy.startLevel(f.level);
  copy.restoreCheckpoint(f.captureCheckpoint());
  copy.pendingFlap = f.pendingFlap;
  return copy;
}

function targetHeight(f, centerOnly) {
  const next = f.pairs.find(p => p.x + Math.max(p.skyWidth, p.groundWidth) * 0.3 > PLAYER_X);
  const item = centerOnly ? undefined : f.collectibles.find(p => !p.collected && p.x > PLAYER_X - 30 && p.x < PLAYER_X + 230);
  return item?.y ?? next?.center ?? 356;
}

function solve(level, width = 112, centerOnly = false, skip = -1) {
  const initial = new Flight();
  initial.startLevel(level);
  // Leave 200 ms after the automatic takeoff, just like every subsequent tap.
  let states = [{ f: initial, inputs: [], last: 0, cost: 0 }];
  const steps = Math.ceil(level.finishDistance / level.speed * 10) + 1;
  for (let step = 0; step < steps; step++) {
    const tick = step * decisionTicks;
    const candidates = [];
    for (const state of states) {
      for (const tap of [false, true]) {
        if (tap && tick - state.last < minimumTapIntervalTicks) continue;
        const f = copyFlight(state.f);
        if (tap) f.flap();
        for (let t = 0; t < decisionTicks && f.state === 'playing'; t++) f.tick();
        if (f.state !== 'playing' && !f.completed) continue;
        if (centerOnly) {
          if (f.grazeCount || f.pairs.some(p => p.pass === 'graze') ||
              f.collectibles.some(item => item.collected && item.kind === 'risk') ||
              f.collected * 5 >= level.targetCollectibles * 4) continue;
        } else if (f.collectibles.some(item => item.index === skip
          ? item.collected : !item.collected && item.x < PLAYER_X - RADIUS - 16)) continue;
        const inputs = tap ? state.inputs.concat(tick) : state.inputs;
        if (f.completed && (centerOnly || f.collected === level.targetCollectibles - Number(skip !== -1))) {
          return { levelId: level.id, taps: inputs, ticks: Math.round(f.elapsed * 120) };
        }
        const target = targetHeight(f, centerOnly);
        const cost = Math.abs(f.y + f.velocity * 0.12 - target) + Math.abs(f.velocity) * 0.035 - f.collected * 500;
        candidates.push({ f, inputs, last: tap ? tick : state.last, cost });
      }
    }
    candidates.sort((a, b) => a.cost - b.cost);
    const cells = new Set();
    states = [];
    for (const state of candidates) {
      const key = [Math.round(state.f.y / 4), Math.round(state.f.velocity / 30),
        Math.min(minimumTapIntervalTicks, tick + decisionTicks - state.last), state.f.collected].join('/');
      if (cells.has(key)) continue;
      cells.add(key); states.push(state);
      if (states.length === width) break;
    }
    if (!states.length) throw Error(level.id + ': no reachable states at ' + (tick / 120).toFixed(1) + ' seconds');
  }
  throw Error(level.id + ': no ' + (centerOnly ? 'center' : 'full-collection') + ' solution');
}

function fixturePath(chapter) {
  return path.resolve(__dirname, '../tests/fixtures/chapter-' + chapters[chapter - 1] + '-replays.json');
}

function valid(level, replay, route) {
  if (!replay || replay.levelId !== level.id || !Array.isArray(replay.taps)) return false;
  const f = new Flight();
  f.startLevel(level);
  const { taps } = replay;
  if (!taps.every((t, i) => Number.isInteger(t) && t % decisionTicks === 0 &&
      t - (taps[i - 1] ?? 0) >= minimumTapIntervalTicks)) return false;
  let i = 0, tick = 0;
  while (f.state === 'playing' && tick < 20000) {
    if (taps[i] === tick) { f.flap(); i++; }
    f.tick();
    tick++;
  }
  if (!f.completed || tick !== replay.ticks || i !== taps.length || f.score !== level.course.length) return false;
  const stars = calculateLevelStars(level, f);
  if (route === 'centerRoute') return stars === 1 && !f.grazeCount &&
    !f.collectibles.some(item => item.collected && item.kind === 'risk');
  if (route === 'partialRoute') return stars === 2 && f.collected === level.targetCollectibles - 1;
  return stars === 3 && f.collected === level.targetCollectibles;
}

function generate(level, route) {
  // A narrow beam is usually sufficient. Retry difficult transitions with more states.
  const skips = route === 'partialRoute' ? Array.from({ length: level.targetCollectibles }, (_, i) => i) : [-1];
  let error;
  for (const width of [40, 112, 224]) for (const skip of skips) {
    try {
      const replay = solve(level, width, route === 'centerRoute', skip);
      if (!valid(level, replay, route)) throw Error(level.id + ': replay did not reproduce ' + route);
      return replay;
    } catch (e) { error = e; }
  }
  throw error;
}

function main([mode, id]) {
  // Keep the original chapter-one and --wind shortcuts. Numeric arguments are a dry run.
  const dryRun = /^[1-8]$/.test(mode);
  let selected;
  if (mode === '--level' && /^[1-6]-[1-8]$/.test(id)) selected = 'chapter-' + id[0] + '-level-' + id[2];
  else if (dryRun) selected = 'chapter-1-level-' + mode;
  else if (mode && !['--wind', '--all', '--check', '--missing'].includes(mode)) {
    throw Error('Usage: node tools/record_chapter_one.cjs [--all | --level 2-3 | --missing | --check | --wind]');
  }
  let failures = 0;
  for (const chapter of LEVEL_CATALOG) {
    if (!mode && chapter.id !== 1 || mode === '--wind' && chapter.id !== 2) continue;
    const levels = chapter.levels.filter(l => !selected || l.id === selected);
    if (!levels.length) continue;
    const file = fixturePath(chapter.id);
    const data = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : { replays: [] };
    const replays = new Map(data.replays.map(r => [r.levelId, r]));
    let changed = false;
    for (const level of levels) {
      const routes = ['full'];
      if (level.id === 'chapter-1-level-1' && !dryRun) routes.push('partialRoute');
      if (level.id === 'chapter-2-level-3') routes.push('centerRoute');
      for (const route of routes) {
        const previous = route === 'full' ? replays.get(level.id) : data[route];
        if (mode === '--missing' || mode === '--check') {
          if (valid(level, previous, route)) continue;
          if (mode === '--check') { console.error(level.id + ': invalid or missing ' + route); failures++; continue; }
        }
        try {
          const replay = generate(level, route);
          if (route === 'full') replays.set(level.id, replay);
          else data[route] = replay;
          changed = true;
          console.log(level.id, route, replay.taps.length, 'taps,', replay.ticks, 'ticks');
        } catch (error) {
          failures++;
          console.error(route, error.message);
        }
      }
    }
    if (changed && !dryRun) {
      data.replays = chapter.levels.map(l => replays.get(l.id)).filter(Boolean);
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, JSON.stringify({ ...data, decisionTicks, minimumTapIntervalTicks }, null, 2) + '\n');
    }
  }
  if (failures) process.exitCode = 1;
  else if (mode === '--check') console.log('All 48 full routes, one partial route and one safe route reproduced.');
}

if (require.main === module) main(process.argv.slice(2));
module.exports = { solve, fixturePath };
