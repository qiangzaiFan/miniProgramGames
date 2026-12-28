const assert = require('node:assert/strict');
const test = require('node:test');
const { PlayMetrics, METRICS_KEY } = require('../assets/scripts/PlayMetrics.ts');

const first = 'chapter-1-level-1';
const second = 'chapter-1-level-2';
const epoch = new Date(2026, 11, 31, 23, 59, 30).getTime();
function device() {
  let clock = epoch;
  const storage = {
    writes: 0,
    getItem(key) { assert.equal(key, METRICS_KEY); return this.raw; },
    setItem(key, value) { assert.equal(key, METRICS_KEY); this.raw = value; this.writes++; },
  };
  const open = () => {
    const metrics = new PlayMetrics(storage, { now: () => clock });
    metrics.launch();
    return metrics;
  };
  return { storage, open, advance(ms) { clock += ms; } };
}

test('auto takeoff does not count as a player tap, and retry + next level require two separate active runs', () => {
  const d = device(), m = d.open();
  d.advance(220); m.homeReady(); m.homeReady();
  m.startRun(first, 'home');
  d.advance(1800); m.control(); m.control();
  m.fail('floor', 0, 5); m.fail('floor', 0, 5);
  d.advance(10000); m.startRun(first, 'retry'); m.control();
  m.tap(); m.tap(); m.gate(); m.gate(); m.complete(3); m.complete(3);
  const { summary: s, events } = m.snapshot();
  assert.equal(s.firstHomeMs, 220);
  assert.equal(s.firstControlMs, 2020);
  assert.equal(s.firstTapMs, 12020);
  assert.equal(s.firstRetryMs, 10000);
  assert.equal(s.retryWithin10s, true);
  assert.equal(s.firstRunTap, false);
  assert.equal(s.firstRunGate, false);
  assert.equal(s.secondRunActive, false);
  assert.deepEqual([s.runs, s.failures, s.activeRuns, s.gates, s.clears], [2,1,1,1,1]);
  assert.deepEqual(events.map(e => e.name), ['launch','home_ready','run_start','control','fail','run_start',
    'control','first_tap','first_gate','clear']);
  assert.equal(events[4].progress, 5);
  m.startRun(second, 'next'); m.control(); m.tap(); m.flush();
  assert.equal(JSON.parse(d.storage.raw).summary.secondRunActive, true);
  assert.equal(m.snapshot().summary.firstSessionActiveRuns, 2);
});

test('first fail prompt alone defines the inclusive ten-second retry window', () => {
  for (const [source, delay, expected] of [['retry',10001,false],['home',10,false],['retry',9999,true],['retry',-100,false]]) {
    const d = device(), m = d.open();
    m.startRun('endless', 'home'); m.tap(); m.gate(); m.fail('obstacle', 3);
    d.advance(delay); m.startRun('endless', source);
    m.fail('floor', 0); m.startRun('endless', 'retry');
    const { summary: s } = m.snapshot();
    assert.equal(s.firstRunTap && s.firstRunGate && s.firstFail, true);
    assert.equal(s.retryWithin10s, expected);
    assert.equal(s.firstRetryMs, source === 'retry' && delay >= 0 ? delay : -1);
  }
});

test('ad completion, revive and resume do not create another run or multiply first events', () => {
  const d = device(), m = d.open();
  m.startRun(first, 'map'); m.control(); m.tap(); m.gate(); m.fail('ceiling', 2, 31);
  m.ad('ready'); m.ad('request'); m.ad('cancelled');
  assert.equal(m.snapshot().summary.revives, 0);
  m.ad('request'); m.ad('completed'); m.revive(); m.revive(); m.resume(); m.control(); m.tap(); m.gate(); m.complete(2);
  const { summary: s, events } = m.snapshot();
  assert.deepEqual([s.launches, s.runs, s.activeRuns, s.gates, s.failures, s.revives, s.clears], [1,1,1,1,1,1,1]);
  assert.deepEqual(events.filter(e => e.name === 'ad').map(e => e.detail), ['ready','request','cancelled','request','completed']);
  m.startRun(first, 'retry');
  assert.equal(m.snapshot().summary.retryWithin10s, false);
});

test('calendar D1 handles year rollover, warm return and relaunch without inflating initial-session totals', () => {
  for (const warm of [false, true]) {
    const d = device(); let m = d.open();
    m.startRun(first, 'home'); m.tap(); m.fail('floor', 0);
    d.advance(31000);
    if (!warm) m = d.open();
    m.resume(); m.resume();
    assert.equal(m.snapshot().summary.nextDayReturn, true);
    assert.equal(m.snapshot().summary.nextDayActive, false);
    m.startRun('endless', 'home'); m.tap(); m.flush();
    const { summary: s, events } = d.open().snapshot();
    assert.equal(s.nextDayActive, true);
    assert.equal(s.secondRunActive, false);
    assert.equal(events.filter(e => e.name === 'day_return').length, 1);
  }
  const d = device();
  d.open().loadError();
  d.advance(2 * 86400000);
  const m = d.open();
  m.homeReady(); m.startRun(first, 'home'); m.tap();
  const { summary: s } = m.snapshot();
  assert.equal(s.nextDayReturn || s.nextDayActive, false);
  assert.equal(s.loadErrors, 1);
  assert.equal(s.firstHomeMs, -1);
});

test('batches writes outside active gameplay and retains cumulative counters after bounded log rollover', () => {
  const d = device(), m = d.open();
  m.homeReady();
  const before = d.storage.writes;
  m.startRun(first,'home'); m.control();
  for (let i = 0; i < 1000; i++) { m.tap(); m.gate(); }
  assert.equal(d.storage.writes, before);
  m.flush(); m.flush();
  assert.equal(d.storage.writes, before + 1);
  for (let i = 0; i < 80; i++) {
    m.startRun(first, 'retry'); m.tap(); m.gate(); m.complete(2);
  }
  const snapshot = m.snapshot();
  assert.equal(snapshot.events.length, 96);
  assert.ok(d.storage.raw.length < 32768);
  snapshot.events[0].level = 'bad'; snapshot.summary.runs = 0;
  assert.notEqual(m.snapshot().events[0].level, 'bad');
  assert.equal(d.open().snapshot().summary.runs, 81);
});

test('storage failure degrades to memory and reporting is off until explicitly enabled', () => {
  const calls = [];
  global.wx = { reportEvent(name, data) { calls.push([name,data]); throw Error('offline'); } };
  try {
    const storage = { getItem() { throw Error('denied'); }, setItem() { throw Error('full'); } };
    const m = new PlayMetrics(storage);
    m.launch(); m.startRun('endless','home'); m.tap(); m.fail('floor', 0); m.flush();
    assert.equal(m.snapshot().summary.activeRuns, 1);
    assert.equal(calls.length, 0);
    const optIn = new PlayMetrics(storage, { reportToWeChat: true });
    optIn.launch(); optIn.startRun('private name','home'); optIn.startRun(first, 'map');
    optIn.fail('private name', NaN); optIn.ad('private name');
    assert.equal(calls.length, 3);
    assert.equal(calls[0][0], 'moon_play');
    assert.equal(JSON.stringify(calls).includes('private name'), false);
  } finally { delete global.wx; }
});

test('stored event details are limited to gameplay enums, even after malformed data', () => {
  const d = device();
  d.storage.raw = '{';
  d.open();
  const raw = JSON.parse(d.storage.raw);
  raw.summary.nickname = 'private';
  raw.events.push({ name: 'ad', level: 'private', detail: 'private', room: 'private' });
  raw.events.push(null, { name: 'private' });
  d.storage.raw = JSON.stringify(raw);
  const m = d.open();
  assert.equal(m.snapshot().summary.launches, 2);
  assert.equal(d.storage.raw.includes('private'), false);
});
