#!/bin/sh
# Records the "How it works" video in both looks to site/tour/.
# Needs ffmpeg and Playwright: pip install playwright && playwright install chromium. PYTHON picks another python3.
# The page runs in demo mode from a plain file server: osoji is not involved, so nothing real can show up.
set -e
cd "$(dirname "$0")/../.."
PORT=8798
# Not "python3 -m http.server": it queues only 5 connections and resets the rest, so a page can miss a script.
(cd web && exec python3 -c "from http.server import *; ThreadingHTTPServer.request_queue_size = 128; ThreadingHTTPServer(('127.0.0.1', $PORT), SimpleHTTPRequestHandler).serve_forever()") >/dev/null 2>&1 &
SERVER=$!
trap 'kill $SERVER' EXIT
sleep 1
JOBS=
for look in light dark; do
  "${PYTHON:-python3}" marketing/tour-kit/record_tour.py --url "http://127.0.0.1:$PORT/?demo=1" --look $look &
  JOBS="$JOBS $!"
done
bad=0
for j in $JOBS; do wait "$j" || bad=1; done
exit $bad
