const assert = require('node:assert/strict');
const fs = require('node:fs');
const { performance } = require('node:perf_hooks');
const { Flight, HEIGHT } = require('../assets/scripts/Flight.ts');
const { LEVEL_CATALOG, calculateLevelStars } = require('../assets/scripts/LevelCatalog.ts');
const { fixturePath } = require('./record_chapter_one.cjs');
const levels = LEVEL_CATALOG.flatMap(c => c.levels);
const inputs = new Map(LEVEL_CATALOG.flatMap(c => require(fixturePath(c.id)).replays)
  .map(replay => [replay.levelId, new Set(replay.taps)]));
const report = { courses: [], actionFuzz: {}, errors: [] };
const start = performance.now();
try {
  // Different real screen boundaries and frame-rate schedules, including occasional 0.5 s stalls.
  for (const bounds of [[0, HEIGHT],[-76, HEIGHT+76],[-225,HEIGHT+225]]) {
    for (const schedule of [[1/60],[1/30],[1/120,1/30,1/60,.5]]) {
      for (const level of levels) {
        const f=new Flight();f.setBounds(...bounds);f.startLevel(level);
        // A single long frame may span multiple physics ticks. Deliver taps at
        // their recorded simulation tick, leaving advance() and its clamp intact.
        const taps = inputs.get(level.id), tick = f.tick.bind(f);
        assert.ok(taps, 'Missing recorded input for ' + level.id);
        f.tick = () => {
          if (taps.has(Math.round(f.elapsed * 120))) f.flap();
          tick();
        };
        let frames=0;
        while(f.state==='playing'&&frames<20000){f.advance(schedule[frames%schedule.length]);frames++;}
        assert.ok(f.completed,`${level.id} bounds=${bounds} schedule=${schedule}`);
        assert.equal(f.collected,f.targetCollectibles);
        assert.equal(f.score,level.course.length);
        assert.equal(calculateLevelStars(level,f),3);
        report.courses.push({id:level.id,bounds,schedule,frames,completed:f.completed,collected:f.collected});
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
fs.mkdirSync('output/acceptance', { recursive: true });
fs.writeFileSync('output/acceptance/logic-stress.json',JSON.stringify(report,null,2));
console.log(JSON.stringify({courses:report.courses.length,...report.actionFuzz,elapsed_ms:report.elapsed_ms,errors:report.errors},null,2));
if(!report.passed)process.exitCode=1;
