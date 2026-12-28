const assert = require('node:assert/strict');
const test = require('node:test');
const { Flight, HEIGHT, PLAYER_X, RADIUS, STEP, STORYBOOK_SHAPES, ENDLESS_SHAPES, silhouetteHits, boltPhase, difficulty, obstacleHits } = require('../assets/scripts/Flight.ts');

test('one click lifts the character, while gravity and the visible boundaries end the round', () => {
  const events = [];
  const game = new Flight((event) => events.push(event));
  game.setBounds(-65, HEIGHT + 65);
  game.start(24);
  game.flap();
  game.flap();
  game.tick();
  assert.ok(game.y < HEIGHT / 2);
  assert.deepEqual(events, ['flap']);
  for (let tick = 0; game.state === 'playing' && tick < 320; tick += 1) game.tick();
  assert.equal(game.y, HEIGHT + 65 - RADIUS);
  assert.equal(game.state, 'dying');
  for (let tick = 0; tick < 52; tick += 1) game.tick();
  assert.equal(game.state, 'reviveOffer');
  game.continueAfterDeath();
  assert.equal(game.state, 'result');
  assert.deepEqual(events, ['flap', 'hit', 'reviveOffer', 'result']);

  game.start(72);
  while (game.state === 'playing') {
    game.flap();
    game.tick();
  }
  assert.equal(game.y, -65 + RADIUS);
});

test('pause and the complete three-second countdown freeze the round', () => {
  const game = new Flight();
  game.start(88);
  game.advance(0.05);
  game.flap();
  game.pause();
  const snapshot = [game.elapsed, game.pairs[0].x, game.pairs[0].age, game.y, game.score];
  for (let tick = 0; tick < 120; tick += 1) game.tick();
  game.resume();
  for (let tick = 0; tick < 359; tick += 1) game.tick();
  assert.equal(game.state, 'countdown');
  assert.equal(Math.ceil(game.countdown), 1);
  assert.deepEqual([game.elapsed, game.pairs[0].x, game.pairs[0].age, game.y, game.score], snapshot);
  game.tick();
  assert.equal(game.state, 'playing');
  assert.equal(game.pendingFlap, false);
  game.tick();
  assert.ok(game.elapsed > snapshot[0]);
});

test('all nine obstacle combinations preserve the safe corridor throughout their animations', () => {
  const game = new Flight();
  game.start(7);
  const seen = new Set();
  let previousCenter = game.center;
  for (let index = 0; index < 36; index += 1) {
    game.score = index * 2;
    game.spawn(PLAYER_X);
    const pair = game.pairs.pop();
    seen.add(pair.sky + '/' + pair.ground);
    assert.ok(pair.gap >= difficulty(99).gap);
    assert.ok(Math.abs(pair.center - previousCenter) <= 85);
    previousCenter = pair.center;
    for (let frame = 0; frame < 310; frame += 1) {
      game.updateObstacle(pair, STEP);
      assert.equal(obstacleHits(pair, pair.upper + RADIUS + 1), false);
      assert.equal(obstacleHits(pair, pair.lower - RADIUS - 1), false);
    }
    game.pool.push(pair);
  }
  assert.equal(seen.size, 9);
  assert.ok(difficulty(36).speed > difficulty(0).speed);
  assert.ok(difficulty(36).gap < difficulty(0).gap);
  assert.equal(boltPhase(0.4, 0), 'warning');
  assert.equal(boltPhase(0.9, 0), 'strike');
  assert.equal(boltPhase(1.5, 0), 'quiet');
  const storm = { x: PLAYER_X, upper: 260, lower: 510, skyWidth: 120, groundWidth: 120, skyY: 181, groundY: 570, sky: 'lightning', ground: 'fireball' };
  assert.equal(obstacleHits({ ...storm, phase: 'warning' }, 246), false);
  assert.equal(obstacleHits({ ...storm, phase: 'strike' }, 246), true);
});

test('a flight can pass the difficulty cap, scores once per pair, and reuses obstacles', () => {
  for (const seed of [14, 32, 4125, 13443, 91265]) {
    const points = [];
    const game = new Flight((event, score) => {
      if (event === 'score') points.push(score);
    });
    game.start(seed);
    for (let tick = 0; tick < 30000 && game.state === 'playing' && game.score < 42; tick += 1) {
      const next = game.pairs.find((pair) => !pair.scored);
      if (game.y > next.center + 25 && game.velocity > 0) game.flap();
      game.tick();
    }
    assert.equal(game.score, 42, 'seed ' + seed);
    assert.deepEqual(points, Array.from({ length: 42 }, (_, index) => index + 1));
    assert.equal(game.pairs.length + game.pool.length, 4);
    game.reset();
    assert.equal(game.score, 0);
    assert.equal(game.pairs.length, 0);
    assert.equal(game.pool.length, 4);
    assert.equal(game.state, 'ready');
  }
});

test('illustrated hazards preserve empty space inside the arch and use the same unscaled silhouette as rendering', () => {
  const width = 160;
  const height = width * STORYBOOK_SHAPES[4].aspect;
  assert.equal(silhouetteHits(4, 0, height * 0.3, 0, 0, width, height, 4), false, 'the moon arch opening is transparent');
  assert.equal(silhouetteHits(4, -width * 0.4, height * 0.3, 0, 0, width, height, 4), true, 'the jade side pillar is solid');
  for (let index = 0; index < STORYBOOK_SHAPES.length; index += 1) {
    const height = width * STORYBOOK_SHAPES[index].aspect;
    assert.equal(silhouetteHits(index, 0, height / 2 + RADIUS + 2, 0, 0, width, height), false);
    assert.equal(silhouetteHits(index, width / 2 + RADIUS + 2, 0, 0, 0, width, height), false);
  }
});

test('frost hazards warn before closing and star bridges become solid only after the warning phase', () => {
  const flight = new Flight();
  flight.start(9);
  const pair = flight.pairs[0];
  pair.offset = 0;
  pair.behavior = 'frost-pulse';
  pair.age = 0.4;
  flight.updateObstacle(pair, 0);
  assert.equal(pair.telegraph, true);
  assert.equal(pair.gap, pair.baseGap);
  pair.age = 1.4;
  flight.updateObstacle(pair, 0);
  assert.ok(pair.gap < pair.baseGap);
  pair.behavior = 'star-bridge';
  pair.age = 0.5;
  flight.updateObstacle(pair, 0);
  assert.equal(pair.solid, false);
  pair.age = 1.1;
  flight.updateObstacle(pair, 0);
  assert.equal(pair.telegraph, true);
  assert.equal(pair.solid, false);
  pair.age = 2.2;
  flight.updateObstacle(pair, 0);
  assert.equal(pair.solid, true);
});

test('new endless silhouettes collide with solid art and leave transparent corners free at every sprite size', () => {
  for (let index = 0; index < ENDLESS_SHAPES.length; index++) {
    const shape = ENDLESS_SHAPES[index];
    for (const width of [80, 120, 180]) {
      const height = width * shape.aspect;
      const row = shape.rows.find(row => row[0] >= 12);
      const x = ((row[1] + row[2]) / 2 / 32 - .5) * width;
      const y = ((row[0] + .5) / 32 - .5) * height;
      assert.equal(silhouetteHits(index, x, y, 0, 0, width, height, 0, ENDLESS_SHAPES), true);
      assert.equal(silhouetteHits(index, -width / 2, -height / 2, 0, 0, width, height, 0, ENDLESS_SHAPES), false);
      assert.equal(silhouetteHits(index, 0, height / 2 + RADIUS + 1, 0, 0, width, height, RADIUS, ENDLESS_SHAPES), false);
    }
  }
});

test('recorded level inputs produce the same ratings, combos and total points at every frame rate', () => {
  const level = require('../assets/scripts/LevelCatalog.ts').getLevel('chapter-1-level-1');
  const taps = new Set(require('./fixtures/chapter-one-replays.json').replays[0].taps);
  for (const fps of [30, 60, 120]) {
    const ratings = [];
    const game = new Flight((event, score) => {
      if (event === 'score') ratings.push([score, game.lastPass, game.combo]);
    });
    game.startLevel(level);
    for (let t = 0; t < 2400 && game.state === 'playing'; t += 120 / fps) {
      if (taps.has(t)) game.flap();
      game.advance(1 / fps);
    }
    assert.ok(game.completed);
    assert.deepEqual(ratings, [
      [1, 'perfect', 1], [2, 'normal', 0], [3, 'perfect', 1], [4, 'perfect', 2],
      [5, 'perfect', 3], [6, 'graze', 0], [7, 'perfect', 1], [8, 'normal', 0],
    ]);
    assert.deepEqual([game.score, game.perfectCount, game.grazeCount, game.bestCombo], [8, 5, 1, 3]);
    game.startLevel(level);
    assert.deepEqual([game.lastPass, game.combo, game.bestCombo, game.perfectCount, game.grazeCount], ['normal', 0, 0, 0, 0]);
    assert.equal(game.pairs[0].pass, 'normal');
  }
});

test('an actual near miss requires safe exit, and a later collision cancels the pending award', () => {
  const game = new Flight();
  game.start(12);
  const pair = game.pairs[0];
  pair.x = PLAYER_X + 1;
  game.pendingFlap = false;
  game.y = pair.lower - RADIUS - 5;
  game.tick();
  assert.equal(game.state, 'playing');
  assert.equal(pair.pass, 'graze');
  assert.equal(game.grazeCount, 0);
  assert.equal(game.score, 0);
  game.y = pair.lower - RADIUS + 2;
  game.tick();
  assert.equal(game.state, 'dying');
  assert.equal(game.score, 0);
  assert.equal(game.grazeCount, 0);
});

test('the graze test follows the cut-out in the jade arch and ignores ghost hazards', () => {
  const pair = {
    x: PLAYER_X, ground: 'pillar', sky: 'cloud', skyY: 100, groundY: 400,
    groundWidth: 160, skyWidth: 120, illustrated: true, solid: true,
  };
  const y = pair.groundY + pair.groundWidth * STORYBOOK_SHAPES[4].aspect * 0.3;
  assert.equal(obstacleHits(pair, y, HEIGHT, RADIUS + 10), false);
  pair.x += 160 * 0.4;
  assert.equal(obstacleHits(pair, y), true);
  pair.solid = false;
  assert.equal(obstacleHits(pair, y, HEIGHT, RADIUS + 10), false);
});

test('pause freezes a pending perfect, death breaks the streak, and protected flight awards only points', () => {
  const game = new Flight();
  game.start(35);
  const pair = game.pairs[0];
  pair.x = PLAYER_X + 1;
  game.pendingFlap = false;
  game.y = pair.center;
  game.tick();
  assert.equal(pair.pass, 'perfect');
  assert.equal(game.score, 0);
  game.pause();
  game.resume();
  for (let i = 0; i < 360; i++) game.tick();
  assert.equal(pair.pass, 'perfect');
  assert.equal(game.combo, 0);
  pair.x = PLAYER_X - 110;
  game.tick();
  assert.deepEqual([game.score, game.combo, game.bestCombo], [1, 1, 1]);
  game.y = HEIGHT;
  game.tick();
  assert.equal(game.combo, 0);
  for (let i = 0; i < 52; i++) game.tick();
  assert.ok(game.revive());
  assert.deepEqual([game.score, game.combo, game.bestCombo, game.perfectCount], [1, 0, 1, 1]);
  for (let i = 0; i < 240; i++) game.tick();
  const next = game.pairs.find(p => !p.scored);
  next.x = PLAYER_X + 1;
  game.y = next.center;
  game.tick();
  assert.equal(next.pass, 'protected');
  game.invincibleTime = 0;
  next.x = PLAYER_X - 110;
  game.tick();
  assert.deepEqual([game.score, game.lastPass, game.combo, game.perfectCount, game.grazeCount], [2, 'normal', 0, 1, 0]);
});

test('a level revive rolls back post-checkpoint ratings so replayed gates do not count twice', () => {
  const level = require('../assets/scripts/LevelCatalog.ts').getLevel('chapter-1-level-1');
  const taps = new Set(require('./fixtures/chapter-one-replays.json').replays[0].taps);
  const game = new Flight();
  game.startLevel(level);
  for (let t = 0; t < 2160 && game.score < 7; t++) {
    if (taps.has(t)) game.flap();
    game.tick();
  }
  assert.deepEqual([game.score, game.perfectCount, game.grazeCount, game.combo], [7, 5, 1, 1]);
  game.y = HEIGHT;
  for (let i = 0; i < 53; i++) game.tick();
  assert.ok(game.revive());
  assert.deepEqual([game.score, game.perfectCount, game.grazeCount, game.combo], [6, 4, 1, 0]);
});
