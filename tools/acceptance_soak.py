"""At least two minutes and five full courses of Cocos rendering and physics."""
from functools import partial
from http.server import ThreadingHTTPServer
from threading import Thread
import json
from acceptance_browser import ROOT, OUT, CHROME, Quiet, BOOT
from playwright.sync_api import sync_playwright

OUT.mkdir(parents=True,exist_ok=True)
server=ThreadingHTTPServer(('127.0.0.1',8178),partial(Quiet,directory=str(ROOT/'build/web-mobile')))
Thread(target=server.serve_forever,daemon=True).start()
report={'duration_target_seconds':120,'errors':[],'samples':[]}
try:
    with sync_playwright() as p:
        browser=p.chromium.launch(executable_path=CHROME,headless=True,args=['--no-sandbox'])
        page=browser.new_page(viewport={'width':390,'height':844},device_scale_factor=2)
        page.on('pageerror',lambda e:report['errors'].append(str(e)))
        page.goto('http://127.0.0.1:8178/')
        page.wait_for_function('!!(window.System&&System.import)')
        page.evaluate("async()=>{window.cc=await System.import('cc')}")
        page.wait_for_function('!!cc.director.getScene()')
        page.evaluate(BOOT)
        page.wait_for_function('moon.artworkReady')
        seconds=page.evaluate("""()=>{
          moon.info.muted=true;moon.music?.stop();
          const courses=catalog.map(c=>c.levels[0]);
          // Cocos may advance multiple fixed steps during a frame. Queue each
          // recorded click on its own step without changing the frame clock.
          const tick=moon.flight.tick.bind(moon.flight);
          moon.flight.tick=()=>{
            const f=moon.flight;
            if(f.state==='playing'&&replayTaps[f.levelId].has(Math.round(f.elapsed*120)))moon.playerFlap();
            tick();
          };
          moon.startLevel(courses[0]);
          window.metrics={frames:0,last:performance.now(),started:performance.now(),slow50:0,max:0,completed:0,deaths:0,index:0};
          window.autopilot=()=>{const f=moon.flight,m=metrics,now=performance.now(),delta=now-m.last;
            m.last=now;m.frames++;if(delta>50)m.slow50++;m.max=Math.max(m.max,delta);
            if(f.state==='result'||f.state==='reviveOffer'){
              if(f.completed&&f.collected===f.targetCollectibles&&moon.info.resultStars===3)m.completed++;
              else m.deaths++;
              m.index++;
              moon.startLevel(courses[m.index%courses.length]);}
          };cc.director.on(cc.Director.EVENT_BEFORE_UPDATE,autopilot);
          const fiveRuns=courses.slice(0,5).reduce((t,l)=>t+1.8+l.finishDistance/l.speed,0);
          return Math.max(120,Math.ceil(fiveRuns)+10);
        }""")
        report['duration_target_seconds']=seconds
        for i,t in enumerate(range(0,seconds,20)):
            page.wait_for_timeout(min(20,seconds-t)*1000)
            sample=page.evaluate("""()=>({...metrics,elapsed:performance.now()-metrics.started,
              chapter:moon.currentLevel.chapter,state:moon.flight.state,distance:moon.flight.distance,
              nodes:moon.stage.nodes.size,pairViews:moon.stage.pairs.length})""")
            report['samples'].append(sample)
            if i in (0,2,4):page.locator('canvas').screenshot(path=str(OUT/f'soak-chapter-{sample["chapter"]}.png'))
            print(json.dumps(sample),flush=True)
        last=report['samples'][-1]
        report['average_fps']=round(last['frames']/(last['elapsed']/1000),2)
        report['passed']=not report['errors'] and last['completed']>=5 and last['deaths']==0 and report['average_fps']>=50
        report['final']=last
        browser.close()
finally:
    server.shutdown()
    (OUT/'soak-report.json').write_text(json.dumps(report,indent=2),encoding='utf-8')
if not report.get('passed'):raise SystemExit(1)
