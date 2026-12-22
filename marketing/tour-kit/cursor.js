// tour-kit cursor: draws a demo pointer, a highlight ring and a click ripple on top of the page.
// It only draws. The clicks and typing come from Playwright, so the app gets real events.
// Load it after the page is ready: page.add_script_tag(path="cursor.js").
(() => {
  if (window.tourKit) return;
  const ACCENT = '#1d9bf0';
  const css = `
#tk-cursor{position:fixed;left:0;top:0;z-index:2147483647;pointer-events:none;transform:translate(-200px,-200px);filter:drop-shadow(0 2px 4px rgba(0,0,0,.45))}
#tk-cursor svg{display:block;transition:transform .12s}
#tk-cursor.down svg{transform:scale(.85)}
#tk-tag{position:absolute;left:22px;top:24px;padding:0 8px;border-radius:10px;background:#0f1419;color:#fff;font:800 12px/20px -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;white-space:nowrap}
#tk-ring{position:fixed;left:0;top:0;z-index:2147483646;box-sizing:border-box;border:3px solid ${ACCENT};border-radius:28px;box-shadow:0 0 0 5px rgba(29,155,240,.25);pointer-events:none;opacity:0;transition:opacity .2s}
#tk-ripple{position:fixed;left:0;top:0;z-index:2147483646;width:44px;height:44px;margin:-22px 0 0 -22px;box-sizing:border-box;border:3px solid ${ACCENT};border-radius:22px;background:rgba(29,155,240,.25);pointer-events:none;opacity:0}`;
  const st = document.createElement('style'); st.id = 'tk-style'; st.textContent = css; document.head.appendChild(st);
  const cur = document.createElement('div'); cur.id = 'tk-cursor';
  cur.innerHTML = `<svg width="28" height="28" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 2l15 11-6.500 1L9 21z" fill="${ACCENT}" stroke="#ffffff" stroke-width="1.6" stroke-linejoin="round"/></svg><span id="tk-tag">Demo</span>`;
  const ring = document.createElement('div'); ring.id = 'tk-ring';
  const rip = document.createElement('div'); rip.id = 'tk-ripple';
  document.body.append(ring, rip, cur);
  const ease = t => t < .5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
  const frame = () => new Promise(r => requestAnimationFrame(r));
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  let pos = [innerWidth * .62, innerHeight * .45];
  const place = () => { cur.style.transform = `translate(${pos[0] - 5}px,${pos[1] - 3}px)`; };
  place();
  async function moveTo(x, y, ms) {
    const [x0, y0] = pos, t0 = performance.now();
    for (;;) { const k = Math.min(1, (performance.now() - t0) / ms), e = ease(k); pos = [x0 + (x - x0) * e, y0 + (y - y0) * e]; place(); if (k >= 1) break; await frame(); }
  }
  function find(sel) {
    const el = document.querySelector(sel); if (!el) throw new Error('tour-kit: nothing matches ' + sel);
    el.scrollIntoView({block:'nearest', inline:'nearest'}); return el;
  }
  function showRing(r) { Object.assign(ring.style, {transform:`translate(${r.left - 4}px,${r.top - 4}px)`, width:`${r.width + 8}px`, height:`${r.height + 8}px`, borderRadius:`${Math.min(28, r.height / 2 + 4)}px`, opacity:1}); }
  // Move the cursor to the middle of the element and ring it. The speed follows the distance.
  async function point(sel, ms) {
    const el = find(sel); await frame(); const r = el.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
    showRing(r); await moveTo(x, y, ms || Math.min(1100, 320 + Math.hypot(x - pos[0], y - pos[1]) * .9)); return true;
  }
  // The press: cursor shrinks a little and a ripple grows from the tip. Call just before page.click().
  async function press() {
    cur.classList.add('down'); rip.style.transition = 'none'; Object.assign(rip.style, {transform:`translate(${pos[0]}px,${pos[1]}px) scale(.6)`, opacity:1});
    await frame(); rip.style.transition = 'transform .45s ease-out,opacity .45s ease-out'; rip.style.transform = `translate(${pos[0]}px,${pos[1]}px) scale(1.5)`; rip.style.opacity = 0;
    await sleep(130); cur.classList.remove('down'); ring.style.opacity = 0; return true;
  }
  function hide() { ring.style.opacity = 0; cur.style.transition = 'opacity .3s'; cur.style.opacity = 0; return true; }
  function show() { cur.style.opacity = 1; return true; }
  window.tourKit = {point, press, hide, show, moveTo};
})();
