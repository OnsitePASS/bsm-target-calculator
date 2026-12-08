#!/usr/bin/env python3
"""Build the Blind Spot Target Calculator into one offline page.

Inlines src/app.css, solver.js, vin.js, app.js, vehicles.json and the car picture (src/car.webp.b64)
into src/app.html, writes index.html next to this file, and copies the icons from icons/ beside it.

    python3 build.py                      (Mac / Linux)
    py build.py                           (Windows)
    BUILD_OUT=/tmp/bsm.html python3 build.py   (write the page somewhere else)
"""
import base64, json, os, shutil
here = os.path.dirname(os.path.abspath(__file__))
src = os.path.join(here, 'src')
rd = lambda n: open(os.path.join(src, n), encoding='utf-8').read()
html = rd('app.html')
veh = json.load(open(os.path.join(src, 'vehicles.json'), encoding='utf-8'))
# src/car.webp.b64 is the car picture (car.webp) kept as base64 text so it can live in the repo as text.
img = ''.join(open(os.path.join(src, 'car.webp.b64'), encoding='ascii').read().split())
# Calibration of src/car.webp (406 x 860 px crop of a generic top-view sedan photo):
# centerline x=202.5, front bumper edge y=10, rear bumper edge y=850, max body half-width 172.5 px (no mirrors).
cal = {"w": 406, "h": 860, "centerPx": 202.5, "frontPx": 10, "rearPx": 850, "halfWidthPx": 172.5}
for key, val in [('/*__CSS__*/', rd('app.css')), ('/*__SOLVER__*/', rd('solver.js')), ('/*__VIN__*/', rd('vin.js')),
                 ('/*__APP__*/', rd('app.js')), ('/*__VEHICLES__*/', json.dumps(veh, ensure_ascii=False)),
                 ('/*__CARIMG__*/', img), ('/*__CARCAL__*/', json.dumps(cal))]:
    assert key in html, key
    html = html.replace(key, val)
out = os.environ.get('BUILD_OUT') or os.path.join(here, 'index.html')
os.makedirs(os.path.dirname(os.path.abspath(out)), exist_ok=True)
with open(out, 'w', encoding='utf-8', newline='\n') as fh:
    fh.write(html)
# Icons: picture files are kept as base64 text (*.b64) in the repo; they are decoded here.
for icon in os.listdir(os.path.join(here, 'icons')):
    src_icon, dst_dir = os.path.join(here, 'icons', icon), os.path.dirname(os.path.abspath(out))
    if icon.endswith('.b64'):
        with open(os.path.join(dst_dir, icon[:-4]), 'wb') as fh:
            fh.write(base64.b64decode(open(src_icon, encoding='ascii').read()))
    else:
        shutil.copyfile(src_icon, os.path.join(dst_dir, icon))
print('wrote', out, len(html.encode('utf-8')), 'bytes')
