// Tiny deterministic scene engine for the README GIFs. A scene page defines
//   render(t)  sets the page for time t; may be async. Scenes with the real page (app.js) need times in order.
//   PATH       [[t, target]]: cursor stops; target is a CSS selector (its centre), "app <selector>" for an element
//              inside the real page, or [x, y]
//   CLICKS     [t]: click ripples at the cursor
//   CAPTIONS   [[t, "1", "text"]]: step captions under the window
//   HIDE_CURSOR(t) optional: true while the cursor should be hidden
// then calls Scene.start(DURATION). marketing/render.sh calls seek(t) for each frame.
const $ = (id) => document.getElementById(id);
const clamp = (x) => Math.max(0, Math.min(1, x));
const ease = (x) => ((x = clamp(x)), x < 0.5 ? 2 * x * x : 1 - (-2 * x + 2) ** 2 / 2);
const typed = (text, t, from, cps = 18) => text.slice(0, Math.max(0, Math.floor((t - from) * cps)));
const show = (el, on) => (el.style.display = on ? "" : "none");
const pick = (t, list) => list.filter(([at]) => t >= at).at(-1);

/** Types into a field of the real page the way a person does, so its own code reacts. */
function fill(el, text) {
  if (!el || el.value === text) return;
  el.focus();
  el.value = text;
  el.dispatchEvent(new el.ownerDocument.defaultView.Event("input", { bubbles: true }));
}
/** Runs the real page up to time t: steps [[t, fn]] once each, typing [[from, to, selector, text, speed]]. */
async function play(app, t, steps, typing = []) {
  app.next ??= 0;
  while (app.next < steps.length && steps[app.next][0] <= t) {
    const [at, fn] = steps[app.next++];
    await app.to(at);
    for (const [from, to, sel, text] of typing) if (at >= to && to > (app.at ?? 0)) fill(app.$(sel), text);
    app.at = at;
    fn();
  }
  await app.to(t);
  for (const [from, to, sel, text, cps] of typing) if (t >= from && t < to) fill(app.$(sel), typed(text, t, from, cps));
}

const Scene = {
  spots: [],
  start(duration) {
    window.DURATION = duration;
    window.seek = (t) => this.seek(t);
    document.body.dataset.ready = "1";
  },
  /** Where a cursor stop is now; the last known place when its element is not on the page. */
  spot(i) {
    const target = PATH[i][1];
    if (Array.isArray(target)) return target;
    const inApp = target.startsWith("app ");
    const el = inApp ? App.current.$(target.slice(4)) : document.querySelector(target);
    const r = el?.getBoundingClientRect();
    if (r?.width) {
      const f = inApp ? App.current.frame.getBoundingClientRect() : { left: 0, top: 0 };
      const k = inApp ? App.current.scale : 1;
      this.spots[i] = [f.left + (r.left + r.width / 2) * k, f.top + (r.top + r.height / 2) * k];
    }
    return this.spots[i] ?? (i ? this.spot(i - 1) : [0, 0]);
  },
  cursorAt(t) {
    if (!PATH.length || t < PATH[0][0]) return null;
    for (let i = 1; i < PATH.length; i++)
      if (t <= PATH[i][0]) {
        const k = ease((t - PATH[i - 1][0]) / (PATH[i][0] - PATH[i - 1][0]));
        const [a, b] = [this.spots[i - 1] ?? this.spot(i - 1), this.spot(i)];
        return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k];
      }
    return this.spot(PATH.length - 1);
  },
  /** Draws time t. Returns a fingerprint of the picture, so render.sh can reuse a frame that did not change. */
  async seek(t) {
    await render(t);
    const cap = pick(t, CAPTIONS);
    show($("cap"), !!cap);
    if (cap) {
      $("capn").textContent = cap[1];
      $("capt").textContent = cap[2];
      $("cap").style.opacity = clamp((t - cap[0]) / 0.25);
    }
    const c = this.cursorAt(t);
    show($("cursor"), !!c && !(typeof HIDE_CURSOR === "function" && HIDE_CURSOR(t)));
    if (c) $("cursor").style.transform = `translate(${c[0] - 4}px,${c[1] - 3}px)`;
    const click = CLICKS.find((at) => t >= at && t < at + 0.35);
    $("ring").style.opacity = click ? 1 - (t - click) / 0.35 : 0;
    if (click && c) Object.assign($("ring").style, { left: c[0] + "px", top: c[1] + "px", transform: `scale(${0.6 + (t - click) * 2})` });
    const d = window.App?.current?.win.document;
    const all = document.body.outerHTML + (d ? d.body.outerHTML + [...d.querySelectorAll("input,textarea")].map((i) => i.value + i.checked).join() + d.activeElement?.id + d.scrollingElement.scrollTop : "");
    let h = 7;
    for (let i = 0; i < all.length; i++) h = (h * 31 + all.charCodeAt(i)) | 0;
    return `f${h}`;
  },
};
