// Renders the guide videos on osoji.sh from the scenes in this folder, with the close-up camera (closeup.js):
// site/media/<scene>.webm (VP9) and .mp4 (H.264), 1920x1200, 30 frames a second, no sound, and .gif (when no video plays).
// The length follows from the cursor's pace; it is printed, and goes in `duration` in www/build.mjs.
//   node marketing/site-videos.mjs                        # all four, side by side
//   node marketing/site-videos.mjs x-api                  # one
//   node marketing/site-videos.mjs x-api --stills 2,5,9 <folder>   # only these seconds of the video, as PNG
// Needs: a local Chrome (CHROME=<path> for another one) and ffmpeg. No dependencies. Run from the repo root.
import { execFile, spawn } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";

const run = promisify(execFile);
const FPS = 30;
// [scene seconds shown, scene seconds per second of video, seconds of intro, address typed in the intro]: slower than the
// README GIFs, so people can read along. closeup.js adds time where the cursor needs it.
// x-archive stops when the zip is in Downloads, before the terminal.
const SCENES = { "x-archive": [13.8, 0.77, 3, "x.com"], "x-api": [28, 0.63, 4, "developer.x.com"], demo: [23.5, 0.78, 0, ""], terminal: [29.8, 0.72, 0, ""] };
const CHROME = process.env.CHROME ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".woff2": "font/woff2", ".png": "image/png", ".jpg": "image/jpeg", ".webp": "image/webp" };

const args = process.argv.slice(2);
const at = args.indexOf("--stills");
const stills = at < 0 ? null : { times: args[at + 1].split(",").map(Number), out: args[at + 2] };
const named = at < 0 ? args : args.slice(0, at);
const root = process.cwd();
const tmp = mkdtempSync(path.join(os.tmpdir(), "osoji-videos-"));

// Same layout as osoji's own server: web/ at the root, and /web and /marketing for the scenes.
const server = http.createServer((req, res) => {
  const name = path.normalize(decodeURIComponent(req.url.split("?")[0]));
  const file = [path.join(root, /^\/(web|marketing)\//.test(name) ? "" : "web", name)].find((f) => f.startsWith(root) && existsSync(f) && statSync(f).isFile());
  if (!file) return res.writeHead(404).end();
  res.writeHead(200, { "content-type": TYPES[path.extname(file)] ?? "application/octet-stream" }).end(readFileSync(file));
});
await new Promise((done) => server.listen(0, "127.0.0.1", done));

async function render(scene) {
  const [last, rate, intro, address] = SCENES[scene];
  const dir = path.join(tmp, scene);
  mkdirSync(dir);
  const chrome = spawn(CHROME, ["--headless=new", "--remote-debugging-port=0", `--user-data-dir=${dir}/profile`, "--no-first-run", "--hide-scrollbars", "about:blank"], { stdio: ["ignore", "ignore", "pipe"] });
  try {
    const url = await new Promise((done, fail) => {
      let text = "";
      chrome.stderr.on("data", (d) => ((text += d), /ws:\/\/\S+/.test(text) && done(/ws:\/\/\S+/.exec(text)[0])));
      chrome.on("error", fail);
      chrome.on("exit", () => fail(new Error(`Chrome stopped: ${text}`)));
    });
    const ws = new WebSocket(url);
    await new Promise((done, fail) => ((ws.onopen = done), (ws.onerror = fail)));
    const waiting = new Map();
    let id = 0;
    ws.onmessage = ({ data }) => {
      const m = JSON.parse(data);
      const w = waiting.get(m.id);
      if (!w) return;
      waiting.delete(m.id);
      m.error ? w.fail(new Error(m.error.message)) : w.done(m.result);
    };
    const raw = (method, params = {}, sessionId) => new Promise((done, fail) => (waiting.set(++id, { done, fail }), ws.send(JSON.stringify({ id, method, params, sessionId }))));
    const { targetId } = await raw("Target.createTarget", { url: "about:blank" });
    const { sessionId } = await raw("Target.attachToTarget", { targetId, flatten: true });
    const send = (method, params) => raw(method, params, sessionId);
    const js = async (expression) => {
      const r = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
      if (r.exceptionDetails) throw new Error(`${scene}: ${r.exceptionDetails.exception?.description ?? r.exceptionDetails.text}`);
      return r.result.value;
    };
    await send("Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 4 / 3, mobile: false });
    const origin = `http://127.0.0.1:${server.address().port}`;
    const load = async () => {
      await send("Page.navigate", { url: "about:blank" });
      await send("Storage.clearDataForOrigin", { origin, storageTypes: "all" });
      await send("Page.navigate", { url: `${origin}/marketing/${scene}.html` });
      for (let n = 0; !(await js("!!document.body?.dataset.ready").catch(() => false)); n++) {
        if (n > 200) throw new Error(`${scene} did not load`);
        await new Promise((r) => setTimeout(r, 50));
      }
    };
    // First a run without pictures, to learn where the cursor stops; then a fresh page for the video.
    await load();
    const spots = await js(`(async () => {
      const spots = [];
      const stops = PATH.map(([t]) => t).filter((t) => t <= ${last});
      const times = [...stops, ...Array.from({ length: ${last * 10} }, (_, i) => i / 10)].sort((a, b) => a - b);
      for (const t of times) {
        await seek(t);
        if (t === stops[spots.length]) spots.push(Scene.spot(spots.length));
      }
      return spots;
    })()`);
    await load();
    await js(`window.RATE = ${rate}; window.LAST = ${last}; window.INTRO = ${JSON.stringify([intro, address])}; window.SPOTS = ${JSON.stringify(spots)};` + readFileSync(path.join(root, "marketing/closeup.js"), "utf8") + "\ndocument.fonts.ready.then(() => 1)");
    const seconds = await js("PLAN.length");
    console.log(`${scene} ${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`);
    const picture = async (file) => writeFileSync(file, Buffer.from((await send("Page.captureScreenshot", { format: "png" })).data, "base64"));

    let before, prev;
    for (let i = 0; i < seconds * FPS; i++) {
      const t = i / FPS;
      const sum = await js(`seek(${t})`);
      if (stills) {
        const n = stills.times.findIndex((s) => Math.round(s * FPS) === i);
        if (n >= 0) await picture(path.join(stills.out, `${scene}-${stills.times[n]}.png`));
        if (t > Math.max(...stills.times) + 0.1) break;
        continue;
      }
      const file = path.join(dir, `${String(i).padStart(4, "0")}.png`);
      if (sum === before) copyFileSync(prev, file);
      else await picture(file);
      [before, prev] = [sum, file];
    }
    if (stills) return;
    const input = ["-y", "-v", "error", "-framerate", String(FPS), "-i", path.join(dir, "%04d.png"), "-an", "-vf", "scale=out_color_matrix=bt709:out_range=tv,format=yuv420p", "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709"];
    const out = path.join(root, "site/media", scene);
    await Promise.all([
      run("ffmpeg", [...input, "-c:v", "libx264", "-preset", "slow", "-crf", "27", "-tune", "animation", "-movflags", "+faststart", `${out}.mp4`]),
      run("ffmpeg", [...input, "-c:v", "libvpx-vp9", "-crf", "39", "-b:v", "0", "-row-mt", "1", "-cpu-used", "2", `${out}.webm`]),
      run("ffmpeg", ["-y", "-v", "error", "-framerate", String(FPS), "-i", path.join(dir, "%04d.png"), "-vf", "fps=10,scale=960:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=64[p];[b][p]paletteuse=dither=none:diff_mode=rectangle", `${out}.gif`]),
    ]);
    for (const type of ["mp4", "webm", "gif"]) console.log(`${scene}.${type} ${(statSync(`${out}.${type}`).size / 1e6).toFixed(2)} MB`);
  } finally {
    chrome.removeAllListeners("exit");
    const gone = new Promise((done) => chrome.once("exit", done));
    if (chrome.kill()) await gone;
  }
}

if (stills) mkdirSync(stills.out, { recursive: true });
const done = await Promise.allSettled((named.length ? named : Object.keys(SCENES)).map(render));
server.close();
rmSync(tmp, { recursive: true, force: true, maxRetries: 5 });
for (const r of done) if (r.status === "rejected") console.error(r.reason.message);
process.exit(done.some((r) => r.status === "rejected") ? 1 : 0);
