#!/usr/bin/env python3
"""Cinema View changes real WebGL shading and preserves gameplay controls."""
from pathlib import Path
from playwright.sync_api import sync_playwright
import json
import os

ROOT = Path(__file__).resolve().parents[1]
ART = ROOT / 'artifacts'
ART.mkdir(exist_ok=True)
html = (ROOT / 'index.html').read_text(encoding='utf-8')
css = (ROOT / 'src/styles.css').read_text(encoding='utf-8')
js = (ROOT / 'src/game.js').read_text(encoding='utf-8')
page_html = html.replace('<link rel="stylesheet" href="./src/styles.css">', '<style>' + css + '</style>').replace(
    '<script type="module" src="./src/game.js"></script>', '<script>' + js + '</script>')
D = 'window.__imInYoCityDebug()'
VIEWS = [('desktop', {'width': 1280, 'height': 720}, False),
         ('phone-portrait', {'width': 390, 'height': 844}, True),
         ('phone-landscape', {'width': 844, 'height': 390}, True)]


def visible(page, sel):
    el = page.locator(sel)
    return el.count() > 0 and el.first.is_visible()


def hit(a, b):
    return a and b and a['x'] < b['x'] + b['width'] and b['x'] < a['x'] + a['width'] and \
        a['y'] < b['y'] + b['height'] and b['y'] < a['y'] + a['height']


out = {}
with sync_playwright() as p:
    chromium = os.getenv('CHROMIUM_PATH') or ('/usr/bin/chromium' if Path('/usr/bin/chromium').exists() else None)
    launch_options = {'headless': True}
    if chromium:
        launch_options['executable_path'] = chromium
    browser = p.chromium.launch(**launch_options)
    for name, vp, touch in VIEWS:
        ctx = browser.new_context(viewport=vp, is_mobile=touch, has_touch=touch, device_scale_factor=1)
        page = ctx.new_page()
        errors = []
        page.on('pageerror', lambda e: errors.append(str(e)))
        page.set_content(page_html, wait_until='domcontentloaded')
        page.wait_for_function('window.__imInYoCityDebug && ' + D + '.frames > 3', timeout=10000)
        page.locator('#playMuted').click()
        page.wait_for_function(D + '.started')
        page.evaluate('player.x=0;player.z=30;cameraYaw=0;camPos=null')
        page.wait_for_timeout(600)
        normal = page.evaluate(D)
        assert normal['cinema'] is False and visible(page, '#cinemaBtn'), f'{name}: no Cinema View entry point'
        assert normal['webgl'], f'{name}: real WebGL required for shader proof'
        # Compare actual GPU framebuffer at the same pose and resolution.
        samples = page.evaluate("""() => {
          const capture = () => {
            renderer();
            const pixels = new Uint8Array(canvas.width * canvas.height * 4);
            gl.readPixels(0, 0, canvas.width, canvas.height, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
            let sum = 0, colored = 0;
            for (let i = 0; i < pixels.length; i += 64) {
              sum = (sum + (pixels[i] * 3 + pixels[i+1] * 5 + pixels[i+2] * 7) * (i % 997 + 1)) % 2147483647;
              if (pixels[i+3] && (pixels[i] || pixels[i+1] || pixels[i+2])) colored++;
            }
            return {sum, colored, width:canvas.width, height:canvas.height};
          };
          const dt = renderDt;
          try {
            renderDt = 0;
            const before = capture();
            setCinema(true);
            const after = capture();
            setCinema(false);
            return {before, after};
          } finally { renderDt = dt; }
        }""")
        assert samples['before']['colored'] and samples['after']['colored'], (name, samples)
        assert samples['before']['width'] == samples['after']['width'] and samples['before']['height'] == samples['after']['height'], (name, samples)
        assert samples['before']['sum'] != samples['after']['sum'], f'{name}: no framebuffer shading change'
        if touch:
            page.locator('#cinemaBtn').click()
        else:
            page.keyboard.press('c')
        page.wait_for_function(D + '.cinema === true', timeout=3000)
        page.wait_for_timeout(600)
        cine = page.evaluate(D)
        for selector in ['.hud-tools', '#chapter', '#controls', '#mini-wrap']:
            assert visible(page, selector), f'{name}: controls hidden: {selector}'
        assert not visible(page, '#letterboxTop') and not visible(page, '#letterboxBottom')
        assert page.locator('#cinemaBtn').get_attribute('aria-pressed') == 'true'
        assert abs(cine['camPos'][1] - normal['camPos'][1]) < .6, f'{name}: camera changed unexpectedly'
        f0 = page.evaluate(D + '.frames')
        page.wait_for_timeout(300)
        assert page.evaluate(D + '.frames') > f0, f'{name}: game froze'
        page.screenshot(path=str(ART / f'cinema-{name}.png'))
        page.locator('#cinemaBtn').click()
        page.wait_for_function(D + '.cinema === false', timeout=3000)
        assert page.locator('#cinemaBtn').get_attribute('aria-pressed') == 'false'
        r = {'framebuffer': samples, 'hudPreserved': True}
        if not touch:
            page.keyboard.press('c'); page.wait_for_function(D + '.cinema === true')
            page.keyboard.press('Escape'); page.wait_for_function(D + '.cinema === false')
        assert not errors, f'{name}: JavaScript exceptions {errors}'
        out[name] = r
        ctx.close()
    browser.close()
print(json.dumps({'status': 'PASS', 'views': out}, indent=1))
