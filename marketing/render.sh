#!/bin/sh
# Renders scenes in marketing/ to docs/<scene>.gif: seek each frame, screenshot it, then ffmpeg.
#   ./marketing/render.sh                # all scenes, side by side (a few minutes)
#   ./marketing/render.sh x-archive      # one scene
# Needs: chrome-devtools-axi (npx), ffmpeg, python3. Run from the repo root.
set -e
FPS=10
PORT=8799
TMP=$(mktemp -d)
# Same layout as osoji's own server: web/ at the root. The scenes also use /web and /marketing.
mkdir "$TMP/root"
ln -s "$PWD"/web/* "$PWD/web" "$PWD/marketing" "$TMP/root/"
# Not "python3 -m http.server": it queues only 5 connections and resets the rest, so a scene can miss its logo or a script.
(cd "$TMP/root" && exec python3 -c "from http.server import *; ThreadingHTTPServer.request_queue_size = 128; ThreadingHTTPServer(('127.0.0.1', $PORT), SimpleHTTPRequestHandler).serve_forever()") >/dev/null 2>&1 &
SERVER=$!
trap 'kill $SERVER' EXIT
sleep 1

render() {
  scene=$1
  export CHROME_DEVTOOLS_AXI_SESSION="osoji-$scene"
  A() { npx -y chrome-devtools-axi "$@"; }
  JS() { echo "console.log(await page.eval(async () => $1))" | A run 2>&1; }
  URL="http://127.0.0.1:$PORT/marketing/$scene.html"
  OUT=$TMP/$scene
  mkdir "$OUT"
  # A new session can start with no tab selected: select the one just opened.
  A open "$URL" >/dev/null 2>&1 || A selectpage 2 >/dev/null
  A resize 1440 900 >/dev/null
  echo 'await page.wait("body[data-ready]", 10000); console.log("ready")' | A run | grep -q ready || { echo "$scene did not load" >&2; exit 1; }
  FRAMES=$(($(JS "window.DURATION") * FPS))
  i=0
  last=
  while [ $i -lt $FRAMES ]; do
    sum=$(JS "seek($i / $FPS)")
    case $sum in f*) ;; *) echo "$scene stopped at frame $i: $sum" >&2; exit 1 ;; esac
    file=$OUT/$(printf %04d $i).png
    if [ "$sum" = "$last" ]; then cp "$prev" "$file"; else A screenshot "$file" >/dev/null; fi
    last=$sum
    prev=$file
    i=$((i + 1))
  done
  A stop >/dev/null
  ffmpeg -y -loglevel error -framerate $FPS -i "$OUT/%04d.png" -vf "scale=960:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=128[p];[b][p]paletteuse=dither=bayer:bayer_scale=4" "docs/$scene.gif"
  ls -lh "docs/$scene.gif"
}

JOBS=
for s in ${@:-cleanup demo x-archive x-api}; do
  (render "$s") &
  JOBS="$JOBS $!"
done
bad=0
for j in $JOBS; do wait "$j" || bad=1; done
exit $bad
