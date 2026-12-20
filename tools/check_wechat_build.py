"""Verify WeChat packaging and exercise the actual startup WebGL template."""
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread
import json
import os
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
BUILD = ROOT / 'build/wechatgame'
OUT = Path(os.environ.get('GAME_CHECK_OUTPUT', str(ROOT / 'output/verification')))


def main():
    game = json.loads((BUILD / 'game.json').read_text(encoding='utf-8'))
    settings = json.loads((BUILD / 'src/settings.json').read_text(encoding='utf-8'))
    project = json.loads((BUILD / 'project.config.json').read_text(encoding='utf-8'))
    bundles = game.get('subpackages', [])
    assert any(p['name'] == 'storybook' and p['root'] == 'subpackages/storybook/' for p in bundles)
    assert 'storybook' in settings['assets']['subpackages']
    assert not (BUILD / 'assets/storybook').exists(), 'storybook duplicated in main package'
    bundle = json.loads((BUILD / 'subpackages/storybook/config.json').read_text(encoding='utf-8'))
    assert len(bundle['paths']) >= 42, 'storybook bundle is empty or incomplete'
    assert any(path[0] == 'level-previews' for path in bundle['paths'].values()), 'level preview atlas missing from subpackage'
    for i in range(1,7):
        assert any(path[0] == f'endless-{i}' for path in bundle['paths'].values()), f'endless-{i} missing'
    for name in ['first-screen.js', 'moon-startup.jpg']:
        assert (BUILD / name).read_bytes() == (ROOT / 'build-templates/wechatgame' / name).read_bytes(), name
    assert (ROOT / 'assets/art/startup-moon.jpg').read_bytes() == (BUILD / 'moon-startup.jpg').read_bytes()
    files = [p for p in BUILD.rglob('*') if p.is_file()]
    retired_assets = ['90b38067-3117-4c85-9f35-ced334cd4ec2', 'dcf85e3d-4a75-4f75-af59-7e9259784d19']
    for name in ['moon-sky.jpg', 'splash-moon.png']:
        assert not (ROOT / 'assets/art' / name).exists(), 'retired startup asset still exists: ' + name
    assert not any(p.name.startswith(tuple(retired_assets)) for p in files), 'retired startup art shipped in build'
    script = (BUILD / 'assets/main/index.js').read_text(encoding='utf-8')
    assert 'Startup Percent' in script and 'Loading Heading' not in script and 'Loading Hint' not in script
    subroots = [p['root'] for p in bundles]
    package_sizes = {p['name']: sum(f.stat().st_size for f in files
                                  if f.relative_to(BUILD).as_posix().startswith(p['root'])) for p in bundles}
    main_size = sum(f.stat().st_size for f in files
                    if not any(f.relative_to(BUILD).as_posix().startswith(r) for r in subroots))
    assert main_size < 4 * 1024 * 1024, 'main package exceeds 4 MiB'
    assert all(size < 4 * 1024 * 1024 for size in package_sizes.values())
    assert project['appid'] == 'wx8a688a48f607672d' and project['compileType'] == 'game'
    report = {'appid': project['appid'], 'main_bytes': main_size, 'subpackages': package_sizes,
              'startup_template_persisted': True, 'retired_startup_removed': True,
              'startup_sizes': [], 'progress_labels': [], 'errors': []}

    class Quiet(SimpleHTTPRequestHandler):
        def log_message(self, *_args):
            pass

    server = ThreadingHTTPServer(('127.0.0.1', 8176), partial(Quiet, directory=str(BUILD)))
    Thread(target=server.serve_forever, daemon=True).start()
    OUT.mkdir(parents=True, exist_ok=True)
    try:
        with sync_playwright() as p:
            browser = p.chromium.launch(executable_path=r'C:\Program Files\Google\Chrome\Application\chrome.exe',
                                       headless=True, args=['--no-sandbox'])
            for width, height in [(390, 844), (768, 1024)]:
                page = browser.new_page(viewport={'width': width, 'height': height})
                page.on('pageerror', lambda error: report['errors'].append(str(error)))
                page.goto('http://127.0.0.1:8176/')
                page.set_content(f'<style>body{{margin:0}}canvas{{display:block}}</style>'
                                 f'<canvas id="startup" width="{width}" height="{height}"></canvas>')
                page.evaluate('window.canvas=document.querySelector("canvas");window.module={exports:{}}')
                page.evaluate('''() => {
                    window.progressLabels = [];
                    const fillText = CanvasRenderingContext2D.prototype.fillText;
                    CanvasRenderingContext2D.prototype.fillText = function(text, ...args) {
                        progressLabels.push(text);
                        return fillText.call(this, text, ...args);
                    };
                }''')
                page.add_script_tag(path=str(BUILD / 'first-screen.js'))
                page.evaluate('''async () => {
                    await Promise.race([module.exports.start('default','default','false'),
                      new Promise((_, reject) => setTimeout(() => reject(new Error('startup timeout')), 5000))]);
                    await module.exports.setProgress(.65);
                    await module.exports.setProgress(.4);
                }''')
                assert page.evaluate('window.__moonStartupProgress') == .65, 'progress must never reset'
                assert page.evaluate('progressLabels[progressLabels.length - 1]') == '65%'
                page.locator('canvas').screenshot(path=str(OUT / f'startup-{width}x{height}.png'))
                page.evaluate('module.exports.end()')
                assert page.evaluate('window.__moonStartupProgress') == .65, 'scene must finish the remaining load'
                report['progress_labels'].append(page.evaluate('progressLabels'))
                report['startup_sizes'].append([width, height])
                page.close()
            browser.close()
        assert not report['errors'], report['errors']
    finally:
        server.shutdown()
        (OUT / 'wechat-build-report.json').write_text(json.dumps(report, indent=2), encoding='utf-8')
    print(json.dumps(report, indent=2))


if __name__ == '__main__':
    main()
