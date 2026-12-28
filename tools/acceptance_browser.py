"""Reproducible browser acceptance, fault injection, UI and performance checks.

Runs only against a loopback server. Screenshots capture the game canvas only.
Requires Python Playwright and a system Chrome installation.
"""
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread
import argparse
import json
import statistics
import time
import traceback
from fontTools.ttLib import TTFont

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / 'output/acceptance'
URL = 'http://127.0.0.1:8177/'
CHROME = r'C:\Program Files\Google\Chrome\Application\chrome.exe'
REPORT = {'cases': [], 'levels': [], 'layouts': [], 'performance': [], 'errors': [], 'external_requests': []}
REPLAYS = {
    replay['levelId']: replay['taps']
    for path in sorted((ROOT / 'tests/fixtures').glob('chapter-*-replays.json'))
    for replay in json.loads(path.read_text(encoding='utf-8'))['replays']
}
BOOT = """async () => {
  window.cc = await System.import('cc');
  cc.director.getScene().walk(n => { const m=n.getComponent('MoonFlight'); if(m) window.moon=m; });
  window.catalog = (await System.import('chunks:///_virtual/LevelCatalog.ts')).LEVEL_CATALOG;
  window.replayTaps = Object.fromEntries(Object.entries(%s).map(([id,taps])=>[id,new Set(taps)]));
}""" % json.dumps(REPLAYS)
FINISH = """() => {
const f=moon.flight,taps=replayTaps[f.levelId];
if (!taps) throw Error('Missing recorded input for '+f.levelId);
for(let i=0;f.state==='countdown'&&i<600;i++)f.tick();
let ticks=0;
while(f.state==='playing'&&ticks<20000){
  if(taps.has(ticks))moon.playerFlap();
  f.tick();ticks++;
}
moon.refresh(); return {id:f.levelId,state:f.state,completed:f.completed,ticks,
collected:f.collected,target:f.targetCollectibles,stars:moon.info.resultStars,
score:f.score,gates:moon.currentLevel.course.length,distance:f.distance,finish:f.finishDistance};
}"""


class Quiet(SimpleHTTPRequestHandler):
    def log_message(self, *_):
        pass


def case(id_, title, fn):
    try:
        detail = fn()
        REPORT['cases'].append({'id': id_, 'title': title, 'status': 'PASS', 'detail': detail})
    except Exception as error:
        REPORT['cases'].append({'id': id_, 'title': title, 'status': 'FAIL', 'error': str(error)})
        print(f'FAIL {id_}: {error}', flush=True)


def require(value, message='assertion failed'):
    assert value, message
    return value


def ready(page, navigate=True):
    if navigate:
        page.goto(URL, wait_until='domcontentloaded')
    page.wait_for_function('!!(window.System&&System.import)', timeout=30000)
    page.evaluate("async()=>{window.cc=await System.import('cc')}")
    page.wait_for_function('!!cc.director.getScene()', timeout=30000)
    page.evaluate(BOOT)
    page.wait_for_function('window.moon&&moon.artworkReady', timeout=30000)
    return page.evaluate('performance.now()')


def capture(page, name):
    page.wait_for_timeout(80)
    page.locator('canvas').screenshot(path=str(OUT / f'{name}.png'))


def click(page, name):
    pos = page.evaluate("""name=>{
      const p=moon.stage.node(name).getWorldPosition(),s=cc.view.getVisibleSize();
      return {x:p.x/s.width*innerWidth,y:innerHeight-p.y/s.height*innerHeight};
    }""", name)
    page.mouse.click(**pos)
    page.wait_for_timeout(70)


def functional(browser):
    observed_text = set()
    context = browser.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2, has_touch=True)
    page = context.new_page()
    page.on('pageerror', lambda e: REPORT['errors'].append(str(e)))
    page.on('request', lambda r: REPORT['external_requests'].append(r.url) if not r.url.startswith((URL, 'data:', 'blob:')) else None)
    ready_ms = ready(page)
    page.evaluate('moon.info.muted=true;moon.enabled=false;moon.music?.stop()')
    case('FUN-01', 'cold startup reaches home with a complete numeric progress', lambda: require(page.evaluate(
        "moon.artworkReady&&moon.info.startupProgress===1&&moon.info.screen==='home'&&!moon.stage.node('Startup').active")))
    capture(page, 'home')
    click(page, 'Start')
    case('FUN-27', 'primary action opens the first course directly', lambda: require(page.evaluate(
        "moon.info.screen==='run'&&moon.currentLevel.id==='chapter-1-level-1'&&moon.flight.preparing&&moon.flight.countdown===1.8")))
    page.evaluate('moon.returnHome()')
    click(page, 'Choose Chapter')
    case('FUN-02', 'physical click opens chapter map', lambda: require(page.evaluate("moon.info.screen==='map'")))
    click(page, 'Chapter Card 2')
    case('FUN-03', 'locked chapter cannot open by clicking', lambda: require(page.evaluate("moon.info.screen==='map'")))
    click(page, 'Chapter Card 1')
    case('FUN-04', 'chapter card opens the eight-level route', lambda: require(page.evaluate("moon.info.screen==='levels'&&moon.info.selectedChapter===1")))
    click(page, 'Level Card 2')
    case('FUN-05', 'locked level cannot start by clicking', lambda: require(page.evaluate("moon.info.screen==='levels'")))
    click(page, 'Level Card 1')
    case('FUN-06', 'level card opens the correct briefing', lambda: require(page.evaluate("moon.info.screen==='briefing'&&moon.currentLevel.id==='chapter-1-level-1'")))
    capture(page, 'briefing')
    click(page, 'Begin Level')
    case('FUN-07', 'begin button enters a 1.8-second preparation countdown', lambda: require(page.evaluate("moon.flight.state==='countdown'&&moon.flight.preparing&&moon.flight.mode==='level'")))
    page.evaluate('for(let i=0;i<216;i++)moon.flight.tick();moon.refresh()')
    # Real touchscreen and keyboard events through the Cocos input system.
    page.evaluate('moon.flight.pendingFlap=false')
    page.touchscreen.tap(150, 400)
    case('FUN-08', 'touch input queues an upward flap', lambda: require(page.evaluate('moon.flight.pendingFlap')))
    page.evaluate('moon.flight.pendingFlap=false')
    page.keyboard.press('Space')
    case('FUN-09', 'keyboard input queues an upward flap', lambda: require(page.evaluate('moon.flight.pendingFlap')))
    click(page, 'Pause')
    case('FUN-10', 'pause freezes physics for repeated advances', lambda: require(page.evaluate("""()=>{
      const f=moon.flight,b=[f.y,f.distance,f.elapsed];for(let i=0;i<120;i++)f.advance(1/60);
      return f.state==='paused'&&JSON.stringify(b)===JSON.stringify([f.y,f.distance,f.elapsed]);}""")))
    click(page, 'Sound')
    case('FUN-11', 'sound toggle updates stored preference', lambda: require(page.evaluate(
        "moon.info.muted===false&&JSON.parse(localStorage.getItem('change-wont-fly-v1')).muted===false")))
    click(page, 'Sound')
    capture(page, 'paused')
    click(page, 'Resume')
    case('FUN-12', 'resume starts a countdown and blocks early flight', lambda: require(page.evaluate("""()=>{
      const f=moon.flight,y=f.y;f.flap();f.advance(.5);return f.state==='countdown'&&f.y===y;
    }""")))
    page.evaluate('for(let i=0;i<360;i++)moon.flight.tick();moon.refresh()')
    page.evaluate('moon.hide()')
    case('FUN-13', 'background event pauses; foreground keeps a manual resume', lambda: require(page.evaluate("""()=>{
      const before=moon.flight.distance;moon.show();moon.update(1);
      return moon.visible&&moon.flight.state==='paused'&&moon.flight.distance===before;
    }""")))
    click(page, 'Return from Pause')
    case('FUN-14', 'return home resets the current run', lambda: require(page.evaluate("moon.info.screen==='home'&&moon.flight.state==='ready'&&!moon.currentLevel")))
    # Full-course simulation uses the actual controller, natural ticks and collision.
    # No shortened distance, invincibility or forced completion is used.
    for chapter in range(1, 7):
        page.evaluate('(c)=>moon.openLevels(c)', chapter)
        for level in range(1, 9):
            page.evaluate('(n)=>{moon.startSelectedLevel(n);moon.beginSelectedLevel()}', level)
            outcome = page.evaluate(FINISH)
            observed_text.update(page.evaluate("Array.from(moon.stage.labels.values(),l=>l.string).join('')"))
            REPORT['levels'].append(outcome)
            require(outcome['id'] == f'chapter-{chapter}-level-{level}', str(outcome))
            require(outcome['completed'] and outcome['stars'] == 3 and outcome['collected'] == outcome['target'] > 0
                    and outcome['score'] == outcome['gates'], str(outcome))
            if level == 8:
                capture(page, f'chapter-{chapter}-result')
                page.evaluate('moon.nextLevel()')
                require(page.evaluate('moon.info.screen') == 'levels')
                require(page.evaluate('moon.info.selectedChapter') == min(6, chapter + 1))
    case('FUN-15', 'all 48 controller-driven levels naturally complete at three stars', lambda: {'completed': len(REPORT['levels']), 'stars': page.evaluate('moon.info.progress.totalStars')})
    case('FUN-16', 'chapter transitions and the final chapter return correctly', lambda: require(page.evaluate("moon.info.selectedChapter===6&&moon.info.screen==='levels'")))
    case('FUN-17', 'all results persist with 144 stars and final sentinel 49', lambda: require(page.evaluate(
        "moon.info.progress.totalStars===144&&moon.info.progress.unlockedLevel===49&&Object.keys(moon.info.progress.levelStars).length===48")))
    case('FUN-26', 'Creator-compiled save normalization keeps valid string skins', lambda: require(page.evaluate(
        "JSON.stringify(moon.info.progress.unlockedSkins)==='[\"default\"]'")))
    # Exercise real next-level button away from chapter boundary.
    page.evaluate('moon.openLevels(1);moon.startSelectedLevel(1);moon.beginSelectedLevel()')
    page.evaluate(FINISH)
    click(page, 'Next Level')
    case('FUN-18', 'next-level button starts the next course', lambda: require(page.evaluate("moon.flight.state==='countdown'&&moon.currentLevel.id==='chapter-1-level-2'")))
    page.evaluate("for(let i=0;i<360;i++)moon.flight.tick();moon.flight.y=moon.flight.floor;for(let i=0;i<120;i++)moon.flight.tick();moon.refresh()")
    case('FUN-19', 'visible boundary collision opens a revive offer', lambda: require(page.evaluate("moon.flight.state==='reviveOffer'")))
    case('FUN-20', 'unconfigured advertising stays hidden and retry is free', lambda: require(page.evaluate(
        "moon.flight.state==='reviveOffer'&&!moon.flight.revived&&!moon.info.adPending&&!moon.stage.node('Revive Button').activeInHierarchy&&moon.stage.node('Quick Retry').activeInHierarchy")))
    capture(page, 'ad-unavailable')
    click(page, 'Quick Retry')
    case('FUN-28', 'free retry starts the same level in one tap', lambda: require(page.evaluate(
        "moon.currentLevel.id==='chapter-1-level-2'&&moon.flight.preparing&&moon.flight.countdown===1.8&&moon.flight.distance===0&&!moon.flight.revived")))
    page.evaluate("for(let i=0;i<216;i++)moon.flight.tick();moon.flight.y=moon.flight.floor;for(let i=0;i<60;i++)moon.flight.tick();moon.refresh()")
    click(page, 'Give Up Button')
    case('FUN-21', 'give-up opens the failed result', lambda: require(page.evaluate("moon.flight.state==='result'&&!moon.flight.completed")))
    click(page, 'Retry')
    case('FUN-22', 'retry resets distance and revive state', lambda: require(page.evaluate("moon.flight.state==='countdown'&&moon.flight.distance===0&&moon.flight.preparing&&!moon.flight.revived")))
    saved = page.evaluate('JSON.stringify(moon.info.progress)')
    page.evaluate('moon.openMap()')
    click(page, 'Endless')
    case('FUN-23', 'endless has its own mode and does not change chapter progress', lambda: require(page.evaluate(
        '(saved)=>moon.flight.mode==="endless"&&!moon.currentLevel&&JSON.stringify(moon.info.progress)===saved', saved)))
    page.evaluate('moon.returnHome()')
    click(page, 'Home Endless')
    case('FUN-29', 'home opens endless flight directly', lambda: require(page.evaluate(
        "moon.flight.state==='playing'&&moon.flight.mode==='endless'&&!moon.currentLevel")))
    page.evaluate("moon.flight.y=moon.flight.floor;for(let i=0;i<60;i++)moon.flight.tick();moon.refresh()")
    case('FUN-30', 'endless failure offers free retry without an ad slot', lambda: require(page.evaluate(
        "moon.flight.state==='reviveOffer'&&!moon.stage.node('Revive Button').activeInHierarchy&&moon.stage.node('Quick Retry').activeInHierarchy")))
    click(page, 'Quick Retry')
    case('FUN-31', 'endless retry starts clean in one tap', lambda: require(page.evaluate(
        "moon.flight.state==='playing'&&moon.flight.mode==='endless'&&moon.flight.distance===0&&moon.flight.score===0&&!moon.flight.revived")))
    page.evaluate('moon.returnHome()')
    # Bounds are based on actual UITransform world boxes, not guessed coordinates.
    for width, height, dpr in [(320,568,1),(390,844,2),(430,932,3),(768,1024,2),(844,390,1)]:
        layout_context = browser.new_context(viewport={'width':width,'height':height},device_scale_factor=dpr)
        lp = layout_context.new_page()
        ready(lp)
        lp.evaluate('moon.enabled=false;moon.info.muted=true')
        checks = []
        for screen in ['home','map','levels','briefing','run','paused','reviveOffer','result']:
            lp.evaluate("""s=>{moon.returnHome();if(s==='map')moon.openMap();
              if(s==='levels')moon.openLevels(1);
              if(['briefing','run','paused','reviveOffer','result'].includes(s)){moon.openLevels(1);moon.startSelectedLevel(1)}
              if(['run','paused','reviveOffer','result'].includes(s)){
                moon.beginSelectedLevel();for(let i=0;i<216;i++)moon.flight.tick();
              }
              if(s==='paused')moon.pauseFlight();
              if(s==='result'||s==='reviveOffer'){
                moon.flight.y=moon.flight.floor;for(let i=0;i<120;i++)moon.flight.tick();
                if(s==='result')moon.giveUpAfterDeath();
              }
              moon.layout();moon.refresh();}""", screen)
            bounds = lp.evaluate("""()=>{const v=cc.view.getVisibleSize();const bad=[];let count=0;
              for(const [name,n]of moon.stage.nodes){const b=n.getComponent(cc.Button);if(!b||!n.activeInHierarchy)continue;
                count++;const r=n.getComponent(cc.UITransform).getBoundingBoxToWorld();
                if(r.x<-.6||r.y<-.6||r.xMax>v.width+.6||r.yMax>v.height+.6)bad.push({name,x:r.x,y:r.y,w:r.width,h:r.height,visible:v});}
              return{screen:moon.info.screen,count,bad};}""")
            checks.append({'screen':screen,**bounds})
            if screen == 'map': capture(lp,f'map-{width}x{height}-dpr{dpr}')
        REPORT['layouts'].append({'width':width,'height':height,'dpr':dpr,'checks':checks})
        layout_context.close()
    case('UI-01', 'active button bounds remain visible at five viewport/DPR combinations', lambda: require(
        not [(x['width'],c) for x in REPORT['layouts'] for c in x['checks'] if c['bad']],
        str([(x['width'],c) for x in REPORT['layouts'] for c in x['checks'] if c['bad']])))
    # Perceived contrast over opaque button fills. Does not claim whole-screen WCAG conformance.
    def contrast(a,b):
        def lum(h):
            v=[int(h[i:i+2],16)/255 for i in (1,3,5)]
            return sum(w*(x/12.92 if x<=.04045 else ((x+.055)/1.055)**2.4) for w,x in zip((.2126,.7152,.0722),v))
        x,y=sorted((lum(a),lum(b)))
        return round((y+.05)/(x+.05),2)
    ratios={name:contrast(*colors) for name,colors in {
        'primary':('#E8BE77','#27354A'),'secondary':('#40516C','#FFF3D5'),'disabled':('#D9DCE5','#494E62'),
        'chapter':('#F3EBD9','#27354A'),**{f'level-{i+1}':(c,'#27354A') for i,c in enumerate(
            ['#d6b47c','#81bdb0','#a9c7e6','#edc487','#df9dad','#efd88c'])}}.items()}
    case('UI-02', 'button text uses at least 4.5:1 opaque-fill contrast', lambda: require(min(ratios.values())>=4.5,str(ratios)) and ratios)
    font=TTFont(ROOT/'assets/fonts/NotoSansSC-MoonUI.ttf')
    cmap=font.getBestCmap()
    missing=sorted(c for c in observed_text if not c.isspace() and ord(c) not in cmap)
    case('UI-03', 'bundled font covers all labels observed across 48 courses',lambda:require(
        not missing,str(missing)) and {'observed_characters':len(observed_text),'missing':missing})
    font.close()
    page.reload()
    ready(page,False)
    page.evaluate('moon.enabled=false;moon.music?.stop()')
    case('FUN-24', 'reload retains all stars, final unlock and mute preference', lambda: require(page.evaluate(
        "moon.info.progress.totalStars===144&&moon.info.progress.unlockedLevel===49&&moon.info.muted")))
    # Heap is sampled after collection, on the same scene, after warm-up.
    cdp=context.new_cdp_session(page)
    def snapshot():
        cdp.send('HeapProfiler.collectGarbage')
        heap=cdp.send('Runtime.getHeapUsage')
        counts=page.evaluate("""()=>{let nodes=0;cc.director.getScene().walk(()=>nodes++);
          return{nodes,stageNodes:moon.stage.nodes.size,pairViews:moon.stage.pairs.length,
          pooledPhysics:moon.flight.pool.length,assetCount:cc.assetManager.assets.count};}""")
        return {**heap,**counts}
    def cycles(n):
        return page.evaluate("""n=>{moon.info.muted=true;let completed=0;
          const finish=%s;
          for(let i=0;i<n;i++){moon.startLevel(catalog[i%%6].levels[i%%8]);
            if(finish().completed)completed++;moon.returnHome();}
          return completed;}""" % FINISH,n)
    cycles(24)
    before=snapshot()
    completed=cycles(200)
    after=snapshot()
    REPORT['stability']={'completed_cycles':completed,'before':before,'after':after,
        'js_heap_delta_bytes':after['usedSize']-before['usedSize']}
    case('STA-01', '200 full-course restart cycles complete without scene node growth', lambda: require(
        completed==200 and after['nodes']==before['nodes'] and after['stageNodes']==before['stageNodes'],str(REPORT['stability'])))
    case('STA-02', 'collected JS heap grows by less than 5 MiB after 200 cycles',lambda:require(
        after['usedSize']-before['usedSize']<5*1024*1024,str(REPORT['stability'])))
    case('FUN-25', 'normal session emits no uncaught JavaScript exception',lambda:require(not REPORT['errors'],str(REPORT['errors'])))
    REPORT['functional_ready_ms']=ready_ms
    context.close()


def degraded(browser):
    # Art bundle failure must keep controls locked, present a recovery hint and never show 100%.
    context=browser.new_context(viewport={'width':390,'height':844})
    page=context.new_page()
    page.route('**/assets/storybook/**',lambda r:r.abort('failed'))
    page.goto(URL)
    page.wait_for_function('!!(window.System&&System.import)',timeout=30000)
    page.evaluate("async()=>{window.cc=await System.import('cc')}")
    page.wait_for_function('!!cc.director.getScene()',timeout=30000)
    page.evaluate(BOOT)
    page.wait_for_function("moon.stage.node('Startup Error').getComponent(cc.Label).string.length>0",timeout=30000)
    detail=page.evaluate("""()=>({ready:moon.artworkReady,progress:moon.info.startupProgress,
      hint:moon.stage.node('Startup Error').getComponent(cc.Label).string,
      startActive:moon.stage.node('Start').activeInHierarchy})""")
    capture(page,'asset-failure')
    case('ERR-01','art bundle failure gives a hint and does not expose a false ready state',lambda:require(
        not detail['ready'] and detail['progress']<1 and not detail['startActive'],str(detail)) and detail)
    context.close()
    context=browser.new_context(viewport={'width':390,'height':844})
    context.add_init_script("""Storage.prototype.getItem=function(){throw Error('storage denied')};
      Storage.prototype.setItem=function(){throw Error('storage quota')};""")
    page=context.new_page()
    ready(page)
    page.evaluate('moon.enabled=false;moon.info.muted=true;moon.openLevels(1);moon.startSelectedLevel(1);moon.beginSelectedLevel()')
    outcome=page.evaluate(FINISH)
    case('ERR-02','denied storage allows startup and full-course completion in the current session',lambda:require(outcome['completed'],str(outcome)))
    context.close()
    context=browser.new_context(viewport={'width':390,'height':844})
    page=context.new_page()
    ready(page)
    normalized=page.evaluate("""async()=>{
      const {ProgressStore}=await System.import('chunks:///_virtual/ProgressStore.ts');
      const store=new ProgressStore({getItem:()=>JSON.stringify({moonlight:'1e309',unlockedLevel:9999,
        levelStars:{fake:3,'chapter-1-level-1':2.9},unlockedSkins:['default','default',null,'<img>']}),setItem(){}});
      return store.load();}""")
    case('ERR-03','Creator-compiled store bounds corrupted values and filters invalid IDs/skins',lambda:require(
        normalized['moonlight']==0 and normalized['unlockedLevel']==49 and normalized['totalStars']==2 and
        normalized['unlockedSkins']==['default'] and list(normalized['levelStars'])==['chapter-1-level-1'],str(normalized)))
    context.close()


def percentile(values, p):
    values=sorted(values)
    return round(values[min(len(values)-1,int((len(values)-1)*p))],2) if values else None


def performance(browser, duration):
    # Budgets set before measurements; desktop browser emulation is not mobile certification.
    REPORT['performance_budgets']={'desktop_avg_fps_min':50,'desktop_p95_frame_ms_max':33.4,
        'cpu4_avg_fps_min':30,'cold_ready_ms_max':20000,'post_gc_heap_growth_mib_max':5}
    for name,width,height,dpr,cpu,network in [
        ('desktop',390,844,1,1,False),('mobile-dpr3',430,932,3,1,False),
        ('cpu4-network4mbps',390,844,2,4,True)]:
        context=browser.new_context(viewport={'width':width,'height':height},device_scale_factor=dpr)
        page=context.new_page()
        cdp=context.new_cdp_session(page)
        cdp.send('Network.enable')
        if cpu>1: cdp.send('Emulation.setCPUThrottlingRate',{'rate':cpu})
        if network: cdp.send('Network.emulateNetworkConditions',{'offline':False,'latency':100,
            'downloadThroughput':500000,'uploadThroughput':125000,'connectionType':'cellular4g'})
        page.add_init_script("""window.__longTasks=[];new PerformanceObserver(l=>{
          for(const e of l.getEntries())window.__longTasks.push({start:e.startTime,duration:e.duration});
        }).observe({entryTypes:['longtask']});""")
        cold=[];warm=[]
        for _ in range(3):
            cdp.send('Network.clearBrowserCache')
            cdp.send('Network.setCacheDisabled',{'cacheDisabled':True})
            cold.append(round(ready(page),2))
        cdp.send('Network.setCacheDisabled',{'cacheDisabled':False})
        for _ in range(3): warm.append(round(ready(page),2))
        page.evaluate("""()=>{moon.info.muted=true;moon.music?.stop();moon.startEndless();
          window.__runRestarts=0;window.__runComplete=0;
          window.__pilot=()=>{const f=moon.flight;if(f.state==='playing'){const next=f.pairs.find(p=>!p.scored);if(next&&f.y>next.center+25&&f.velocity>0)f.flap();}
            else if(f.state==='result'||f.state==='reviveOffer'){
              if(f.completed)__runComplete++;__runRestarts++;moon.startEndless();
            }};cc.director.on(cc.Director.EVENT_BEFORE_UPDATE,__pilot);
        }""")
        page.wait_for_timeout(1000)
        sample=page.evaluate("""duration=>new Promise(resolve=>{const frames=[];const begin=performance.now();let prev=begin;
          function sample(now){frames.push(now-prev);prev=now;if(now-begin<duration){requestAnimationFrame(sample);return;}
            const gl=document.querySelector('canvas').getContext('webgl2')||document.querySelector('canvas').getContext('webgl');
            const ext=gl?.getExtension('WEBGL_debug_renderer_info');
            resolve({frames,elapsed:now-begin,longTasks:__longTasks.filter(t=>t.start>=begin),
              restarts:__runRestarts,completed:__runComplete,state:moon.flight.state,distance:moon.flight.distance,
              renderer:ext?gl.getParameter(ext.UNMASKED_RENDERER_WEBGL):'unavailable',
              resources:performance.getEntriesByType('resource').map(r=>({name:new URL(r.name).pathname,
                bytes:r.transferSize,encoded:r.encodedBodySize,duration:r.duration})),
              heap:performance.memory?{used:performance.memory.usedJSHeapSize,total:performance.memory.totalJSHeapSize}:null});
          }requestAnimationFrame(sample);})""",duration*1000)
        frame_times=sample.pop('frames')
        result={'scenario':name,'mode':'endless','viewport':[width,height],'dpr':dpr,'cpu_slowdown':cpu,
            'network':{'download_mbps':4,'rtt_ms':100} if network else 'loopback',
            'cold_ready_ms':cold,'warm_ready_ms':warm,'cold_median_ms':round(statistics.median(cold),2),
            'warm_median_ms':round(statistics.median(warm),2),'frames':len(frame_times),
            'avg_fps':round(len(frame_times)/(sample['elapsed']/1000),2),
            'p50_frame_ms':percentile(frame_times,.5),'p95_frame_ms':percentile(frame_times,.95),
            'p99_frame_ms':percentile(frame_times,.99),'max_frame_ms':round(max(frame_times),2),
            'frames_over_50ms':sum(x>50 for x in frame_times),'frames_over_100ms':sum(x>100 for x in frame_times),**sample}
        REPORT['performance'].append(result)
        case('PERF-'+name,'real rendering performance meets the declared browser budget',lambda:require(
            result['avg_fps']>=(30 if cpu>1 else 50) and max(cold)<REPORT['performance_budgets']['cold_ready_ms_max'] and
            (cpu>1 or result['p95_frame_ms']<=33.4),str({k:v for k,v in result.items() if k not in ('resources','longTasks')})))
        print(f"PERF {name}: {result['avg_fps']} FPS, p95 {result['p95_frame_ms']} ms, cold {cold}",flush=True)
        context.close()


def main():
    global OUT
    args=argparse.ArgumentParser()
    args.add_argument('--out',type=Path,default=OUT)
    args.add_argument('--duration',type=int,default=15)
    args.add_argument('--functional-only',action='store_true')
    parsed=args.parse_args()
    OUT=parsed.out
    OUT.mkdir(parents=True,exist_ok=True)
    server=ThreadingHTTPServer(('127.0.0.1',8177),partial(Quiet,directory=str(ROOT/'build/web-mobile')))
    Thread(target=server.serve_forever,daemon=True).start()
    start=time.monotonic()
    try:
        with sync_playwright() as p:
            browser=p.chromium.launch(executable_path=CHROME,headless=True,args=['--no-sandbox','--autoplay-policy=no-user-gesture-required'])
            REPORT['browser_version']=browser.version
            functional(browser)
            degraded(browser)
            if not parsed.functional_only: performance(browser,parsed.duration)
            browser.close()
    except Exception:
        REPORT['fatal_error']=traceback.format_exc()
        print(REPORT['fatal_error'],flush=True)
    finally:
        server.shutdown()
        REPORT['elapsed_seconds']=round(time.monotonic()-start,2)
        REPORT['passed']=sum(c['status']=='PASS' for c in REPORT['cases'])
        REPORT['failed']=sum(c['status']=='FAIL' for c in REPORT['cases'])
        REPORT['external_requests']=sorted(set(REPORT['external_requests']))
        (OUT/'browser-report.json').write_text(json.dumps(REPORT,indent=2,ensure_ascii=False),encoding='utf-8')
        print(json.dumps({k:REPORT.get(k) for k in ('passed','failed','elapsed_seconds','fatal_error')},ensure_ascii=True),flush=True)
    if REPORT.get('fatal_error') or REPORT['failed']:raise SystemExit(1)


if __name__=='__main__':main()
