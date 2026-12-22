# tour-kit: record the "How it works" video

The "How it works" popup (`web/tour.js`) plays a short video of osoji with sample posts. This kit records it from the real page in demo mode (`/?demo=1`, `web/demo.js`): a demo cursor, real clicks, one video per look.

## Record

```
pip install playwright && playwright install chromium   # once; ffmpeg must be on PATH
./marketing/tour-kit/record.sh
```

It serves `web/` from a plain file server and records both looks side by side, in about 30 seconds. osoji is not running, so nothing from a real account can show up. `PYTHON=path/to/python` picks the Python that has Playwright.

Each look gets, in `site/tour/`: `tour-<look>.mp4` (H.264), `.webm` (VP9, for browsers without H.264), `.jpg` (poster), `.vtt` (captions) and `.cues.json` (when each step starts, in seconds; the caption and the timeline follow it). Size: 1440 × 900, about 25 s.

The popup loads them from https://osoji.sh/tour/, so new videos show once `main` is deployed (`.github/workflows/pages.yml`), also in versions already installed. They are not in the npm package.

Record again whenever the list, the bar, the confirm popup or the Queue page changes. It is done by hand, not in CI.

## Files

| File | What it does |
|---|---|
| `record.sh` | Records both looks. |
| `record_tour.py` | Opens the page in Chromium, runs the steps, writes the files. |
| `steps.json` | The script: point, click, type, wait, captions. |
| `cursor.js` | Draws the demo cursor, a ring on the target and a click ripple. It only draws. |
| `app-tour.json` | The sample posts (`web/demo.js` has the same ones, a test checks it) and the captions. |

## Steps

| Key | Meaning |
|---|---|
| `{"wait": ms}` | Pause. |
| `{"caption": n}` | Step *n* starts here. This is saved as a cue time. |
| `{"point": "sel"}` | Move the cursor to the element and ring it. `"ms"` sets the speed. |
| `{"click": "sel"}` | Ripple, then a real click. |
| `{"type": "sel", "text": "$ask", "delay": 70}` | Type like a person. `$ask` is the quoted text in `tour[0].action`. |
| `{"waitFor": "sel", "timeout": ms}` | Wait until the element is visible. |
| `{"hide": true}` | Fade out the cursor. |

## Check before shipping

- Watch both videos to the end. They must show no real name, avatar, post, person or count.
- The cursor lands on each target and the steps match the captions.
