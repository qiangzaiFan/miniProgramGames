"""Capture actual Cocos frames at 60 FPS using the verified tap inputs. Requires a web-mobile build."""
import base64
import json
from functools import partial
from http.server import ThreadingHTTPServer
from threading import Thread
import subprocess
import numpy as np
from PIL import Image
from playwright.sync_api import sync_playwright
from check_level_previews_and_endless import ROOT, CHROME, Quiet

OUT = ROOT/'output/attacks'
TMP = ROOT/'tmp/attacks'
FPS = 60
CLIPS = [('one', 3, 0, 'ember'), ('one', 5, 0, 'frost'), ('one', 6, 0, 'aim'),
         ('six', 8, 3, 'split'), ('one', 3, 0, 'impact')]


def render(page, stream):
    page.wait_for_function('!!(window.System && System.import)')
    page.evaluate("async()=>{window.cc=await System.import('cc')}")
    page.wait_for_function('!!cc.director.getScene()')
    page.evaluate("""()=>{cc.director.getScene().walk(n=>{const m=n.getComponent('MoonFlight');if(m)window.moon=m})}""")
    page.wait_for_function('moon&&moon.artworkReady')
    page.evaluate("""async()=>{
      window.catalog=await System.import('chunks:///_virtual/LevelCatalog.ts');
      moon.enabled=false; moon.info.muted=true; moon.music?.stop();
      window.sounds=[]; window.outputFrame=0;
      const onEvent=moon.onFlightEvent.bind(moon);
      moon.onFlightEvent=(e,score)=>{
        onEvent(e,score);
        const rating=moon.flight.lastPass;
        if(window.capturing && ['lock','fire','hit','flap','collect','score'].includes(e))
          sounds.push([outputFrame,e==='score'&&rating!=='normal'?rating:e]);
      };
    }""")
    for chapter, number, index, name in CLIPS:
        replay = json.loads((ROOT/f'tests/fixtures/chapter-{chapter}-replays.json').read_text())['replays'][number-1]
        page.evaluate("""({replay,index,miss})=>{
          window.capturing=false;
          const level=catalog.getLevel(replay.levelId), f=moon.flight, taps=new Set(replay.taps);
          moon.startLevel(level);
          while(f.state==='countdown') f.tick();
          const start=Math.floor((level.attacks[index].atDistance/level.speed-2.6)*60);
          window.stepFrame=()=>{
            if(taps.has(Math.round(f.elapsed*120)) && !(miss&&f.projectiles.length))moon.playerFlap();
            moon.update(1/60);
          };
          for(let i=0;i<start;i++)stepFrame();
          window.capturing=true; window.savedShots={};
        }""", {'replay': replay, 'index': index, 'miss': name=='impact'})
        for _ in range(192):
            data = page.evaluate("""()=>new Promise(resolve=>{
              stepFrame();
              cc.director.once(cc.Director.EVENT_AFTER_DRAW,()=>{
                const f=moon.flight, wave=f.wave;
                let tag='';
                if(f.state==='dying' && f.deathTime>.07) tag='burst';
                else if(wave?.phase==='locked' && wave.sourceDistance-f.distance<245) tag='charge';
                else if(f.state==='playing' && f.projectiles[0]?.age>.33) tag='flight';
                if(savedShots[tag])tag=''; else savedShots[tag]=true;
                outputFrame++;
                resolve([cc.game.canvas.toDataURL('image/jpeg',.95).split(',')[1],tag]);
              });
            })""")
            frame = base64.b64decode(data[0])
            stream.write(frame)
            if data[1] and (name != 'impact' or data[1] == 'burst'):
                (OUT/f'{name}-{data[1]}.jpg').write_bytes(frame)
        state = page.evaluate("({phase:moon.flight.state, cause:moon.flight.lastHit?.cause, saved:savedShots})")
        print(name, state, flush=True)
        assert (state.get('cause')=='projectile' and state['saved'].get('burst')) if name=='impact' else (
            state['phase']=='playing' and state['saved'].get('flight') and state['saved'].get('charge'))
    return page.evaluate('sounds')


def make_overview():
    names = [name for *_, name in CLIPS if name != 'impact']
    sheet = Image.new('RGB', (360 * len(names), 1280))
    for column, name in enumerate(names):
        for row, phase in enumerate(('charge', 'flight')):
            with Image.open(OUT/f'{name}-{phase}.jpg') as frame:
                sheet.paste(frame.resize((360, 640), Image.Resampling.LANCZOS), (360 * column, 640 * row))
    sheet.save(OUT/'overview.jpg', quality=94)


def main():
    OUT.mkdir(parents=True,exist_ok=True)
    TMP.mkdir(parents=True,exist_ok=True)
    server=ThreadingHTTPServer(('127.0.0.1',0),partial(Quiet,directory=str(ROOT/'build/web-mobile')))
    Thread(target=server.serve_forever,daemon=True).start()
    raw=TMP/'gameplay.mp4'
    try:
        with sync_playwright() as p:
            browser=p.chromium.launch(executable_path=CHROME,headless=True)
            page=browser.new_page(viewport={'width':360,'height':640},device_scale_factor=2)
            page.on('pageerror',lambda err:print(err,flush=True))
            page.goto('http://127.0.0.1:%d/' % server.server_port)
            with subprocess.Popen(['ffmpeg','-y','-v','error','-f','image2pipe','-vcodec','mjpeg',
                                   '-r',str(FPS),'-i','-','-c:v','libx264','-crf','16','-preset','fast',
                                   '-pix_fmt','yuv420p',str(raw)],stdin=subprocess.PIPE) as encoder:
                sounds=render(page,encoder.stdin)
            assert encoder.returncode==0
            browser.close()
    finally:
        server.shutdown()
    make_overview()
    # Mix only the gameplay one-shots at their recorded event frames. Omit background music.
    rate = 48000
    mix = np.zeros(rate*len(CLIPS)*192//FPS, dtype=np.float32)
    clips = {}
    for frame, name in sounds:
        if name not in clips:
            src = ROOT/'assets/audio'/f'{name}.mp3'
            buf = subprocess.check_output(['ffmpeg','-v','error','-i',str(src),'-ac','1','-ar',str(rate),'-f','f32le','-'])
            clips[name] = np.frombuffer(buf, dtype=np.float32)
        offset = frame*rate//FPS
        samples = clips[name][:len(mix)-offset]
        mix[offset:offset+len(samples)] += samples * .56
    subprocess.run(['ffmpeg','-v','error','-y','-i',str(raw),'-f','f32le','-ar',str(rate),'-ac','1','-i','-',
                    '-c:v','copy','-c:a','aac','-movflags','+faststart',str(OUT/'attacks.mp4')],
                   input=mix.clip(-1,1).tobytes(),check=True)


if __name__=='__main__':
    main()
