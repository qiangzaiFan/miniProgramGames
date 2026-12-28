// Pass the output of node tools/check_wechat_progress.js to automation_evaluate.fnSource.
// Uses a separate storage key, never the player's save.
if (require.main === module) {
  const { replays } = require('../tests/fixtures/chapter-one-replays.json');
  const first = replays.find(r => r.levelId === 'chapter-1-level-1');
  process.stdout.write(checkWeChatProgress.toString().replace('FIRST_REPLAY', JSON.stringify(first.taps)));
}

function checkWeChatProgress() {
  var w=GameGlobal.__gameContextWindow, cc=w.cc, m;
  cc.director.getScene().walk(function(n){n._components.forEach(function(c){if(c.flight&&c.progressStore)m=c})});
  if(!m||!m.artworkReady||m.info.screen!=='home')return {ready:false};
  var original=m.progressStore, oldInfo=m.info, oldMetrics=m.metrics;
  var oldEnabled=m.enabled, key='moon-progress-test-isolated';
  var saved=original.storage.getItem(key);
  var store=new original.constructor(original.storage,key);
  var report={ready:true};
  try {
    m.enabled=false;m.music.stop();
    m.info=Object.assign({},oldInfo,{muted:true,best:Number.MAX_SAFE_INTEGER});
    m.metrics=new oldMetrics.constructor({getItem:function(){return null},setItem:function(){}});
    m.metrics.launch();
    m.progressStore=store;
    original.storage.setItem(key,JSON.stringify({version:2,totalStars:0,moonlight:0,unlockedLevel:1,levelStars:{},unlockedSkins:['default']}));
    m.info.progress=store.load();
    m.openLevels(1);m.startSelectedLevel(1);m.beginSelectedLevel();
    var f=m.flight,t=0;
    report.initialCountdown=f.state==='countdown'&&f.preparing&&f.distance===0;
    while(f.state==='countdown'&&t++<360)f.tick();
    var taps=FIRST_REPLAY;
    var i=0;
    for(t=0;f.state==='playing'&&t<20000;t++){
      if(taps[i]===t){m.playerFlap();i++}
      f.tick();
    }
    report.completed=f.completed;
    report.afterComplete=JSON.parse(JSON.stringify(m.info.progress));
    report.rawType=typeof original.storage.getItem(key);
    report.reloaded=new original.constructor(original.storage,key).load();
    m.nextLevel();
    report.nextLevel=m.currentLevel&&m.currentLevel.id;
    report.nextCountdown=f.state==='countdown'&&f.preparing&&f.distance===0;
    m.openLevels(1);
    report.mapStars=m.stage.labels.get('Level Stars').string;
    report.firstStars=m.stage.labels.get('Level Star 1').string;
    report.secondUnlocked=m.stage.nodes.get('Level Card 2').getComponent(cc.Button).interactable;
    report.thumbnails=m.stage.levelPreviews.length;
    m.startEndless();
    report.newEndlessSprites=m.stage.art.endlessHazards.length;
    report.passed=report.completed&&report.reloaded.totalStars===3&&report.reloaded.unlockedLevel===2&&report.secondUnlocked&&report.initialCountdown&&report.nextCountdown&&report.newEndlessSprites===6&&report.thumbnails===48;
    return report;
  } finally {
    m.progressStore=original;m.info=oldInfo;m.metrics=oldMetrics;
    m.returnHome();m.enabled=oldEnabled;
    if(saved!=null)original.storage.setItem(key,saved);
    else if(original.storage.removeItem)original.storage.removeItem(key);
    else cc.sys.localStorage.removeItem(key);
  }
}
