// Run node tools/acceptance_wechat_flow.js and pass its output as automation_evaluate.fnSource.
// Generate a standalone function from the same tap fixtures used by the browser checks.
if (require.main === module) {
  const taps = {};
  for (const chapter of ['one', 'two', 'three', 'four', 'five', 'six']) {
    const fixture = require('../tests/fixtures/chapter-' + chapter + '-replays.json');
    for (const replay of fixture.replays) taps[replay.levelId] = replay.taps;
  }
  if (Object.keys(taps).length !== 48) throw Error('Run node tools/record_chapter_one.cjs --missing first.');
  process.stdout.write(acceptanceWeChatFlow.toString().replace('REPLAY_FIXTURES', JSON.stringify(taps)));
}

function acceptanceWeChatFlow() {
  var w = GameGlobal.__gameContextWindow, cc = w.cc, m;
  cc.director.getScene().walk(function (node) {
    var controller = node.getComponent('MoonFlight');
    if (controller) m = controller;
  });
  if (!m || !m.artworkReady || m.info.screen !== 'home') return { ready: false };
  var replays = REPLAY_FIXTURES;
  // Keep automated completions and events separate from player progress and analytics.
  var oldStore = m.progressStore, oldMetrics = m.metrics, oldInfo = m.info, enabled = m.enabled;
  var data = {}, storage = {
    getItem: function (key) { return data[key] || null; },
    setItem: function (key, value) { data[key] = value; }
  };
  var report = { ready: true, levels: [], checks: [], bounds: [m.flight.ceiling, m.flight.floor] };
  try {
    m.enabled = false;
    m.progressStore = new oldStore.constructor(storage);
    m.metrics = new oldMetrics.constructor(storage);
    m.metrics.launch();
    m.info = Object.assign({}, oldInfo, { muted: true, progress: m.progressStore.load() });
    m.returnHome(); m.openMap();
    report.checks.push({ id: 1, passed: /^map$/.test(m.info.screen) });
    m.openLevels(2);
    report.checks.push({ id: 2, passed: /^map$/.test(m.info.screen) });
    for (var chapter = 1; chapter <= 6; chapter++) {
      m.openLevels(chapter);
      for (var index = 1; index <= 8; index++) {
        m.startSelectedLevel(index); m.beginSelectedLevel();
        var f = m.flight, ticks = 0, taps = replays[f.levelId], tapIndex = 0;
        if (!taps) throw Error('Missing recorded input for ' + f.levelId);
        for (var prep = 0; f.state === 'countdown' && prep < 360; prep++) f.tick();
        while (f.state === 'playing' && ticks < 20000) {
          if (taps[tapIndex] === ticks) { m.playerFlap(); tapIndex++; }
          f.tick();
          ticks++;
        }
        m.refresh();
        report.levels.push({ chapter: chapter, index: index, id: f.levelId, completed: f.completed,
          stars: m.info.resultStars, collected: f.collected, target: f.targetCollectibles, ticks: ticks,
          score: f.score, gates: m.currentLevel.course.length });
      }
      m.nextLevel();
      report.checks.push({ id: chapter + 2, passed: /^levels$/.test(m.info.screen) && m.info.selectedChapter === Math.min(6, chapter + 1) });
    }
    report.progress = { stars: m.info.progress.totalStars, unlocked: m.info.progress.unlockedLevel };
    m.startLevel(m.currentLevel);
    m.pauseFlight();
    var distance = m.flight.distance;
    m.flight.advance(.5);
    report.checks.push({ id: 9, passed: /^paused$/.test(m.flight.state) && m.flight.distance === distance });
    m.resumeFlight();
    report.checks.push({ id: 10, passed: /^countdown$/.test(m.flight.state) });
    for (var t = 0; t < 360; t++) m.flight.tick();
    m.flight.y = m.flight.floor;
    for (var k = 0; k < 120; k++) m.flight.tick();
    report.checks.push({ id: 11, passed: m.flight.state === 'reviveOffer' && m.stage.node('Quick Retry').activeInHierarchy &&
      m.stage.node('Revive Button').activeInHierarchy === m.info.adReady });
    m.giveUpAfterDeath();
    report.checks.push({ id: 12, passed: /^result$/.test(m.flight.state) });
    m.retryCurrent();
    report.checks.push({ id: 13, passed: m.flight.state === 'countdown' && m.flight.preparing &&
      m.flight.countdown === 1.8 && m.flight.distance === 0 });
    m.startEndless();
    report.checks.push({ id: 14, passed: /^endless$/.test(m.flight.mode) && !m.currentLevel });
  } finally {
    m.progressStore = oldStore; m.metrics = oldMetrics; m.info = oldInfo;
    m.returnHome(); m.enabled = enabled;
    report.restored = true;
  }
  report.passed = report.progress.stars === 144 && report.progress.unlocked === 49 && report.levels.length === 48 &&
    report.levels.every(function (r) { return r.id === 'chapter-' + r.chapter + '-level-' + r.index &&
      r.completed && r.stars === 3 && r.target > 0 && r.collected === r.target && r.score === r.gates; }) &&
      report.checks.every(function (r) { return r.passed; });
  return report;
}
