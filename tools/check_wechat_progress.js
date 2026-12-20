// Execute with official automation_evaluate. Uses a separate storage key, never the player's save.
function checkWeChatProgress() {
  var w=GameGlobal.__gameContextWindow, cc=w.cc, m;
  cc.director.getScene().walk(function(n){n._components.forEach(function(c){if(c.flight&&c.progressStore)m=c})});
  if(!m||!m.artworkReady)return {ready:false};
  var original=m.progressStore, oldProgress=m.info.progress, oldBest=m.info.best, oldMuted=m.info.muted;
  var oldEnabled=m.enabled, oldSaved=m.info.progressSaved, key='moon-progress-test-isolated';
  var store=new original.constructor(original.storage,key);
  var report={ready:true};
  try {
    m.enabled=false;m.info.muted=true;m.music.stop();m.info.best=Number.MAX_SAFE_INTEGER;
    m.progressStore=store;
    original.storage.setItem(key,JSON.stringify({version:2,totalStars:0,moonlight:0,unlockedLevel:1,levelStars:{},unlockedSkins:['default']}));
    m.info.progress=store.load();
    m.openLevels(1);m.startSelectedLevel(1);m.beginSelectedLevel();
    var f=m.flight,t=0;
    report.initialCountdown=f.state==='countdown'&&f.preparing&&f.distance===0;
    while(f.state==='countdown'&&t++<360)f.tick();
    t=0;
    while(f.state==='playing'&&t++<20000){
      var next=f.pairs.find(function(p){return p.x+Math.max(p.skyWidth,p.groundWidth)/2>111});
      var item=f.collectibles.find(function(i){return !i.collected&&i.x>91&&i.x<301});
      var target=item?item.y:next?next.center:356;
      if(f.y>target+14&&f.velocity>0)f.flap();f.tick();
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
    original.storage.removeItem&&original.storage.removeItem(key);
    m.progressStore=original;m.info.progress=oldProgress;m.info.best=oldBest;m.info.muted=oldMuted;
    m.info.progressSaved=oldSaved;
    m.returnHome();m.enabled=oldEnabled;
  }
}
