// "How it works": a popup with a recorded video, then "Try it yourself" with prompts to copy.
// The videos (one per look) are on the website, not in the npm package: site/tour/, recorded with marketing/tour-kit.
import { stepAt, timeLeft, timeline } from "/rules.js";

const VIDEOS = "https://osoji.sh/tour";

const STEPS = [
  ["1. Ask in plain words", (agent) => `Tell ${agent} which posts to find.`],
  ["2. Tick what should go", () => "The cost adds up at the bottom."],
  ["3. Remove, then confirm", () => "Nothing goes without your yes."],
];
const END = ["That\u2019s it. Your turn!", () => "This was only a demo. Nothing was removed."];
const PROMPTS = [
  ["Find by topic", "find my old crypto takes"],
  ["Let the AI suggest", "what should I remove?"],
  ["Clean up repeats", "find near-duplicate posts"],
];
const TICK = "M5 12.500l4.500 4.500L19 7.500";
const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * h: $, svg, esc, say, agent() (its name), shut(on) (locks the page behind), home() (where focus goes when its old place is gone), shown() (the popup opened).
 */
export function createTour(h) {
  const { $ } = h;
  const v = $("vidV");
  let cues = []; // when each step starts, in seconds
  let lost = false; // the cues did not load: list all steps, and try again on the next open
  let step = -1; // the caption on screen: -1 is the list of all steps
  let back = null;
  let frame = 0;

  const askBox = () => ($("q").getClientRects().length ? $("q") : undefined); // hidden outside the list
  const isOpen = () => !$("vid").hidden || !$("try").hidden;
  const caption = ([title, text]) => ($("vidCap").innerHTML = `<strong>${h.esc(title)}</strong><span class="muted">${h.esc(text(h.agent()))}</span>`);
  function show(i) {
    step = i;
    if (i >= 0) return caption(STEPS[i] ?? END);
    $("vidCap").innerHTML = `<ol class="vsteps">${STEPS.map(([title, text]) => `<li><strong>${h.esc(title.replace(/^\d\. /, ""))}.</strong> ${h.esc(text(h.agent()))}</li>`).join("")}</ol>`;
  }
  function buttons() {
    const failed = !$("vidErr").hidden;
    const last = failed || v.ended;
    $("vidP").hidden = failed;
    $("vidP").textContent = v.ended ? "Replay" : v.paused ? "Play" : "Pause";
    $("vidP").className = "btn " + (!last && v.paused && !v.currentTime ? "primary" : "outline");
    $("vidGo").className = "btn " + (last ? "primary" : "outline");
  }
  /** The timeline: one part per step, as wide as the step is long, and the time left. */
  function draw() {
    const ready = v.duration > 0 && cues.length >= STEPS.length;
    $("vidTime").classList.toggle("off", !ready);
    if (!ready) return;
    timeline(cues, STEPS.length, v.currentTime, v.duration).forEach((part, i) => {
      const bar = $("vidBar").children[i];
      bar.style.flexGrow = part.width;
      bar.firstElementChild.style.transform = `scaleX(${part.full})`;
    });
    const left = v.ended ? "" : timeLeft(v.currentTime, v.duration);
    if ($("vidLeft").textContent !== left || v.ended) {
      $("vidLeft").textContent = left;
      $("vidBar").setAttribute("aria-valuenow", Math.round((v.currentTime / v.duration) * 100));
      $("vidBar").setAttribute("aria-valuetext", left || "Finished");
    }
    if (v.ended || (v.paused && !v.currentTime)) return;
    const now = Math.min(STEPS.length - 1, stepAt(cues, v.currentTime));
    if (now !== step) show(now);
  }
  function run() {
    cancelAnimationFrame(frame);
    draw();
    if (!v.paused && !v.ended) frame = requestAnimationFrame(run);
  }

  /** Loads the video for the current look. Keeps its place when the look changes while it plays. */
  async function source() {
    const look = document.documentElement.dataset.look === "dark" ? "dark" : "light";
    if (v.dataset.look === look) return;
    const at = v.currentTime;
    const playing = !v.paused;
    v.dataset.look = look;
    $("vidTrack").src = `${VIDEOS}/tour-${look}.vtt`;
    v.poster = `${VIDEOS}/tour-${look}.jpg`;
    v.src = `${VIDEOS}/tour-${look}.${v.canPlayType('video/mp4; codecs="avc1.42E01E"') ? "mp4" : "webm"}`;
    if (at) v.addEventListener("loadedmetadata", () => (v.currentTime = at), { once: true });
    if (playing) play();
    const res = await fetch(`${VIDEOS}/tour-${look}.cues.json`, { signal: AbortSignal.timeout(5000) }).catch(() => null);
    const list = res?.ok ? await res.json().catch(() => []) : [];
    if (v.dataset.look !== look) return; // changed again meanwhile
    cues = list;
    lost = !cues.length;
    if (lost && !v.ended) show(-1);
    draw();
  }
  // The browser may refuse to start it: then Play is the main button.
  const play = () => v.play().catch(() => buttons());

  function open() {
    if (isOpen()) return;
    back = document.activeElement === document.body ? null : document.activeElement;
    $("vidErr").hidden = true;
    v.hidden = false;
    if (v.error || lost) delete v.dataset.look; // it did not load last time: try again
    lost = false;
    v.currentTime = 0;
    void source();
    show(calm() ? -1 : 0);
    buttons();
    draw();
    $("vid").hidden = false;
    h.shut(true);
    $("vidT").focus({ preventScroll: true });
    if (!calm()) play();
    h.shown();
  }
  /** Closes whichever of the two popups is open. */
  function close(focus) {
    if (!isOpen()) return;
    $("vid").hidden = $("try").hidden = true;
    v.pause();
    h.shut(false);
    (focus ?? (back?.isConnected && back.getClientRects().length ? back : h.home())).focus({ preventScroll: true });
  }
  function prompts() {
    $("vid").hidden = true;
    v.pause();
    $("tryS").textContent = `Paste into ${h.agent()}.`;
    $("tryL").innerHTML = PROMPTS.map(
      ([label, text], i) => `<li><span class="strong" id="tp${i}">${label}</span><span class="cmd"><span class="code">${h.esc(text)}</span><button class="btn outline" type="button" data-act="trycopy" data-copy="${h.esc(text)}" aria-describedby="tp${i}">Copy</button></span></li>`,
    ).join("");
    $("try").hidden = false;
    $("tryT").focus({ preventScroll: true });
  }

  v.addEventListener("play", () => {
    if (step < 0 || step >= STEPS.length) show(lost ? -1 : 0);
    buttons();
    run();
  });
  v.addEventListener("pause", () => {
    buttons();
    if (!v.ended && !$("vid").hidden) h.say("Paused");
  });
  for (const e of ["loadedmetadata", "seeked"]) v.addEventListener(e, draw);
  v.addEventListener("ended", () => {
    show(STEPS.length);
    draw();
    buttons();
    if (!$("vid").hidden) $("vidGo").focus({ preventScroll: true });
  });
  v.addEventListener("error", () => {
    v.hidden = true;
    $("vidErr").hidden = false;
    $("vidTime").classList.add("off");
    show(-1);
    buttons();
  });
  document.addEventListener("keydown", (e) => {
    if (!isOpen()) return;
    const inTry = !$("try").hidden;
    if (e.key === "Escape") return close(inTry ? askBox() : undefined);
    if (e.key !== "Tab") return;
    const f = [...$(inTry ? "tryM" : "vidM").querySelectorAll("button")].filter((b) => b.getClientRects().length);
    const a = document.activeElement;
    const to = e.shiftKey ? (a === f[0] || !f.includes(a)) && f.at(-1) : (a === f.at(-1) || a === document.body) && f[0];
    if (to) e.preventDefault(), to.focus();
  });

  return {
    open,
    isOpen,
    close,
    look: () => v.dataset.look && void source(),
    acts: {
      tour: open,
      vidclose: () => close(),
      vidplay: () => (v.paused || v.ended ? play() : v.pause()),
      vidgo: prompts,
      trydone: () => close(askBox()),
      async trycopy(b) {
        const ok = await navigator.clipboard?.writeText(b.dataset.copy).then(() => true, () => false);
        if (!ok) return h.say("Could not copy");
        b.innerHTML = `${h.svg(TICK, 18)}Copied`;
        h.say(`Copied: ${b.dataset.copy}`);
        clearTimeout(b.t);
        b.t = setTimeout(() => (b.textContent = "Copy"), 2500);
      },
    },
  };
}
