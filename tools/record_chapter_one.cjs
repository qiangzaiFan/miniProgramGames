/* Offline reachability check: 100 ms decisions, at most five taps/second. */
const fs = require('node:fs');
const path = require('node:path');
const { Flight, PLAYER_X } = require('../assets/scripts/Flight.ts');
const { LEVEL_CATALOG } = require('../assets/scripts/LevelCatalog.ts');

function copyFlight(f) {
  const copy = new Flight();
  copy.startLevel(f.level);
  copy.restoreCheckpoint(f.captureCheckpoint());
  copy.pendingFlap = f.pendingFlap;
  return copy;
}

function targetHeight(f) {
  const next = f.pairs.find(p => p.x + Math.max(p.skyWidth, p.groundWidth) * 0.3 > PLAYER_X);
  const item = f.collectibles.find(p => !p.collected && p.x > PLAYER_X - 30 && p.x < PLAYER_X + 230);
  return item?.y ?? next?.center ?? 356;
}

function solve(level, width = 112) {
  const initial = new Flight();
  initial.startLevel(level);
  let states = [{ f: initial, inputs: [], last: -24, cost: 0 }];
  const steps = Math.ceil(level.finishDistance / level.speed * 10) + 1;
  for (let step = 0; step < steps; step++) {
    const tick = step * 12;
    const candidates = [];
    for (const state of states) {
      for (const tap of [false, true]) {
        if (tap && tick - state.last < 24) continue;
        const f = copyFlight(state.f);
        if (tap) f.flap();
        for (let t = 0; t < 12 && f.state === 'playing'; t++) f.tick();
        if (f.state !== 'playing' && !f.completed) continue;
        if (f.collectibles.some(item => !item.collected && item.x < PLAYER_X - 33)) continue;
        const inputs = tap ? state.inputs.concat(tick) : state.inputs;
        if (f.completed && f.collected === level.targetCollectibles) return { levelId: level.id, taps: inputs, ticks: Math.round(f.elapsed * 120) };
        const target = targetHeight(f);
        const cost = Math.abs(f.y + f.velocity * 0.12 - target) + Math.abs(f.velocity) * 0.035 - f.collected * 500;
        candidates.push({ f, inputs, last: tap ? tick : state.last, cost });
      }
    }
    candidates.sort((a, b) => a.cost - b.cost);
    const cells = new Set();
    states = [];
    for (const state of candidates) {
      const key = [Math.round(state.f.y / 4), Math.round(state.f.velocity / 30), Math.min(24, tick + 12 - state.last), state.f.collected].join('/');
      if (cells.has(key)) continue;
      cells.add(key); states.push(state);
      if (states.length === width) break;
    }
    if (!states.length) throw Error(level.id + ': no reachable states at ' + (tick / 120).toFixed(1) + ' seconds');
  }
  throw Error(level.id + ': no full-collection solution');
}

if (require.main === module) {
  const selected = process.argv[2] ? LEVEL_CATALOG[0].levels.filter(l => l.index === Number(process.argv[2])) : LEVEL_CATALOG[0].levels;
  const replays = selected.map(level => {
    const result = solve(level);
    console.log(JSON.stringify({ level: level.id, taps: result.taps.length, ticks: result.ticks }));
    return result;
  });
  if (!process.argv[2]) {
    const folder = path.resolve(__dirname, '../tests/fixtures');
    fs.mkdirSync(folder, { recursive: true });
    fs.writeFileSync(path.join(folder, 'chapter-one-replays.json'), JSON.stringify({ decisionTicks: 12, minimumTapIntervalTicks: 24, replays }, null, 2) + '\n');
  }
}

module.exports = { solve };
