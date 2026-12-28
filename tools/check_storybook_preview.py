"""Check the built game in Chrome, saving only canvas captures."""
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread
import json
import os
from PIL import Image, ImageChops, ImageStat
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
OUT = Path(os.environ.get("GAME_CHECK_OUTPUT", str(ROOT / "output/verification")))
OUT.mkdir(parents=True, exist_ok=True)
REPLAYS = json.loads((ROOT / 'tests/fixtures/chapter-one-replays.json').read_text(encoding='utf-8'))['replays']

class Quiet(SimpleHTTPRequestHandler):
    def log_message(self, *_args):
        pass

server = ThreadingHTTPServer(("127.0.0.1", 8175), partial(Quiet, directory=str(ROOT / "build/web-mobile")))
Thread(target=server.serve_forever, daemon=True).start()
report = {"screens": [], "levels": [], "errors": [], "requests_failed": []}

def capture(page, name):
    page.wait_for_timeout(120)
    page.locator("canvas").screenshot(path=str(OUT / f"{name}.png"))
    report["screens"].append(name)

def click(page, name):
    position = page.evaluate("""(name) => {
      const node = moon.stage.node(name);
      const pos = node.getWorldPosition();
      const size = cc.view.getVisibleSize();
      return {x: pos.x / size.width * innerWidth, y: innerHeight - pos.y / size.height * innerHeight};
    }""", name)
    page.mouse.click(position["x"], position["y"])
    page.wait_for_timeout(100)

def play_until(page, replay, end):
    # Flight.elapsed counts only active play, preserving the tap schedule across pause/resume.
    return page.evaluate("""({replay,end}) => {
      const f = moon.flight, taps = new Set(replay.taps);
      for(let i=0;f.state==='countdown'&&i<360;i++)f.tick();
      for(let t=Math.round(f.elapsed*120);f.state==='playing'&&t<end;t++){
        if(taps.has(t))moon.playerFlap();
        f.tick();
      }
      moon.refresh();
      return {index: moon.currentLevel.index, id:f.levelId, state:f.state, completed:f.completed,
        distance:f.distance, collected:f.collected, stars:moon.info.resultStars};
    }""", {'replay':replay, 'end':end})

try:
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path=r"C:\Program Files\Google\Chrome\Application\chrome.exe",
                                    headless=True, args=["--no-sandbox"])
        page = browser.new_page(viewport={"width": 390, "height": 844}, device_scale_factor=1)
        page.on("pageerror", lambda error: report["errors"].append(str(error)))
        page.on("requestfailed", lambda request: report["requests_failed"].append(request.url))
        # Hold the artwork bundle to inspect the transition from the engine startup.
        held_routes = []
        page.route('**/assets/storybook/config.json', lambda route: held_routes.append(route))
        page.add_init_script('window.__moonStartupProgress = .6')
        page.goto("http://127.0.0.1:8175", wait_until='domcontentloaded')
        page.wait_for_function("!!(window.System && System.import)")
        page.evaluate("async () => { window.cc = await System.import('cc'); }")
        page.wait_for_function("!!cc.director.getScene()")
        page.evaluate("""() => {
          cc.director.getScene().walk(node => {
            if (node.getComponent('MoonFlight')) window.moon = node.getComponent('MoonFlight');
          });
        }""")
        page.wait_for_function('window.moon && moon.stage')
        assert page.evaluate("moon.stage.node('Startup Percent').getComponent(cc.Label).string") == '60%'
        assert page.evaluate("moon.stage.node('Startup').active && !moon.stage.nodes.has('Loading')")
        assert page.evaluate("!moon.stage.node('Backdrop Shade').active")
        assert page.evaluate("!moon.stage.oldFrames.has('Moon Sky') && moon.stage.oldFrames.has('Startup Backdrop')")
        capture(page, 'startup-artwork-loading')
        baseline = OUT / 'startup-390x844.png'
        assert baseline.exists(), 'Run tools/check_wechat_build.py first using the same GAME_CHECK_OUTPUT.'
        first = Image.open(baseline).convert('RGB').crop((0, 0, 390, 650))
        continued = Image.open(OUT / 'startup-artwork-loading.png').convert('RGB').crop((0, 0, 390, 650))
        difference = ImageStat.Stat(ImageChops.difference(first, continued)).mean
        assert max(difference) < 5, f'startup artwork changed during handoff: {difference}'
        report['startup_artwork_mean_difference'] = difference
        assert held_routes, 'artwork bundle must be held for the startup check'
        for route in held_routes:
            route.continue_()
        page.unroute('**/assets/storybook/config.json')
        page.wait_for_function("window.moon && moon.artworkReady", timeout=20000)
        assert page.evaluate("moon.info.startupProgress === 1 && !moon.stage.node('Startup').active")
        page.set_viewport_size({"width": 400, "height": 820})
        capture(page, "home")
        click(page, "Choose Chapter")
        assert page.evaluate("moon.info.screen") == "map", "chapter selection click failed"
        capture(page, "chapter-map")
        click(page, "Chapter Card 1")
        assert page.evaluate("moon.info.screen") == "levels", "chapter click failed"
        capture(page, "level-route")
        click(page, "Level Card 1")
        assert page.evaluate("moon.info.screen") == "briefing", "level click failed"
        capture(page, "briefing")
        # Stop automatic updates so natural flight ticks can run deterministically.
        page.evaluate("moon.enabled = false")
        click(page, "Begin Level")
        assert page.evaluate("moon.flight.state==='countdown'&&moon.flight.countdown===1.8"), "begin click failed"
        assert len(REPLAYS) == 8
        for index, replay in enumerate(REPLAYS, 1):
            if index > 1:
                page.evaluate("""(index) => {
                  moon.startSelectedLevel(index);
                  moon.beginSelectedLevel();
                }""", index)
            if index == 1:
                assert play_until(page, replay, 350)['state'] == 'playing'
                capture(page, "chapter-1-playing")
                # Verify pause/resume freezes the physical state and does not flap.
                click(page, "Pause")
                assert page.evaluate("moon.flight.state") == "paused"
                capture(page, "paused")
                click(page, "Resume")
                assert page.evaluate("moon.flight.state") == "countdown"
                assert page.evaluate("moon.flight.countdown===3&&!moon.flight.pendingFlap")
            outcome = play_until(page, replay, replay['ticks'])
            report["levels"].append(outcome)
            assert outcome['id'] == replay['levelId'] and outcome["completed"] and outcome['stars'] == 3, f"level {index} failed: {outcome}"
        capture(page, "chapter-1-complete")
        # Missing advertising configuration must hide the ad and leave free retry enabled.
        page.evaluate("""() => {
          moon.startLevel(moon.currentLevel);
          const f = moon.flight;
          for(let i=0;i<216;i++)f.tick();
          f.y = f.floor;
          for (let i = 0; i < 60; i++) f.tick();
          moon.refresh();
        }""")
        assert page.evaluate("moon.flight.state") == "reviveOffer"
        assert page.evaluate("!moon.stage.node('Revive Button').activeInHierarchy&&moon.stage.node('Quick Retry').activeInHierarchy&&moon.stage.node('Quick Retry').getComponent(cc.Button).interactable")
        capture(page, "ad-unavailable")
        click(page, "Give Up Button")
        assert page.evaluate("moon.flight.state") == "result"
        capture(page, "failed-result")
        for width, height in [(320, 568), (390, 844), (768, 1024)]:
            page.set_viewport_size({"width": width, "height": height})
            page.evaluate("moon.openMap();moon.layout()")
            capture(page, f"map-{width}x{height}")
        report["progress"] = page.evaluate("moon.info.progress")
        assert not report['errors'] and not report['requests_failed'], report
        browser.close()
finally:
    server.shutdown()
    (OUT / "report.json").write_text(json.dumps(report, indent=2, ensure_ascii=False), encoding="utf-8")
    print(json.dumps(report, ensure_ascii=True, indent=2))
