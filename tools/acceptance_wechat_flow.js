// Pass the single function below as automation_evaluate.fnSource.
// Tests restore the previous local progress and sound preference afterward.
function acceptanceWeChatFlow() {
  var w = GameGlobal.__gameContextWindow, cc = w.cc, m = w.__acceptanceMoon;
  if (!m || !m.artworkReady) return { ready: false };
  var previous = JSON.parse(JSON.stringify(m.info.progress));
  var raw = m.progressStore.storage.getItem(m.progressStore.key);
  var enabled = m.enabled, muted = m.info.muted, best = m.info.best;
  var report = { ready: true, levels: [], checks: [], bounds: [m.flight.ceiling, m.flight.floor] };
  try {
    m.enabled = false;
    m.info.muted = true;
    m.info.progress = { version: 2, totalStars: 0, moonlight: 0, unlockedLevel: 1, levelStars: {}, unlockedSkins: previous.unlockedSkins };
    cc.sys.localStorage.removeItem(m.progressStore.key);
    m.returnHome(); m.openMap();
    report.checks.push({ id: 1, passed: /^map$/.test(m.info.screen) });
    m.openLevels(2);
    report.checks.push({ id: 2, passed: /^map$/.test(m.info.screen) });
    for (var chapter = 1; chapter <= 6; chapter++) {
      m.openLevels(chapter);
      for (var index = 1; index <= 8; index++) {
        m.startSelectedLevel(index); m.beginSelectedLevel();
        var f = m.flight, ticks = 0;
        while (/^playing$/.test(f.state) && ticks++ < 20000) {
          var next = f.pairs.find(function (p) { return p.x + Math.max(p.skyWidth, p.groundWidth) / 2 > 111; });
          var item = f.collectibles.find(function (i) { return !i.collected && i.x > 91 && i.x < 301; });
          var target = item ? item.y : next ? next.center : 356;
          if (f.y > target + 14 && f.velocity > 0) f.flap();
          f.tick();
        }
        m.refresh();
        report.levels.push({ chapter: chapter, index: index, id: f.levelId, completed: f.completed,
          stars: m.info.resultStars, collected: f.collected, target: f.targetCollectibles, ticks: ticks });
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
    report.checks.push({ id: 11, passed: /^reviveOffer$/.test(m.flight.state) });
    m.giveUpAfterDeath();
    report.checks.push({ id: 12, passed: /^result$/.test(m.flight.state) });
    m.retryCurrent();
    report.checks.push({ id: 13, passed: /^playing$/.test(m.flight.state) && m.flight.distance === 0 });
    m.startEndless();
    report.checks.push({ id: 14, passed: /^endless$/.test(m.flight.mode) && !m.currentLevel });
  } finally {
    if (raw === null) cc.sys.localStorage.removeItem(m.progressStore.key);
    else cc.sys.localStorage.setItem(m.progressStore.key, raw);
    m.info.progress = previous; m.info.muted = muted; m.info.best = best;
    m.save(); m.returnHome(); m.enabled = enabled;
    report.restored = true;
  }
  report.passed = report.levels.length === 48 && report.levels.every(function (r) { return r.completed && r.stars === 3 && r.collected === r.target; }) && report.checks.every(function (r) { return r.passed; });
  return report;
}
