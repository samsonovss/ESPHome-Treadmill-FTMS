#!/usr/bin/env python3
"""Deterministic offline single-document/header generator; no remote assets."""
import hashlib
import json
import subprocess
from pathlib import Path
p = Path(__file__).resolve().parent
# Generate Nextion standards from these same canonical web definitions.
subprocess.run(['node',str(p.parent/'tools/nextion-history/generate-builtins.cjs')],cwd=p.parent,check=True)
# 17.10: built-in routes removed from the firmware — the page only knows routes saved on the treadmill
map_profiles = {'options':['None'],'routes':{}}
html = (p/'index.html').read_text()
preview_locales = {file.stem:json.loads(file.read_text()) for file in sorted((p/'locales').glob('*.json'))}
for code, catalog in preview_locales.items():
    if catalog.get('lang') != code or catalog.get('dir') not in ('ltr', 'rtl') or type(catalog.get('preview')) is not bool:
        raise ValueError(f'Invalid language catalog: {code}')
locales = {key:value for key,value in preview_locales.items() if not value['preview']}
source_keys = locales['ru']['messages'].keys()
demo_locales = {key:{**value, 'preview': False} for key,value in preview_locales.items()
                if value.get('listed',True) and value['messages'].keys() == source_keys}
for code, catalog in locales.items():
    if catalog['messages'].keys() != locales['en']['messages'].keys():
        raise ValueError(f'Cannot ship an incomplete language catalog: {code}')
import re
def embed_locales(catalogs):
    keys = list(source_keys)  # Keep the canonical order used for legacy fragment matching.
    pack = {code:{**catalog, 'messages':[catalog['messages'][key] for key in keys]}
            for code,catalog in catalogs.items()}
    data = json.dumps([keys,pack],ensure_ascii=False,separators=(',',':')).replace('<', '\\u003c')
    return ('const LOCALES = (([keys, catalogs]) => {\n'
            '  for (const catalog of Object.values(catalogs)) {\n'
            '    const texts = catalog.messages;\n'
            '    catalog.messages = Object.fromEntries(keys.map((key, i) => [key, texts[i]]));\n'
            '  }\n'
            '  return catalogs;\n'
            '})('+data+');\n'+(p/'i18n.js').read_text())
locales_js=embed_locales(locales)
_c=(p/'preview'/'concept'/'index.html').read_text()
_css=re.sub(r'(?<![\w.#-])body\{',':host{display:block;',re.sub(r'(?<![\w.#-]):root\{',':host{',re.search(r'<style>(.*?)</style>',_c,re.S).group(1)))
_body=re.search(r'<body>(.*?)<script>',_c,re.S).group(1)
_js=re.search(r'<script>(.*?)</script>',_c,re.S).group(1).replace("'use strict';",'').replace('document.getElementById(id)','__root.getElementById(id)').replace('document.documentElement','__host')
_css+='\n'+(p/'scenic/hud.css').read_text()
concept_js='// Concept training page (preview/concept/index.html), embedded 1:1 in a shadow root. DEMO data only.\nconst ConceptPage={mount(host,__api){const __root=host.attachShadow({mode:"open"}),__host=host;__root.innerHTML="<style>"+'+json.dumps(_css)+'+"</style>"+'+json.dumps(_body)+';\n'+_js+'\n}};\n'
# V120 is not parsed or transferred until the user switches to 3D.
from scenic.bundle import pack
import gzip as _gz
_scenic=pack()
_asset='/scenic-v120-'+hashlib.sha256(_scenic).hexdigest()[:16]+'.js'
_bridge=(p/'scenic/bridge.js').read_text().replace('__SCENIC_ASSET__',_asset)
(p/'generated').mkdir(exist_ok=True)
(p/'generated'/ _asset[1:]).write_bytes(_scenic)
for marker, body in [('STYLE',(p/'style.css').read_text()),
                     ('LOCALES',locales_js),
                     ('THEME',(p/'theme.js').read_text()),
                     ('CONTROLS',(p/'diag.js').read_text()+'\n'+(p/'controls.js').read_text()),
                     ('DATA','const MAP_PROFILES = '+json.dumps(map_profiles,ensure_ascii=False,separators=(',',':'))+';\n'+(p/'fit.js').read_text()+'\n'+(p/'history.js').read_text()),
                     ('PAGE',(p/'route-motion.js').read_text()+'\n'+_bridge+'\n'+(p/'routes-lib.js').read_text()+'\n'+(p/'routes-map.js').read_text()+'\n'+concept_js+'\n'+(p/'concept-live.js').read_text()),
                     ('APP',(p/'profiles.js').read_text()+'\n'+(p/'settings.js').read_text()+'\n'+(p/'language-menu.js').read_text()+'\n'+(p/'app.js').read_text())]:
    assert html.count('/*'+marker+'*/') == 1
    html = html.replace('/*'+marker+'*/', body)
assert ')TREADUI"' not in html
PWA_HEAD='<link rel="manifest" href="/manifest.webmanifest"><link rel="apple-touch-icon" href="/apple-touch-icon.png"><meta name="theme-color" content="#0d0f13"><meta name="apple-mobile-web-app-capable" content="yes"><meta name="mobile-web-app-capable" content="yes"><meta name="apple-mobile-web-app-status-bar-style" content="black"><meta name="apple-mobile-web-app-title" content="Treadmill">'
assert html.count('<title>Treadmill</title>')==1
html=html.replace('<title>Treadmill</title>',PWA_HEAD+'<title>Treadmill</title>',1)
import gzip as _gz
_raw=_gz.compress(html.encode('utf-8'),compresslevel=9,mtime=0)
_ver=hashlib.sha1(_raw).hexdigest()[:16]
# PWA files (web-ui/pwa): manifest, icons, install-only service worker; served as-is by the handler below.
_pwa=[('/manifest.webmanifest','application/manifest+json','manifest.webmanifest'),('/sw.js','text/javascript; charset=utf-8','sw.js'),
      ('/icon-192.png','image/png','icon-192.png'),('/icon-512.png','image/png','icon-512.png'),('/apple-touch-icon.png','image/png','apple-touch-icon.png')]
_arr=lambda b:','.join(('\n' if i%32==0 else '')+str(x) for i,x in enumerate(b))
pwa_arrays='static const uint8_t SCENIC_GZ[] = {'+_arr(_gz.compress(_scenic,compresslevel=9,mtime=0))+'};\n'
pwa_arrays+=''.join(f'static const uint8_t PWA_{i}[] = {{{_arr((p/"pwa"/f).read_bytes())}}};\n' for i,(_,_,f) in enumerate(_pwa))
pwa_table='static const PwaFile PWA_FILES[] = {'+','.join(f'{{"{u}","{t}",PWA_{i},sizeof(PWA_{i})}}' for i,(u,t,_) in enumerate(_pwa))+'};'
gz_bytes=','.join(('\n' if i%32==0 else '')+str(b) for i,b in enumerate(_raw))
header = '''// GENERATED by generate.py; edit web-ui source files instead.
#pragma once
#include "esphome/components/web_server_base/web_server_base.h"
namespace treadmill_web {
// gzip of the page (browsers inflate it themselves): ~3x less flash and Wi-Fi time than raw HTML.
static const uint8_t DASHBOARD_GZ[] = {'''+gz_bytes+'''};
struct PwaFile { const char *url; const char *type; const uint8_t *data; size_t size; };
'''+pwa_arrays+pwa_table+'''
static const char DASHBOARD_ETAG[] = "\\"'''+_ver+'''\\"";
// "/" = tiny loader (never cached, ~0.5 KB); it fetches "/ui?v=<build>", which the browser keeps for a year.
// New firmware → new build hash → new URL → downloaded once. (ESPHome's IDF server cannot answer 304.)
static const char DASHBOARD_STUB[] = R"TREADSTUB(<!doctype html><html lang="ru"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'''+PWA_HEAD+'''<title>Treadmill</title><body style="margin:0;background:#0d0f13;color:#8a93a3;font:14px system-ui;display:grid;place-items:center;height:100vh"><div id="l">Загрузка…</div><script>
if(window.isSecureContext&&navigator.serviceWorker)navigator.serviceWorker.register('/sw.js').catch(()=>{});
fetch('/ui?v='''+_ver+'''',{cache:'force-cache'}).then(r=>{if(!r.ok)throw Error(r.status);return r.text();}).then(h=>{document.open();document.write(h);document.close();}).catch(e=>{document.getElementById('l').innerHTML='Не удалось загрузить интерфейс ('+e.message+') · <a href="/" style="color:#4da3ff">ещё раз</a>';});
</script>)TREADSTUB";
class DashboardHandler : public AsyncWebHandler {
 public:
  bool canHandle(AsyncWebServerRequest *request) const override {
    char buffer[AsyncWebServerRequest::URL_BUF_SIZE];
    auto url = request->url_to(buffer);
    if (request->method() != HTTP_GET) return false;
    if (url == "/" || url == "/ui" || url == "'''+_asset+'''") return true;
    for (const auto &f : PWA_FILES) if (url == f.url) return true;
    return false;
  }
  void handleRequest(AsyncWebServerRequest *request) override {
    char buffer[AsyncWebServerRequest::URL_BUF_SIZE];
    auto url = request->url_to(buffer);
    if (url == "'''+_asset+'''") {
      auto *r = request->beginResponse(200, "text/javascript; charset=utf-8", SCENIC_GZ, sizeof(SCENIC_GZ));
      r->addHeader("Content-Encoding", "gzip");
      r->addHeader("Content-Security-Policy", "default-src 'none'; connect-src https://overpass-api.de https://s3.amazonaws.com/elevation-tiles-prod/terrarium/");
      r->addHeader("Cache-Control", "public, max-age=31536000, immutable");
      r->addHeader("X-Content-Type-Options", "nosniff");
      request->send(r);
      return;
    }
    for (const auto &f : PWA_FILES) {
      if (url != f.url) continue;
      auto *r = request->beginResponse(200, f.type, f.data, f.size);
      r->addHeader("Cache-Control", "no-cache");  // small; always revalidated so icon/manifest changes show up
      r->addHeader("X-Content-Type-Options", "nosniff");
      request->send(r);
      return;
    }
    const bool stub = url == "/";
    auto *response = stub
        ? request->beginResponse(200, "text/html; charset=utf-8", (const uint8_t *) DASHBOARD_STUB, sizeof(DASHBOARD_STUB) - 1)
        : request->beginResponse(200, "text/html; charset=utf-8", DASHBOARD_GZ, sizeof(DASHBOARD_GZ));
    if (!stub) response->addHeader("Content-Encoding", "gzip");
    response->addHeader("Cache-Control", stub ? "no-store" : "public, max-age=31536000, immutable");
    response->addHeader("X-Content-Type-Options", "nosniff");
    response->addHeader("Content-Security-Policy", "default-src 'none'; script-src 'self' 'unsafe-inline' https://unpkg.com; style-src 'unsafe-inline' https://unpkg.com; img-src 'self' blob: https://tile.openstreetmap.org https://unpkg.com https://cdn.zwift.com data:; manifest-src 'self'; worker-src 'self'; connect-src 'self' https://overpass-api.de https://s3.amazonaws.com/elevation-tiles-prod/terrarium/ https://brouter.de https://nominatim.openstreetmap.org https://api.open-meteo.com https://raw.githubusercontent.com https://api.github.com; base-uri 'none'; form-action 'none'; frame-ancestors 'none'");
    request->send(response);
  }
};
inline DashboardHandler dashboard_handler;
inline bool handler_registered = false;
inline void register_web_handler() {
  if (handler_registered || esphome::web_server_base::global_web_server_base == nullptr) return;
  esphome::web_server_base::global_web_server_base->add_handler(&dashboard_handler);
  handler_registered = true;
}
} // namespace treadmill_web
'''
(p/'generated').mkdir(exist_ok=True)
# Demo build (GitHub Pages): the same page + demo/mock.js, a virtual treadmill that answers /events and the API in the browser.
_core=p.parent/'esphome'/'packages'/'00-core.yaml'
_ver=re.search(r'version:\s*"([^"]+)"',_core.read_text()).group(1) if _core.exists() else 'demo'
_mock=(p/'demo'/'mock.js').read_text().replace('/*DEMO_ENTITIES*/[]',(p/'demo'/'entities.json').read_text().strip()).replace("/*DEMO_VERSION*/''",json.dumps(_ver)).replace('/*DEMO_HISTORY*/[]',(p/'demo'/'history.json').read_text().strip()).replace('/*DEMO_ROUTES*/{}',(p/'demo'/'routes.json').read_text().strip())
assert html.count('<head>')==1 and '</script' not in _mock
assert html.count(locales_js)==1
# Pages serves this file below a repository subpath, unlike the ESP32 root.
demo=html.replace(_asset, './'+_asset[1:]).replace(locales_js,embed_locales(demo_locales),1).replace('<head>','<head><script>'+_mock+'</script>',1)
(p/'generated/demo.html').write_text(demo)
(p/'generated/language-preview.html').write_text(demo)
(p/'generated/index.html').write_text(html)
# Standalone concept preview also receives the catalogs; the source is a template.
(p/'generated/concept.html').write_text(_c.replace('<script>','<script>'+locales_js+'</script><script>',1))
# The firmware includes the header from esphome/ (next to treadmill.yaml) in the repository; elsewhere it stays in generated/.
out = p.parent/'esphome' if (p.parent/'esphome'/'packages').is_dir() else p/'generated'
(out/'treadmill_dashboard.h').write_text(header)
print(f'Generated offline HTML {len(html.encode())} bytes; header {len(header.encode())} bytes')
