const assert = require('node:assert/strict');
const fs = require('node:fs');
const { performance } = require('node:perf_hooks');
const { Flight, HEIGHT } = require('../assets/scripts/Flight.ts');
const { LEVEL_CATALOG } = require('../assets/scripts/LevelCatalog.ts');
const levels = LEVEL_CATALOG.flatMap(c => c.levels);
const report = { courses: [], actionFuzz: {}, errors: [] };
const start = performance.now();
function pilot(f) {
  const next=f.pairs.find(p=>p.x+Math.max(p.skyWidth,p.groundWidth)/2>111);
  const item=f.collectibles.find(i=>!i.collected&&i.x>91&&i.x<301);
  if(f.y>(item?item.y:next?.center??356)+14&&f.velocity>0) f.flap();
}
try {
  // Different real screen boundaries and frame-rate schedules, including occasional 0.5 s stalls.
  for (const bounds of [[0, HEIGHT],[-76, HEIGHT+76],[-225,HEIGHT+225]]) {
    for (const schedule of [[1/60],[1/30],[1/120,1/30,1/60,.5]]) {
      for (const level of levels) {
        const f=new Flight();f.setBounds(...bounds);f.startLevel(level);
        let frames=0;
        while(f.state==='playing'&&frames<20000){pilot(f);f.advance(schedule[frames%schedule.length]);frames++;}
        assert.ok(f.completed,`${level.id} bounds=${bounds} schedule=${schedule}`);
        assert.equal(f.collected,f.targetCollectibles);
        report.courses.push({id:level.id,bounds,schedule,frames,completed:f.completed});
      }
    }
  }
  let randomState=991,actions=0;
  const random=()=>((randomState=(Math.imul(randomState,1664525)+1013904223)>>>0)/4294967296);
  for(let session=0;session<200;session++){
    let completed=0,results=0;
    const f=new Flight(e=>{if(e==='complete')completed++;if(e==='result')results++;});
    f.startLevel(levels[session%48]);
    for(let i=0;i<1000;i++){
      const a=random();actions++;
      if(a<.10)f.pause();else if(a<.20)f.resume();else if(a<.24)f.revive();
      else if(a<.28)f.continueAfterDeath();else if(a<.60)f.flap();
      f.advance([1/120,1/60,1/30,.5,0,-1][Math.floor(random()*6)]);
      assert.ok(Number.isFinite(f.y)&&Number.isFinite(f.distance)&&Number.isFinite(f.velocity));
      assert.ok(f.score>=0&&Number.isInteger(f.score));
      assert.ok(completed<=1&&results<=1,'terminal event must not repeat');
      assert.ok(f.pairs.length+f.pool.length<=5,'physics objects must remain bounded');
    }
  }
  report.actionFuzz={seed:991,sessions:200,actions};
}catch(error){report.errors.push(error.stack);}
report.elapsed_ms=+(performance.now()-start).toFixed(2);
report.passed=report.errors.length===0;
fs.writeFileSync('output/acceptance/logic-stress.json',JSON.stringify(report,null,2));
console.log(JSON.stringify({courses:report.courses.length,...report.actionFuzz,elapsed_ms:report.elapsed_ms,errors:report.errors},null,2));
if(!report.passed)process.exitCode=1;
