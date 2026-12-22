#!/usr/bin/env python3
"""Record the "How it works" video with tour-kit.

Needs: Python 3.9+, `pip install playwright`, `playwright install chromium`, ffmpeg on PATH.
Example:
  python3 record_tour.py --url "http://127.0.0.1:5317/?demo=1" --look dark
Writes site/tour/tour-<look>.mp4 (H.264), .webm (VP9, for browsers without H.264), .jpg (poster), .vtt (captions) and .cues.json (when each step starts, in seconds).
"""
import argparse, json, os, re, shutil, subprocess, sys, tempfile, time
from playwright.sync_api import sync_playwright

here = os.path.dirname(os.path.abspath(__file__))
a = argparse.ArgumentParser()
a.add_argument('--url', required=True, help='the app in demo mode with the sample posts')
a.add_argument('--look', choices=['light', 'dark'], required=True)
a.add_argument('--steps', default=os.path.join(here, 'steps.json'))
a.add_argument('--tour', default=os.path.join(here, 'app-tour.json'), help='captions and the text to type')
a.add_argument('--out', default=os.path.join(here, '..', '..', 'site', 'tour'))
a.add_argument('--setup-js', default='', help='JS run after load, e.g. to switch the look')
a.add_argument('--crf', default='26')
o = a.parse_args()
if not shutil.which('ffmpeg'): sys.exit('ffmpeg is not on PATH')
S = json.load(open(o.steps)); T = json.load(open(o.tour)); W, H = S.get('size', [1280, 800])
ask = re.search(r"'([^']+)'", T['tour'][0]['action']).group(1)
os.makedirs(o.out, exist_ok=True); tmp = tempfile.mkdtemp()
cues = []
with sync_playwright() as p:
    b = p.chromium.launch()
    ctx = b.new_context(viewport={'width': W, 'height': H}, device_scale_factor=1, color_scheme=o.look, reduced_motion='no-preference', record_video_dir=tmp, record_video_size={'width': W, 'height': H})
    t0 = time.monotonic(); pg = ctx.new_page(); pg.set_default_timeout(10000)
    pg.goto(o.url, wait_until='load'); pg.wait_for_timeout(600)
    if o.setup_js: pg.evaluate(o.setup_js)
    pg.add_script_tag(path=os.path.join(here, 'cursor.js'))
    for n, s in enumerate(S['steps']):
        try:
            if 'wait' in s: pg.wait_for_timeout(s['wait'])
            elif 'caption' in s: cues.append(round(time.monotonic() - t0, 2))
            elif 'point' in s: pg.evaluate('([s, ms]) => tourKit.point(s, ms)', [s['point'], s.get('ms')])
            elif 'click' in s: pg.evaluate('tourKit.press()'); pg.click(s['click'])
            elif 'type' in s: pg.type(s['type'], s['text'].replace('$ask', ask), delay=s.get('delay', 70))
            elif 'waitFor' in s: pg.wait_for_selector(s['waitFor'], state='visible', timeout=s.get('timeout', 10000))
            elif 'hide' in s: pg.evaluate('tourKit.hide()')
        except Exception as e:
            sys.exit(f'step {n} {s} failed: {e}')
    end = time.monotonic() - t0; raw = pg.video.path(); ctx.close(); b.close()
start = max(0, cues[0] - .6); dur = end - start
mp4 = os.path.join(o.out, f'tour-{o.look}.mp4')
subprocess.run(['ffmpeg', '-v', 'error', '-y', '-ss', f'{start:.2f}', '-i', raw, '-t', f'{dur:.2f}', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', o.crf, '-pix_fmt', 'yuv420p', '-movflags', '+faststart', '-an', mp4], check=True)
subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', mp4, '-c:v', 'libvpx-vp9', '-crf', '36', '-b:v', '0', '-deadline', 'realtime', '-cpu-used', '8', '-row-mt', '1', '-an', mp4[:-4] + '.webm'], check=True)
cues = [round(c - start, 2) for c in cues]
subprocess.run(['ffmpeg', '-v', 'error', '-y', '-ss', f'{cues[0] + .3:.2f}', '-i', mp4, '-frames:v', '1', '-q:v', '3', mp4[:-4] + '.jpg'], check=True)
def ts(x): return f'{int(x // 3600):02d}:{int(x % 3600 // 60):02d}:{x % 60:06.3f}'
ends = cues[1:] + [dur]
vtt = 'WEBVTT\n\n' + '\n'.join(f'{i + 1}\n{ts(c)} --> {ts(e)}\n{T["tour"][i]["title"]}\n{T["tour"][i]["text"]}\n' for i, (c, e) in enumerate(zip(cues, ends)))
open(mp4[:-4] + '.vtt', 'w').write(vtt); json.dump(cues, open(mp4[:-4] + '.cues.json', 'w'))
print(f'{mp4}: {dur:.1f} s, {os.path.getsize(mp4) // 1024} KB, cues {cues}')
