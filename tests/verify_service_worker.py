#!/usr/bin/env python3
"""Real served-path proof for sw.js: index.html + <script type=module> over http://localhost.

Guards two promises of the offline cache:
1. Freshness: once the service worker controls the page, an updated game.js must reach the
   player on the next online reload (no stale build pinned forever by cache-first).
2. Offline: after the server goes away, a reload still boots the game from cache.
3. Isolation: only declared public shell assets enter the game cache. Private responses,
   API/query requests and other origin caches remain separate.

Local Chromium != physical Android WebView, Capacitor packaging, or production CDN headers.
"""
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright
import json
import os
import shutil
import subprocess
import tempfile
import threading

ROOT = Path(__file__).resolve().parents[1]
subprocess.run(['node', str(ROOT / 'tests/verify_service_worker_order.mjs')], check=True)
FILES = ['index.html', 'src/game.js', 'src/styles.css', 'assets/icon.svg', 'assets/icon-192.png',
         'assets/icon-512.png', 'manifest.webmanifest', 'sw.js']
BOOTED = 'window.__imInYoCityDebug && window.__imInYoCityDebug().frames > 3'


class NoStoreHandler(SimpleHTTPRequestHandler):
    """Isolate service-worker policy from browser HTTP-cache heuristics."""
    private_styles = False
    redirect_styles = None
    styles_status = 200
    range_seen = None

    def end_headers(self):
        private = self.path.startswith('/api/') or (self.path == '/src/styles.css' and self.private_styles)
        self.send_header('Cache-Control', 'private, no-store' if private else 'no-cache')
        super().end_headers()

    def do_GET(self):
        if self.path == '/api/private-fixture':
            self.send_response(200)
            self.send_header('Content-Type', 'application/json')
            self.end_headers()
            self.wfile.write(b'{"synthetic":"private fixture only"}')
            return
        if self.path == '/src/styles.css':
            if self.redirect_styles:
                self.send_response(302)
                self.send_header('Location', self.redirect_styles)
                self.end_headers()
                return
            if self.styles_status != 200:
                self.send_response(self.styles_status)
                self.end_headers()
                return
            if self.headers.get('Range'):
                NoStoreHandler.range_seen = self.headers['Range']
                data = (Path(self.directory) / 'src/styles.css').read_bytes()
                self.send_response(206)
                self.send_header('Content-Type', 'text/css')
                self.send_header('Content-Range', f'bytes 0-2/{len(data)}')
                self.end_headers()
                self.wfile.write(data[:3])
                return
        super().do_GET()

    def log_message(self, *args):
        pass


site = Path(tempfile.mkdtemp(prefix='iiyc-sw-'))
for rel in FILES:
    (site / rel).parent.mkdir(parents=True, exist_ok=True)
    shutil.copy2(ROOT / rel, site / rel)
(site / 'cache-fixture.html').write_text('<!doctype html><title>Synthetic offline cache fixture</title>', encoding='utf-8')

server = ThreadingHTTPServer(('127.0.0.1', 0), partial(NoStoreHandler, directory=str(site)))
threading.Thread(target=server.serve_forever, daemon=True).start()
# Independent local origin with no CORS grant, standing in for a sign-in
# redirect. No external authentication service is contacted.
redirect_server = ThreadingHTTPServer(('127.0.0.1', 0), partial(NoStoreHandler, directory=str(site)))
threading.Thread(target=redirect_server.serve_forever, daemon=True).start()
# Hostname must be "localhost": game.js only registers the worker on https: or localhost.
url = f'http://localhost:{server.server_address[1]}/'

try:
    with sync_playwright() as p:
        chromium = os.getenv('CHROMIUM_PATH') or ('/usr/bin/chromium' if Path('/usr/bin/chromium').exists() else None)
        launch_options = {'headless': True}
        if chromium:
            launch_options['executable_path'] = chromium
        browser = p.chromium.launch(**launch_options)
        context = browser.new_context(viewport={'width': 390, 'height': 844}, is_mobile=True, has_touch=True)
        page = context.new_page()
        errors = []
        page.on('pageerror', lambda e: errors.append(str(e)))

        # Establish synthetic unrelated and legacy entries before the game
        # worker activates. They must not be deleted or used as game fallbacks.
        page.goto(url + 'cache-fixture.html', wait_until='load')
        page.evaluate("""async () => {
          await (await caches.open('unrelated-fixture-cache')).put('/other-app-fixture', new Response('synthetic unrelated fixture'));
          await (await caches.open('im-in-yo-city-v2')).put('/api/legacy-private-fixture', new Response('synthetic old cache fixture'));
        }""")
        page.goto(url, wait_until='load')
        page.wait_for_function(BOOTED, timeout=10000)
        page.wait_for_function('navigator.serviceWorker.controller !== null', timeout=10000)
        scope = page.evaluate('navigator.serviceWorker.ready.then(r => r.scope)')

        # Successful private/no-store, arbitrary and query-bearing requests
        # bypass the worker and never enter the static shell.
        statuses = page.evaluate("""async () => Promise.all([
          '/api/private-fixture','/src/game.js?fixture=private','/cache-fixture.html'
        ].map(path=>fetch(path).then(response=>response.status)))""")
        assert statuses == [200, 200, 200], statuses
        cache_state = page.evaluate("""async () => ({
          names: (await caches.keys()).sort(),
          urls: (await (await caches.open('im-in-yo-city-static-v3')).keys()).map(r=>new URL(r.url).pathname+new URL(r.url).search).sort()
        })""")
        expected_paths = sorted(['/','/index.html','/src/game.js','/src/styles.css','/manifest.webmanifest',
                                 '/assets/icon.svg','/assets/icon-192.png','/assets/icon-512.png'])
        assert cache_state['names'] == ['im-in-yo-city-static-v3','im-in-yo-city-v2','unrelated-fixture-cache'], cache_state
        assert cache_state['urls'] == expected_paths, cache_state

        # A previously public allowlisted asset is revocable by its provider.
        # An online private/no-store response must not replace or leave behind
        # an offline copy, and the application can re-cache after public recovery.
        NoStoreHandler.private_styles = True
        # An explicit request no-store remains a network-only caller choice;
        # it cannot populate or evict the application's public static cache.
        assert page.evaluate("fetch('/src/styles.css',{cache:'no-store'}).then(r=>r.status)") == 200
        assert page.evaluate("caches.match('/src/styles.css',{cacheName:'im-in-yo-city-static-v3'}).then(Boolean)")
        assert page.evaluate("fetch('/src/styles.css').then(r=>r.status)") == 200
        assert not page.evaluate("caches.match('/src/styles.css',{cacheName:'im-in-yo-city-static-v3'}).then(Boolean)")
        NoStoreHandler.private_styles = False
        assert page.evaluate("fetch('/src/styles.css').then(r=>r.status)") == 200
        assert page.evaluate("caches.match('/src/styles.css',{cacheName:'im-in-yo-city-static-v3'}).then(Boolean)")

        # A redirect is an authoritative response, not a network-offline
        # signal. A cross-origin CORS denial must never reveal cached CSS.
        NoStoreHandler.redirect_styles = f'http://127.0.0.1:{redirect_server.server_address[1]}/cache-fixture.html'
        assert page.evaluate("fetch('/src/styles.css').then(()=>false,()=>true)"), 'Redirect was masked by stale cache'
        assert not page.evaluate("caches.match('/src/styles.css',{cacheName:'im-in-yo-city-static-v3'}).then(Boolean)")
        NoStoreHandler.redirect_styles = None
        assert page.evaluate("fetch('/src/styles.css').then(r=>r.status)") == 200
        for status in [404, 410]:
            NoStoreHandler.styles_status = status
            assert page.evaluate("fetch('/src/styles.css').then(r=>r.status)") == status
            assert not page.evaluate("caches.match('/src/styles.css',{cacheName:'im-in-yo-city-static-v3'}).then(Boolean)")
            NoStoreHandler.styles_status = 200
            assert page.evaluate("fetch('/src/styles.css').then(r=>r.status)") == 200
        assert page.evaluate("fetch('/src/styles.css',{headers:{Range:'bytes=0-2'}}).then(r=>r.status)") == 206
        assert NoStoreHandler.range_seen == 'bytes=0-2'
        assert page.evaluate("caches.match('/src/styles.css',{cacheName:'im-in-yo-city-static-v3'}).then(r=>r.status)") == 200

        # Ship an update while the worker controls the page.
        game = site / 'src/game.js'
        game.write_text(game.read_text(encoding='utf-8') + "\nwindow.__swBuildProbe='fresh';\n", encoding='utf-8')
        page.reload(wait_until='load')
        page.wait_for_function(BOOTED, timeout=10000)
        probe = page.evaluate('window.__swBuildProbe || null')
        assert page.evaluate('navigator.serviceWorker.controller !== null'), 'Worker lost control after reload'
        assert probe == 'fresh', 'Service worker served a stale game.js after an update (cache-first pin)'

        # Server gone: the cached shell must still boot the updated game.
        server.shutdown()
        server.server_close()
        # Stopping a test server alone does not prove Chromium disabled its
        # network transport. Explicitly put the entire context offline too.
        context.set_offline(True)
        assert page.evaluate('navigator.onLine === false'), 'Browser context is not actually offline'
        offline_response = page.reload(wait_until='load')
        assert offline_response and offline_response.from_service_worker, 'Offline shell did not come from the service worker'
        page.wait_for_function(BOOTED, timeout=10000)
        offline_probe = page.evaluate('window.__swBuildProbe || null')
        assert offline_probe == 'fresh', 'Offline reload did not boot the last fetched build'
        unknown_paths = [
          '/api/private-fixture','/api/legacy-private-fixture','/src/game.js?fixture=private',
          '/cache-fixture.html','/other-app-fixture'
        ]
        unknown_responses = []
        def observe_unknown(response):
            parsed = urlsplit(response.url)
            path = parsed.path + ('?' + parsed.query if parsed.query else '')
            if path in unknown_paths:
                unknown_responses.append({'path': path, 'status': response.status,
                                          'fromServiceWorker': response.from_service_worker})
        page.on('response', observe_unknown)
        try:
            unknown_results = page.evaluate("""async paths => Promise.all(paths.map(async path=>{
              try {const response=await fetch(path,{cache:'no-store'});return {path,rejected:false,status:response.status};}
              catch(error){return {path,rejected:true,error:error.name};}
            }))""", unknown_paths)
        finally:
            page.remove_listener('response', observe_unknown)
        assert not any(response['fromServiceWorker'] for response in unknown_responses), (
            f'Unknown request was served by the service worker: {unknown_responses}'
        )
        assert all(result['rejected'] for result in unknown_results), (
            f'Unknown request unexpectedly returned while offline: {unknown_results}; '
            f'network/HTTP-cache vs worker responses: {unknown_responses}'
        )
        assert page.evaluate("""async()=> (await (await caches.open('im-in-yo-city-static-v3')).keys())
            .map(r=>new URL(r.url).pathname+new URL(r.url).search).sort()""") == expected_paths
        page.locator('#playMuted').click()
        page.wait_for_function('window.__imInYoCityDebug().started', timeout=5000)
        page.keyboard.press('e')
        assert page.evaluate('window.__imInYoCityDebug().stage') == 1, 'Offline gameplay interaction failed'
        assert not errors, f'JavaScript exceptions: {errors}'
        browser.close()
finally:
    try:
        server.shutdown()
        server.server_close()
    except Exception:
        pass
    redirect_server.shutdown()
    redirect_server.server_close()
    shutil.rmtree(site, ignore_errors=True)

print(json.dumps({'status': 'PASS', 'source': 'served http://localhost, module script, real service worker',
                  'scope': scope, 'updatedBuildServedOnline': probe == 'fresh', 'offlineBoot': offline_probe == 'fresh',
                  'offlineGameplay': True, 'publicStaticOnly': True, 'unrelatedCachePreserved': True,
                  'privateResponseNotCached': True, 'legacyCacheNeverServed': True,
                  'redirectNeverMasked': True, 'removedStaticNeverServed': True, 'rangePassThrough': True,
                  'browserTransportOffline': True, 'unknownRequestsRejected': unknown_results,
                  'limits': 'Chromium only; Android WebView/Capacitor and production cache headers NOT verified'}, indent=2))
