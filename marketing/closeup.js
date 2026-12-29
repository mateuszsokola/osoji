// The close-up camera for the guide videos on osoji.sh: the player is about 730 px wide, so a whole 1440 px window is
// too small to read. site-videos.mjs adds this to a scene; the README GIFs do not use it.
// SHOTS: [from second t, centre x, centre y, width of the area shown, "cut"], in scene pixels and scene seconds.
// Few and slow moves: hold one shot through a whole step, and cut (no move) when another page opens.
// A shot just after a click also makes the page wait until the click ring is gone.
const MOVE = 0.9; // seconds in the video
// Before second 0 the address is typed in an empty browser: window.INTRO = [seconds in the video, address], set by site-videos.mjs.
// The cursor: click, wait until the ring is gone, then move. A scene gets extra time where its steps are too close for that.
const RING = 0.55; // how long a click ring shows; cursor and camera stay still
const HOLD = 1.2; // a picture stays at least this long before the camera moves
const SETTLE = 0.3; // the cursor rests on its target before it clicks
const travel = (px) => 0.9 + px / 800; // seconds for a move of this many scene pixels
const LOADED = 0.8; // the page opens this long before the scene starts, with the address still in view
const SHOTS = {
  "x-archive": [[0, 560, 335, 760], [2.55, 910, 320, 880], [3.75, 910, 320, 880, "cut"], [6.25, 910, 320, 880, "cut"], [8.4, 720, 434, 900, "cut"], [11, 910, 320, 880, "cut"], [12.05, 470, 620, 880]],
  "x-api": [[0, 720, 380, 900], [1.25, 830, 345, 1040, "cut"], [3.6, 580, 345, 1040], [4.5, 830, 345, 1040], [8.35, 830, 345, 1040, "cut"], [9.25, 760, 300, 860], [11.1, 760, 620, 860], [15.25, 720, 434, 860], [17.5, 460, 0, 800], [18.05, 460, 0, 800, "cut"], [18.3, 665, 290, 760], [19.35, 720, 0, 1340], [20.6, 720, 0, 1340, "cut"], [22.5, 720, 0, 1340, "cut"], [24.05, 720, 0, 1340, "cut"], [25.8, 720, 0, 1340, "cut"]],
  demo: [[0, 720, 450, 1100], [2.5, 660, 231, 760], [5.3, 660, 231, 760, "cut"], [10.3, 660, 669, 760], [11.6, 660, 446, 760], [14, 380, 480, 760], [15.7, 660, 231, 760], [21.4, 720, 450, 900]],
  terminal: [[0, 1090, 270, 720], [9.9, 720, 450, 1440], [13.4, 660, 231, 760], [15.3, 660, 669, 760], [16.7, 660, 446, 760], [19.6, 510, 319, 1020], [21.3, 660, 231, 760], [27.3, 720, 450, 900, "cut"]],
};
(() => {
  const shots = SHOTS[location.pathname.split("/").pop().replace(".html", "")];
  const [intro, address] = window.INTRO;
  const clicks = CLICKS.splice(0); // this file draws the ring

  // Video time for each scene time: [[scene second, video second]], and the cursor's moves in video seconds.
  const knots = [[-intro * window.RATE, 0], [0, intro]];
  const moves = [];
  const rings = [];
  const starts = []; // video second of each shot
  let ready = intro ? intro - 0.2 + MOVE : 0; // the cursor may leave from here on
  const events = [...PATH.map(([t], i) => ({ t, stop: i })), ...clicks.map((t) => ({ t, click: true })), ...shots.map(([t], i) => ({ t, shot: i }))];
  for (const e of events.filter(({ t }) => t <= window.LAST).sort((a, b) => a.t - b.t)) {
    const [t0, v0] = knots.at(-1);
    let v = v0 + Math.max(0, e.t - t0) / window.RATE;
    if (e.stop !== undefined) {
      const to = SPOTS[e.stop];
      const from = moves.at(-1)?.to ?? to;
      const far = Math.hypot(to[0] - from[0], to[1] - from[1]);
      if (!moves.length) moves.push({ from, to, start: v, end: v });
      else if (far > 20) { // less is only the page shifting a little
        v = Math.max(v, ready + travel(far));
        moves.push({ from, to, start: v - travel(far), end: v });
        ready = v;
      }
    } else if (e.click) {
      v = Math.max(v, moves.at(-1).end + SETTLE);
      rings.push(v);
      ready = v + RING;
      // The next picture waits for the ring as well.
      if (shots.some(([t]) => t >= e.t && t < e.t + 0.4)) {
        knots.push([e.t - 0.01, v]);
        v += RING;
      }
    } else {
      const [, , , , cut] = shots[e.shot];
      if (e.shot && !cut) v = Math.max(v, starts[e.shot - 1] + HOLD); // time to see a new page before the camera moves
      starts[e.shot] = v;
      if (e.shot) ready = Math.max(ready, v + (cut ? 0.4 : MOVE));
    }
    knots.push([e.t, v]);
  }
  knots.push([window.LAST, knots.at(-1)[1] + (window.LAST - knots.at(-1)[0]) / window.RATE]);
  const sceneTime = (v) => {
    const i = knots.findIndex(([, at]) => at > v);
    if (i < 0) return window.LAST;
    const [[t0, v0], [t1, v1]] = [knots[i - 1], knots[i]];
    return t0 + ((t1 - t0) * (v - v0)) / (v1 - v0);
  };
  const smooth = (k) => (1 - Math.cos(Math.PI * clamp(k))) / 2;

  if (intro) {
    const w = shots[0][3];
    starts[0] = intro - 0.2;
    shots.unshift([-99, 60 + w / 2, 0, w]); // the address bar, at the same size as the first shot
    starts.unshift(0);
  }
  const band = CAPTIONS.length ? 120 : 0; // the caption stays below the picture, at one size
  const high = 900 - band;
  const seek = window.seek;
  const area = (v) => {
    const i = starts.findLastIndex((at) => v >= at);
    const [, x, y, w, cut] = shots[i];
    const to = [x, y, w];
    const from = i && !cut ? shots[i - 1].slice(1, 4) : to;
    const k = smooth((v - starts[i]) / MOVE);
    return to.map((n, j) => from[j] + (n - from[j]) * k);
  };
  let now = 0;
  Scene.cursorAt = () => {
    const m = moves.findLast(({ start }) => now >= start);
    if (!m) return null;
    const k = m.end > m.start ? smooth((now - m.start) / (m.end - m.start)) : 1;
    return m.to.map((n, j) => m.from[j] + (n - m.from[j]) * k);
  };
  const strip = document.createElement("div"); // outside <body>, which the camera scales
  strip.style.cssText = `position:absolute;left:0;top:${high}px;width:1440px;height:${band}px;padding:0 48px;display:flex;align-items:center;gap:24px;box-sizing:border-box;background:#05070a;border-top:1px solid #2f3336;font-size:44px;font-weight:600;letter-spacing:-.01em;white-space:nowrap`;
  strip.innerHTML = `<span class="capn" style="width:66px;height:66px;border-radius:33px;font-size:34px"></span><span></span>`;
  if (band) document.documentElement.append(strip);
  document.body.style.transformOrigin = "0 0";
  Object.assign($("cursor").style, { width: "22px", height: "22px" });
  /** Draws second v of the video. */
  window.seek = async (v) => {
    now = v;
    document.body.style.transform = "none"; // the scene measures where things are without the camera
    let sum = await seek(Math.max(0, sceneTime(v)));
    const left = intro - v; // seconds until the scene starts
    if (left > 0) {
      const text = typed(address, v, 0.7, address.length / (intro - 2));
      if (left > LOADED) {
        $("view").innerHTML = "";
        const tab = document.querySelector(".tab.on");
        if (tab) tab.textContent = "New tab";
        $("url").innerHTML = text ? `<b>${text}</b><span class="caret"></span>` : `<span class="caret"></span><span class="dim">&nbsp;Type a web address</span>`;
      }
      $("url").style.boxShadow = left > LOADED ? "0 0 0 2px #1d9bf0" : "";
      $("capt").textContent = `Type ${address} in your browser`;
      sum += ` ${text} ${left > LOADED}`;
    } else $("url")?.style.removeProperty("box-shadow");
    const ring = rings.findLast((at) => v >= at);
    const k = ring === undefined ? 1 : clamp((v - ring) / RING);
    $("ring").style.opacity = 1 - k;
    if (k < 1) {
      const [x, y] = Scene.cursorAt();
      Object.assign($("ring").style, { left: `${x}px`, top: `${y}px`, transform: `scale(${0.6 + k * 0.7})` });
    }
    const [cx, cy, w] = area(v);
    const zoom = 1440 / w;
    const inside = (n, size, max) => Math.max(0, Math.min(max - size, n - size / 2));
    const x = inside(cx, w, 1440);
    const y = inside(cy, high / zoom, 900);
    document.body.style.transform = `scale(${zoom}) translate(${-x}px,${-y}px)`;
    if (band) {
      $("cap").style.display = "none";
      strip.children[0].textContent = $("capn").textContent;
      strip.children[1].textContent = $("capt").textContent;
    }
    return `${sum} ${k.toFixed(3)} ${zoom.toFixed(4)} ${x.toFixed(2)} ${y.toFixed(2)}`;
  };
  // Whole seconds, as in the player's clock.
  window.PLAN = { length: Math.ceil(knots.at(-1)[1] - 0.05), moves, rings, starts };
})();
