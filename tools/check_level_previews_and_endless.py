"""Canvas-only checks for level previews and rewarded endless continuation.

Video completion uses a mock wx SDK through the actual RewardedAdService.
It never simulates a reward in production or claims real ad availability.
"""
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread
import hashlib
import json
import os
from fontTools.ttLib import TTFont
from PIL import Image
import numpy as np
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
OUT = Path(os.environ.get('GAME_CHECK_OUTPUT', str(ROOT/'output/level-previews')))
CHROME = r'C:\Program Files\Google\Chrome\Application\chrome.exe'
REPORT = {'cases': [],'errors': [],'screens': []}


class Quiet(SimpleHTTPRequestHandler):
    def log_message(self,*_): pass


def check(id_,condition,detail=None):
    REPORT['cases'].append({'id':id_,'passed':bool(condition),'detail':detail})
    assert condition, f'{id_}: {detail}'


def capture(page,name):
    page.wait_for_timeout(100)
    page.locator('canvas').screenshot(path=str(OUT/f'{name}.png'))
    REPORT['screens'].append(name)


def click(page,name):
    position=page.evaluate("""name=>{const p=moon.stage.node(name).getWorldPosition(),s=cc.view.getVisibleSize();
      return {x:p.x/s.width*innerWidth,y:innerHeight-p.y/s.height*innerHeight};}""",name)
    page.mouse.click(**position)
    page.wait_for_timeout(80)


def crash(page):
    page.evaluate("moon.flight.y=moon.flight.floor;moon.flight.invincibleTime=0;for(let i=0;i<60;i++)moon.flight.tick();moon.refresh()")


def main():
    OUT.mkdir(parents=True,exist_ok=True)
    chapters=[json.loads((ROOT/f'tests/fixtures/chapter-{name}-replays.json').read_text(encoding='utf-8'))
              for name in ('one','two','three','four','five','six')]
    replays=[replay for chapter in chapters for replay in chapter['replays']]
    check('REPLAYS-01',[r['levelId'] for r in replays]==[
        f'chapter-{c}-level-{n}' for c in range(1,7) for n in range(1,9)])
    manifest=json.loads((ROOT/'output/level-previews/manifest.json').read_text(encoding='utf-8'))
    atlas=Image.open(ROOT/'assets/storybook/level-previews.png')
    hashes=[]
    for entry in manifest['entries']:
        x,y,w,h=entry['rect']
        tile=atlas.crop((x,y,x+w,y+h))
        hashes.append(hashlib.sha256(tile.tobytes()).hexdigest())
        assert hashes[-1]==entry['pixels_sha256']
        assert tile.getpixel((0,0))[3]==0
    check('ART-01',len(hashes)==48 and len(set(hashes))==48,{'entries':len(hashes),'unique':len(set(hashes))})
    art=json.loads((ROOT/'output/imagegen/endless-assets.json').read_text(encoding='utf-8'))
    for i,entry in enumerate(art['sprites'],1):
        sprite=Image.open(ROOT/f'assets/storybook/endless-{i}.png').convert('RGBA')
        pixels=np.asarray(sprite)
        magenta=(pixels[:,:,0]>150)&(pixels[:,:,2]>150)&(pixels[:,:,1]<100)&(pixels[:,:,3]>60)
        srcw,srch=entry['source_size']
        check(f'ART-SPRITE-{i}',not magenta.any() and abs(sprite.height/sprite.width-srch/srcw)<.006,
              {'size':sprite.size,'magenta_pixels':int(magenta.sum()),'proportional':True})
    server=ThreadingHTTPServer(('127.0.0.1',8179),partial(Quiet,directory=str(ROOT/'build/web-mobile')))
    Thread(target=server.serve_forever,daemon=True).start()
    try:
        with sync_playwright() as p:
            browser=p.chromium.launch(executable_path=CHROME,headless=True,args=['--no-sandbox'])
            page=browser.new_page(viewport={'width':390,'height':844},device_scale_factor=2)
            page.on('pageerror',lambda error:REPORT['errors'].append(str(error)))
            page.add_init_script("""if(!localStorage.getItem('change-wont-fly-v1'))
              localStorage.setItem('change-wont-fly-v1',JSON.stringify({best:42,muted:true}));""")
            page.goto('http://127.0.0.1:8179/')
            page.wait_for_function('!!(window.System&&System.import)')
            page.evaluate("async()=>{window.cc=await System.import('cc')}")
            page.wait_for_function('!!cc.director.getScene()')
            page.evaluate("""()=>{cc.director.getScene().walk(n=>{const m=n.getComponent('MoonFlight');if(m)window.moon=m})}""")
            page.wait_for_function('moon&&moon.artworkReady',timeout=30000)
            page.evaluate('moon.enabled=false;moon.info.muted=true;moon.music?.stop()')
            check('HOME-01',page.evaluate("moon.info.best===0 && moon.info.legacyBest===42 && !!moon.grazeSound && !!moon.perfectSound && !!moon.collectSound"))
            capture(page,'home')
            click(page,'Start')
            check('HOME-02',page.evaluate("moon.flight.preparing && moon.flight.levelId==='chapter-1-level-1'"))
            page.mouse.click(150,540)
            page.evaluate("for(let i=0;i<110;i++)moon.update(1/60)")
            check('INPUT-01',page.evaluate("moon.stage.node('Tap Cue').activeInHierarchy&&!moon.metrics.snapshot().summary.firstRunTap"))
            capture(page,'first-input')
            page.mouse.click(150,540)
            page.evaluate("moon.update(1/60)")
            check('INPUT-02',page.evaluate("!moon.stage.node('Tap Cue').activeInHierarchy&&moon.metrics.snapshot().summary.firstRunTap"))
            crash(page)
            check('RETRY-01',page.evaluate("!moon.stage.node('Revive Button').activeInHierarchy&&moon.stage.node('Quick Retry').activeInHierarchy"))
            capture(page,'first-failure')
            click(page,'Quick Retry')
            check('RETRY-02',page.evaluate("moon.flight.preparing&&moon.metrics.snapshot().summary.retryWithin10s"))
            page.evaluate('for(let i=0;i<108;i++)moon.update(1/60)')
            # Capture real badge and pickup events instead of relying on absolute frame numbers.
            remaining={'perfect':'完美穿越','graze':'极限擦边','combo':'2 连击','pickup':'月华 +1','chain':'连拾 3 枚'}
            while remaining:
                result=page.evaluate("""({taps,remaining,end})=>{
                  const f=moon.flight,inputs=new Set(taps),s=moon.stage;
                  for(let t=Math.round(f.elapsed*120);t<end && f.state==='playing';t+=2){
                    if(inputs.has(t))moon.playerFlap();moon.update(1/60);
                    for(const [name,label] of Object.entries(remaining)){
                      const pickup=name==='chain'||name==='pickup';
                      const text=s.labels.get(pickup?'Pickup Count':'Pass Rating').string;
                      const active=pickup?s.node('Pickup Sparks').activeInHierarchy&&s.node('Pickup Count').activeInHierarchy
                        :s.node('Pass Badge').activeInHierarchy;
                      if(active&&text.includes(label))return {name,text,tick:t+2,collected:f.collected};
                    }
                  }
                }""",{'remaining':remaining,**replays[0],'end':replays[0]['ticks']})
                assert result, f'Missing first-level feedback: {remaining}'
                name=result['name']
                check('PASS-'+name,remaining.pop(name) in result['text'],result)
                capture(page,'pass-'+name)
            metrics=page.evaluate('moon.metrics.snapshot().summary')
            check('METRICS-01',metrics['runs']==metrics['activeRuns']==2 and metrics['secondRunActive'] and
                  metrics['gates']==1 and metrics['failures']==1 and not metrics['firstRunGate'],metrics)
            crash(page)
            check('MODE-01',page.evaluate("moon.info.best===0&&moon.flight.score===8"))
            page.evaluate('moon.returnHome()')
            click(page,'Home Endless')
            check('HOME-03',page.evaluate("moon.flight.mode==='endless'&&moon.flight.state==='playing'"))
            crash(page)
            click(page,'Quick Retry')
            check('RETRY-03',page.evaluate("moon.flight.mode==='endless'&&moon.flight.state==='playing'&&moon.flight.score===0&&!moon.flight.revived"))
            page.evaluate("""moon.returnHome();moon.info.progress.totalStars=9;moon.info.progress.unlockedLevel=4;
              for(let i=1;i<=3;i++)moon.info.progress.levelStars['chapter-1-level-'+i]=3""")
            click(page,'Choose Chapter')
            click(page,'Chapter Card 2')
            check('LOCK-01',page.evaluate("moon.info.screen==='map' && moon.stage.node('Chapter Lock 2').activeInHierarchy"))
            capture(page,'chapter-lock')
            page.evaluate("moon.info.progress=moon.progressStore.load();moon.refresh()")
            click(page,'Chapter Card 1')
            check('UI-01',page.evaluate("moon.info.screen==='levels'&&moon.stage.levelPreviews.length===48"))
            initial=page.evaluate("""()=>Array.from({length:8},(_,i)=>{
              const preview=moon.stage.node('Level Preview '+(i+1));
              const frame=preview.getComponent(cc.Sprite).spriteFrame;
              return {index:i+1,frame:frame.name,rect:{x:frame.rect.x,y:frame.rect.y},
                visible:preview.activeInHierarchy,lock:moon.stage.node('Level Lock '+(i+1)).active,
                enabled:moon.stage.node('Level Card '+(i+1)).getComponent(cc.Button).interactable};})""")
            check('UI-02',all(x['visible'] and x['frame']==f"chapter-1-level-{x['index']}-preview" and
                x['rect']=={'x':(x['index']-1)*128,'y':0} and x['lock']==(x['index']>1) for x in initial),initial)
            check('UI-HEADER',page.evaluate("""()=>{
              const head=moon.stage.node('Level Header').getComponent(cc.UITransform).getBoundingBoxToWorld();
              const first=moon.stage.node('Level Card 1').getComponent(cc.UITransform).getBoundingBoxToWorld();
              return !head.intersects(first);}"""),'first level preview does not cover the chapter header')
            capture(page,'chapter-1-locked')
            click(page,'Level Card 2')
            check('UI-03',page.evaluate("moon.info.screen==='levels'"),'locked thumbnail remains unclickable')
            click(page,'Level Card 1')
            check('UI-04',page.evaluate("moon.info.screen==='briefing'&&moon.currentLevel.id==='chapter-1-level-1'"))
            check('UI-GOAL',page.evaluate("""()=>{const total=moon.currentLevel.targetCollectibles;
              const label=moon.stage.labels.get('Briefing Target 2').string;
              return label.includes('80%')&&label.includes(Math.ceil(total*.8)+'/'+total);}"""))
            click(page,'Begin Level')
            check('PREP-01',page.evaluate("moon.flight.state==='countdown'&&moon.flight.preparing&&moon.flight.countdown===1.8&&moon.flight.distance===0&&moon.stage.labels.get('Countdown Value').string==='3'"))
            capture(page,'level-1-preparation')
            preparation=page.evaluate("""()=>{const f=moon.flight;
              const snapshot=()=>JSON.stringify([f.y,f.distance,f.pairs,f.collectibles]);const before=snapshot();
              f.pendingFlap=false;const labels=[moon.stage.labels.get('Countdown Value').string];
              for(const ticks of [60,60,60,35]){
                for(let i=0;i<ticks;i++){f.flap();f.tick()}moon.refresh();
                labels.push(moon.stage.labels.get('Countdown Value').string);}
              return {labels,frozen:f.state==='countdown'&&snapshot()===before,ignoredTaps:!f.pendingFlap};}""")
            check('PREP-02',preparation['labels']==['3','2','1','起飞','起飞'] and preparation['frozen'] and preparation['ignoredTaps'],preparation)
            capture(page,'level-1-takeoff')
            result=page.evaluate("""replay=>{const f=moon.flight;f.tick();const taps=new Set(replay.taps);let ticks=0;
              while(f.state==='playing'&&ticks<replay.ticks){if(taps.has(ticks))moon.playerFlap();f.tick();ticks++;}
              moon.refresh();return{completed:f.completed,progress:moon.info.progress,saved:moon.info.progressSaved}}""",replays[0])
            check('SAVE-01',result['completed'] and result['saved'] and result['progress']['totalStars']==3 and result['progress']['unlockedLevel']==2,result)
            click(page,'Next Level')
            check('PREP-03',page.evaluate("moon.currentLevel.id==='chapter-1-level-2'&&moon.flight.state==='countdown'&&moon.flight.countdown===1.8&&moon.flight.distance===0"))
            capture(page,'level-2-preparation')
            page.evaluate('moon.returnHome()')
            capture(page,'home-continue')
            click(page,'Start')
            check('HOME-04',page.evaluate("moon.flight.levelId==='chapter-1-level-2'&&moon.flight.preparing"))
            page.evaluate('moon.returnHome()')
            page.reload()
            page.wait_for_function('!!(window.System&&System.import)')
            page.evaluate("async()=>{window.cc=await System.import('cc')}")
            page.wait_for_function('!!cc.director.getScene()')
            page.evaluate("()=>{cc.director.getScene().walk(n=>{const m=n.getComponent('MoonFlight');if(m)window.moon=m})}")
            page.wait_for_function('moon&&moon.artworkReady',timeout=30000)
            page.evaluate('moon.enabled=false;moon.info.muted=true;moon.music?.stop();moon.openLevels(1)')
            check('SAVE-02',page.evaluate("moon.info.progress.totalStars===3&&moon.info.progress.unlockedLevel===2&&moon.stage.labels.get('Level Star 1').string==='★★★'&&moon.stage.node('Level Card 2').getComponent(cc.Button).interactable"))
            capture(page,'progress-after-reload')
            page.evaluate("""()=>{moon.startSelectedLevel(2);moon.startLevel(moon.currentLevel);const f=moon.flight;
              for(let i=0;i<216;i++)f.tick();
              f.spawn(220,f.level.course[1]);
              const index=f.pairs.findIndex(p=>p.behavior==='cloud-current');const p=f.pairs[index];
              p.x=220;f.updateObstacle(p,0);moon.refresh();window.mechanicPairIndex=index;}""")
            check('UI-MECHANIC-01',page.evaluate("!moon.stage.pairs[mechanicPairIndex].warning.node.active"),
                  'illustrated route cues no longer draw the misleading vertical corridor bracket')
            capture(page,'illustrated-mechanic-without-bracket')
            page.evaluate("""()=>{moon.info.progress={version:2,totalStars:144,moonlight:0,unlockedLevel:49,
              levelStars:Object.fromEntries(Array.from({length:48},(_,i)=>['chapter-'+(Math.floor(i/8)+1)+'-level-'+(i%8+1),3])),unlockedSkins:['default']};}""")
            for chapter in range(1,7):
                page.evaluate('(id)=>moon.openLevels(id)',chapter)
                mapping=page.evaluate("""()=>Array.from({length:8},(_,i)=>({
                  name:moon.stage.node('Level Preview '+(i+1)).getComponent(cc.Sprite).spriteFrame.name,
                  y:moon.stage.node('Level Preview '+(i+1)).getComponent(cc.Sprite).spriteFrame.rect.y,
                  lock:moon.stage.node('Level Lock '+(i+1)).active,
                  stars:moon.stage.node('Level Star '+(i+1)).getComponent(cc.Label).string}))""")
                check(f'UI-CHAPTER-{chapter}',all(x['name']==f'chapter-{chapter}-level-{i+1}-preview' and
                    x['y']==(chapter-1)*128 and not x['lock'] and x['stars']=='★★★' for i,x in enumerate(mapping)))
                overlaps=page.evaluate("""()=>{const bad=[];
                  for(let i=1;i<=8;i++){const a=moon.stage.node('Level Star '+i).getComponent(cc.UITransform).getBoundingBoxToWorld();
                    for(let j=1;j<=8;j++){if(i===j)continue;const b=moon.stage.node('Level Caption Plaque '+j).getComponent(cc.UITransform).getBoundingBoxToWorld();
                      if(a.intersects(b))bad.push([i,j]);}}return bad;}""")
                check(f'UI-STARS-{chapter}',not overlaps,overlaps)
                capture(page,f'chapter-{chapter}-complete')
            for w,h in [(320,568),(430,932),(768,1024)]:
                page.set_viewport_size({'width':w,'height':h})
                page.evaluate('moon.openLevels(1);moon.layout()')
                page.wait_for_timeout(100)
                bad=page.evaluate("""()=>{const s=cc.view.getVisibleSize();return Array.from({length:8},(_,i)=>{
                  const r=moon.stage.node('Level Caption Plaque '+(i+1)).getComponent(cc.UITransform).getBoundingBoxToWorld();
                  return{x:r.x,y:r.y,xMax:r.xMax,yMax:r.yMax};
                }).filter(r=>r.x<0||r.y<0||r.xMax>s.width||r.yMax>s.height)}""")
                check(f'UI-SIZE-{w}',not bad,bad)
                capture(page,f'levels-{w}x{h}')
            page.set_viewport_size({'width':390,'height':844})
            for w,h in [(320,568),(390,844),(768,1024)]:
                page.set_viewport_size({'width':w,'height':h})
                page.evaluate('moon.startEndless();moon.layout()')
                ratios=page.evaluate("""()=>{const checks=[],f=moon.flight,p=f.pairs[0];
                  for(const sky of ['cloud','lightning','wheel'])for(const ground of ['mountain','pillar','fireball']){
                    p.sky=sky;p.ground=ground;p.x=240;f.updateObstacle(p,0);moon.refresh();
                    for(const side of ['sky','ground']){const sprite=moon.stage.pairs[0][side],frame=sprite.spriteFrame;
                      const size=sprite.node.getComponent(cc.UITransform).contentSize;
                      checks.push({sky,ground,side,frame:frame.name,rendered:size.height/size.width,
                        original:frame.originalSize.height/frame.originalSize.width});}}
                  return checks;}""")
                check(f'ART-RATIO-{w}',len(ratios)==18 and all(abs(r['rendered']-r['original'])<.000002 and r['frame'].startswith('endless-') for r in ratios),ratios)
            page.set_viewport_size({'width':390,'height':844})
            for i in range(3):
                page.evaluate("""i=>{moon.startEndless();const f=moon.flight,p=f.pairs[0];
                  p.sky=['cloud','lightning','wheel'][i];p.ground=['mountain','pillar','fireball'][i];
                  p.x=265;f.updateObstacle(p,0);moon.layout();moon.refresh();}""",i)
                capture(page,f'endless-new-art-{i+1}')
            page.evaluate("""async()=>{moon.startEndless();moon.flight.start(91265);
              const f=moon.flight;let ticks=0;
              while(f.state==='playing'&&f.score<14&&ticks++<30000){
                const next=f.pairs.find(p=>!p.scored);if(f.y>next.center+25&&f.velocity>0)f.flap();f.tick();}
              window.beforeProgress=JSON.stringify(moon.info.progress);
              const {RewardedAdService}=await System.import('chunks:///_virtual/RewardedAdService.ts');
              window.AdService=RewardedAdService;
              window.testAd={close:new Set(),errors:new Set(),shows:0,
                load(){return Promise.resolve()},show(){this.shows++;return Promise.resolve()},
                onClose(fn){this.close.add(fn)},offClose(fn){this.close.delete(fn)},
                onError(fn){this.errors.add(fn)},offError(fn){this.errors.delete(fn)}};
              window.wx={createRewardedVideoAd:()=>testAd};moon.adService.dispose();
              moon.adService=new RewardedAdService('test-only-ad-unit');await moon.adService.preload();
            }""")
            check('AD-01',page.evaluate("moon.flight.score===14&&moon.flight.mode==='endless'"))
            crash(page)
            check('AD-02',page.evaluate("moon.flight.state==='reviveOffer'&&moon.info.best===14&&moon.flight.score===14"))
            check('MODE-02',page.evaluate("""()=>{const data=JSON.parse(localStorage.getItem('change-wont-fly-v1'));
              return data.endlessBest===14 && data.best===42 && data.muted;}"""))
            capture(page,'endless-ad-offer')
            click(page,'Revive Button')
            check('AD-03',page.evaluate("testAd.shows===1&&moon.info.adPending&&!moon.stage.node('Revive Button').getComponent(cc.Button).interactable"))
            click(page,'Revive Button')
            click(page,'Give Up Button')
            check('AD-04',page.evaluate("testAd.shows===1&&moon.flight.state==='reviveOffer'"),'rapid taps and give-up during pending ad do not open another video')
            page.evaluate('for(const fn of [...testAd.close])fn({isEnded:false})')
            page.wait_for_function('!moon.info.adPending')
            check('AD-05',page.evaluate("moon.flight.state==='reviveOffer'&&!moon.flight.revived&&moon.flight.score===14"))
            page.evaluate("async()=>{await moon.adService.preload();moon.refresh()}")
            capture(page,'endless-ad-cancelled')
            click(page,'Revive Button')
            page.wait_for_function('testAd.shows===2')
            page.evaluate('for(const fn of [...testAd.close])fn({isEnded:true})')
            page.wait_for_function("moon.flight.state==='countdown'")
            check('AD-06',page.evaluate("moon.flight.revived&&moon.flight.score===14&&!moon.info.adPending"))
            capture(page,'endless-revive-countdown')
            page.evaluate('for(let i=0;i<240;i++)moon.flight.tick();moon.refresh()')
            check('AD-07',page.evaluate("moon.flight.state==='playing'&&moon.flight.invincibleTime===2"))
            capture(page,'endless-revived')
            crash(page)
            check('AD-08',page.evaluate("moon.flight.state==='result'&&!moon.stage.node('Revive Button').activeInHierarchy"),'second death has no second rewarded revive')
            check('AD-09',page.evaluate('JSON.stringify(moon.info.progress)===beforeProgress'),'endless rewards do not mutate chapter progress')
            capture(page,'endless-final-result')
            click(page,'Retry')
            check('AD-10',page.evaluate("moon.flight.state==='playing'&&moon.flight.score===0&&!moon.flight.revived"))
            page.evaluate("moon.adService.dispose();moon.adService=new AdService('')")
            crash(page)
            check('AD-11',page.evaluate("moon.flight.state==='reviveOffer'&&!moon.flight.revived&&!moon.info.adPending&&!moon.stage.node('Revive Button').activeInHierarchy"),'missing ad unit hides the advertised reward')
            capture(page,'endless-ad-unavailable')
            click(page,'Give Up Button')
            check('AD-12',page.evaluate("moon.flight.state==='result'&&!moon.info.reviveVisible"))
            page.evaluate("""async()=>{window.catalog=await System.import('chunks:///_virtual/LevelCatalog.ts');
              moon.startLevel(catalog.getLevel('chapter-1-level-3'));for(let i=0;i<216;i++)moon.flight.tick();}""")
            page.evaluate("""replay=>{const taps=new Set(replay.taps),f=moon.flight;
              for(let t=0;t<800&&f.state==='playing';t++){if(taps.has(t))f.flap();f.tick();}moon.refresh();}""",replays[2])
            crash(page)
            check('CH-RETRY-01',page.evaluate("moon.flight.state==='reviveOffer'&&moon.stage.node('Quick Retry').activeInHierarchy&&moon.stage.labels.get('Attempt Progress').string.includes('最远')"))
            check('CH-RETRY-SPACING',page.evaluate("""()=>{const rect=n=>moon.stage.node(n).getComponent(cc.UITransform).getBoundingBoxToWorld();
              const a=rect('Quick Retry'),b=rect('Revive Button'),c=rect('Give Up Button');return a.yMin-b.yMax>=5&&b.yMin-c.yMax>=5;}"""))
            attempt=page.evaluate("moon.info.progress.levelBestProgress['chapter-1-level-3']")
            check('CH-SAVE-01',attempt>0 and page.evaluate("JSON.parse(localStorage.getItem('change-wont-fly-progress-v2')).levelBestProgress['chapter-1-level-3']") == attempt)
            capture(page,'challenge-failure-and-best')
            page.evaluate("moon.adService.dispose();moon.adService=new AdService('test-only-ad-unit')")
            page.evaluate('async()=>{await moon.adService.preload();moon.refresh()}')
            check('CH-AD-COST', page.evaluate("moon.stage.labels.get('Revive Hint').string.includes('两星')"))
            capture(page,'chapter-ad-offer')
            previous_shows=page.evaluate('testAd.shows')
            click(page,'Revive Button')
            page.wait_for_function('moon.info.adPending')
            click(page,'Quick Retry')
            check('CH-AD-LOCK',page.evaluate("moon.flight.state==='reviveOffer'&&!moon.stage.node('Quick Retry').getComponent(cc.Button).interactable"))
            page.evaluate('for(const fn of [...testAd.close])fn({isEnded:false})')
            page.wait_for_function('!moon.info.adPending')
            check('CH-AD-CANCEL',page.evaluate('!moon.flight.revived&&testAd.shows') == previous_shows+1)
            click(page,'Quick Retry')
            check('CH-RETRY-02',page.evaluate("moon.currentLevel.id==='chapter-1-level-3'&&moon.flight.state==='countdown'&&moon.flight.countdown===1.8&&moon.flight.distance===0&&!moon.flight.revived"))
            page.evaluate('for(let i=0;i<216;i++)moon.flight.tick()')
            crash(page)
            check('CH-SAVE-02',page.evaluate("moon.info.progress.levelBestProgress['chapter-1-level-3']") == attempt)
            page.evaluate('async()=>{await moon.adService.preload();moon.refresh()}')
            click(page,'Revive Button')
            page.wait_for_function('moon.info.adPending')
            page.evaluate("moon.returnHome();moon.startLevel(catalog.getLevel('chapter-1-level-4'));for(let i=0;i<216;i++)moon.flight.tick()")
            crash(page)
            page.evaluate('for(const fn of [...testAd.close])fn({isEnded:true})')
            page.wait_for_function('!moon.info.adPending')
            check('CH-AD-STALE',page.evaluate("moon.currentLevel.id==='chapter-1-level-4'&&moon.flight.state==='reviveOffer'&&!moon.flight.revived&&moon.stage.node('Quick Retry').getComponent(cc.Button).interactable"),'old video completion cannot revive a new run')
            page.evaluate('async()=>{await moon.adService.preload();moon.refresh()}')
            click(page,'Revive Button')
            page.wait_for_function('moon.info.adPending')
            page.evaluate("for(const fn of [...testAd.errors])fn(Error('mock playback error'))")
            page.wait_for_function('!moon.info.adPending')
            check('CH-AD-ERROR',page.evaluate("moon.flight.state==='reviveOffer'&&!moon.flight.revived&&moon.stage.node('Quick Retry').getComponent(cc.Button).interactable"))
            # Stop tapping after the fourth gate. A completed mock ad must restore
            # gate three and cap the score at two stars even with every pickup.
            click(page,'Quick Retry')
            page.evaluate("""async replay=>{
              const f=moon.flight,taps=new Set(replay.taps);
              await moon.adService.preload();
              for(let i=0;i<216;i++)f.tick();
              for(let t=0;t<replay.ticks&&f.state!=='reviveOffer';t++){
                if(f.score<4&&taps.has(t))moon.playerFlap();f.tick();
              }
              moon.refresh();
            }""",replays[3])
            check('CH-AD-NATURAL',page.evaluate("moon.flight.state==='reviveOffer'&&moon.flight.score===4"))
            click(page,'Revive Button')
            page.wait_for_function('moon.info.adPending')
            page.evaluate('for(const fn of [...testAd.close])fn({isEnded:true})')
            page.wait_for_function("moon.flight.state==='countdown'")
            check('CH-AD-RESUME',page.evaluate('moon.flight.revived&&moon.flight.score===3'))
            revived=page.evaluate("""replay=>{
              const f=moon.flight,taps=new Set(replay.taps);
              for(let i=0;i<240;i++)f.tick();
              for(let t=Math.round(f.elapsed*120);t<replay.ticks&&f.state==='playing';t++){
                if(taps.has(t))moon.playerFlap();f.tick();
              }
              moon.refresh();
              return {won:f.completed,stars:moon.info.resultStars,all:f.collected===f.targetCollectibles,
                summary:moon.stage.labels.get('Result Status').string};
            }""",replays[3])
            check('CH-AD-STARS',revived['won'] and revived['all'] and revived['stars']==2 and '复活' in revived['summary'],revived)
            capture(page,'challenge-revived-result')
            for replay in replays:
                level_id=replay['levelId']
                page.evaluate("""id=>{const level=catalog.getLevel(id);moon.openLevels(level.chapter);
                  moon.startSelectedLevel(level.index);}""",level_id)
                if level_id.endswith('-4') or level_id.endswith('-8'): capture(page,level_id+'-briefing')
                page.evaluate('moon.beginSelectedLevel();for(let i=0;i<216;i++)moon.flight.tick()')
                half=replay['ticks']//2
                page.evaluate("""({replay,end})=>{const taps=new Set(replay.taps),f=moon.flight;
                  for(let t=0;t<end&&f.state==='playing';t++){if(taps.has(t))moon.playerFlap();f.tick();}moon.refresh();}""",{'replay':replay,'end':half})
                if level_id.startswith(('chapter-1-','chapter-2-')) or level_id.endswith(('-1','-4','-8')):
                    capture(page,level_id+'-challenge')
                check('CH-ART-'+level_id,page.evaluate("""()=>{let count=0;const ok=moon.flight.pairs.every((p,i)=>{
                  const v=moon.stage.pairs[i];if(!v.sky.node.active)return true;count++;
                  return [[v.sky,p.skyWidth],[v.ground,p.groundWidth]].every(([sprite,width])=>{
                    const s=sprite.node.getComponent(cc.UITransform),original=sprite.spriteFrame.originalSize;
                    return Math.abs(s.width-width)<.001&&Math.abs(s.height/s.width-original.height/original.width)<.00001;});});return ok&&count>0;}"""))
                outcome=page.evaluate("""({replay,start})=>{const taps=new Set(replay.taps),f=moon.flight;
                  for(let t=start;t<replay.ticks&&f.state==='playing';t++){if(taps.has(t))moon.playerFlap();f.tick();}moon.refresh();
                  return{id:f.levelId,completed:f.completed,collected:f.collected,target:f.targetCollectibles,stars:moon.info.resultStars,phase:f.state};}""",{'replay':replay,'start':half})
                check('CH-PASS-'+level_id,outcome['id']==level_id and outcome['completed']
                      and outcome['collected']==outcome['target']>0 and outcome['stars']==3,outcome)
                if level_id=='chapter-1-level-8':
                    click(page,'Next Level')
                    check('LOCK-02',page.evaluate("moon.info.screen==='levels'&&moon.info.selectedChapter===2&&moon.stage.node('Level Card 1').getComponent(cc.Button).interactable"))
            capture(page,'challenge-three-star-result')
            check('ATTACK-AUDIO',page.evaluate('!!moon.lockSound && !!moon.fireSound'))
            for number,kind,phase in [(3,'ember','warning'),(5,'frost','locked'),(6,'aim','locked'),
                                      (7,'split','fired'),(3,'ember','hit')]:
                shot=page.evaluate("""({replay,phase})=>{
                  const f=moon.flight, s=moon.stage, taps=new Set(replay.taps);
                  moon.startLevel(catalog.getLevel(replay.levelId));
                  for(let i=0;i<216;i++)f.tick();
                  for(let t=0;t<replay.ticks && f.state==='playing';t++){
                    if(taps.has(t)&&!(phase==='hit'&&f.projectiles.length))moon.playerFlap();
                    f.tick();
                    if(f.wave?.phase===phase && (phase==='warning' ||
                      phase==='locked' && f.wave.sourceDistance-f.distance<274 ||
                      phase==='fired' && f.projectiles[0]?.age>.27))break;
                  }
                  if(phase==='hit')for(let i=0;i<52;i++)f.tick();
                  moon.refresh();
                  return {phase:f.wave?.phase,kind:f.wave?.kind,cue:s.node('Attack Cues').activeInHierarchy,
                    hint:s.labels.get('Mechanic Hint').string,count:f.projectiles.length,
                    cause:f.lastHit?.cause,heading:s.labels.get('Revive Heading').string};
                }""",{'replay':replays[number-1],'phase':phase})
                valid=shot['cue'] and shot['kind']==kind and (
                    shot.get('cause')=='projectile' and '飞弹' in shot['heading'] if phase=='hit' else
                    shot['phase']==phase and shot['count']==(2 if phase=='fired' else 0))
                check('ATTACK-'+phase+'-'+kind,valid,shot)
                capture(page,'attack-'+kind+'-'+phase)
            # The same controller and collisions produce all three scores using only timed taps.
            for stars,name,replay in [(1,'one',chapters[1]['centerRoute']),(2,'two',chapters[0]['partialRoute'])]:
                outcome=page.evaluate("""replay=>{const taps=new Set(replay.taps),f=moon.flight;
                  moon.startLevel(catalog.getLevel(replay.levelId));
                  for(let i=0;i<216;i++)f.tick();
                  for(let t=0;t<replay.ticks&&f.state==='playing';t++){if(taps.has(t))moon.playerFlap();f.tick();}moon.refresh();
                  return{completed:f.completed,stars:moon.info.resultStars,collected:f.collected,total:f.targetCollectibles,
                    icons:moon.stage.labels.get('Result Stars').string,targets:moon.stage.labels.get('Result Status').string};}""",replay)
                check(f'CH-STARS-{stars:02}',outcome['completed'] and outcome['stars']==stars and
                      outcome['icons']=='★'*stars+'☆'*(3-stars) and '未达成' in outcome['targets'] and
                      f"{outcome['collected']}/{outcome['total']}" in outcome['targets'] and
                      (outcome['collected']*5>=outcome['total']*4)==(stars==2),outcome)
                capture(page,'challenge-'+name+'-star-result')
            for w,h in [(320,568),(430,932),(768,1024)]:
                page.set_viewport_size({'width':w,'height':h})
                page.wait_for_timeout(150)
                check(f'CH-LAYOUT-{w}',page.evaluate("""()=>{const panel=moon.stage.node('Result Panel').getComponent(cc.UITransform).getBoundingBoxToWorld();
                  return ['Next Level','Retry','Return from Result'].every(name=>{const r=moon.stage.node(name).getComponent(cc.UITransform).getBoundingBoxToWorld();
                    return r.xMin>=panel.xMin&&r.xMax<=panel.xMax&&r.yMin>=panel.yMin&&r.yMax<=panel.yMax;});}"""))
                capture(page,f'challenge-result-{w}x{h}')
            # Check all labels shown in both success/failure paths against the shipped font.
            labels=page.evaluate("Array.from(moon.stage.labels.values(),l=>l.string).join('')")
            cmap=TTFont(ROOT/'assets/fonts/NotoSansSC-MoonUI.ttf').getBestCmap()
            missing=sorted(set(c for c in labels if not c.isspace() and ord(c) not in cmap))
            check('FONT-01',not missing,missing)
            check('RUNTIME-01',not REPORT['errors'],REPORT['errors'])
            page.evaluate('moon.returnHome();moon.adService.dispose()')
            browser.close()
    finally:
        server.shutdown()
        REPORT['passed']=sum(x['passed'] for x in REPORT['cases'])
        REPORT['ad_testing']='Mock SDK through real RewardedAdService; production ad unit remains unset.'
        (OUT/'checks.json').write_text(json.dumps(REPORT,indent=2,ensure_ascii=False),encoding='utf-8')
        print(json.dumps({'passed':REPORT['passed'],'cases':len(REPORT['cases']),'errors':REPORT['errors']},ensure_ascii=True))


if __name__=='__main__':
    main()
