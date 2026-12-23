// osoji.sh: the small behaviour of the pages. Every page reads fine without it.
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const still = matchMedia("(prefers-reduced-motion: reduce)");

// Copy buttons
for (const button of $$("[data-copy]")) {
  const label = button.textContent;
  let timer;
  button.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(button.dataset.copy);
      button.textContent = button.dataset.done ?? "✓ Copied";
      button.classList.add("did");
    } catch {
      button.textContent = "Press Ctrl/⌘ C";
    }
    clearTimeout(timer);
    timer = setTimeout(() => {
      button.textContent = label;
      button.classList.remove("did");
    }, 2000);
  });
}

// Show and hide: phone menu, email address
for (const button of $$("[data-toggle]")) {
  const target = document.getElementById(button.dataset.toggle);
  button.addEventListener("click", () => {
    const open = button.getAttribute("aria-expanded") !== "true";
    button.setAttribute("aria-expanded", open);
    target.classList.toggle("open", open);
    if (target.hasAttribute("data-hide")) target.hidden = !open;
    button.textContent = open ? button.dataset.open : button.dataset.closed;
  });
}

// Guide videos: WebM, then MP4, then the GIF. One round, then a big Replay; Play when nothing started (reduced
// motion, autoplay blocked). Pause keeps the frame.
const PLAY = "M8 5l11 7-11 7z";
const PAUSE = "M7 5h3.5v14H7zM13.5 5H17v14h-3.5z";
const mmss = (n) => `${Math.floor(n / 60)}:${String(Math.floor(n % 60)).padStart(2, "0")}`;

for (const figure of $$("figure[data-video]")) {
  let video = $("video", figure);
  const note = $(".gv-n", figure);
  const toggles = $$("[data-play]", figure);
  const clock = $("[data-clock]", figure);
  const { title, duration, gif } = figure.dataset;
  const poster = video.poster;
  let image; // set once both video files failed
  let round; // ends the GIF after one round
  const end = $(".gv-end", figure);
  const big = $(".gv-big", figure);
  const mid = $(".gv-mid", figure);
  const line = $(".gv-t", figure);
  let started = false;
  let frame;
  const seconds = duration.split(":").reduce((sum, part) => sum * 60 + Number(part), 0);
  /** The big button over the picture: "Replay" after the end, "Play" when nothing has started. */
  const offer = (word) => {
    big.setAttribute("aria-label", `${word} video: ${title}`);
    $("span", big).textContent = word;
    end.dataset.word = word.toLowerCase();
    end.hidden = false;
    mid.hidden = true;
  };
  const show = (playing) => {
    for (const button of toggles) {
      button.setAttribute("aria-label", `${playing ? "Pause" : "Play"} video: ${title}`);
      $("path", button).setAttribute("d", playing ? PAUSE : PLAY);
    }
  };
  /** The timeline and the time, at second n. */
  const draw = (n) => {
    const length = Number(line.max);
    const at = Math.min(n, length);
    line.value = at;
    line.style.setProperty("--p", `${(at / length) * 100}%`);
    const now = video.ended ? duration : mmss(at);
    line.setAttribute("aria-valuetext", `${now} of ${duration}`);
    clock.textContent = `${now} / ${duration}`;
  };
  const follow = () => {
    if (!video.seeking) draw(video.currentTime);
    frame = requestAnimationFrame(follow);
  };
  // the small Play sign: paused midway
  const sign = () => (mid.hidden = !(started && video.paused && !video.ended && end.hidden));
  const jump = (n) => {
    const length = video.duration || Number(line.max);
    const over = n >= length - 0.1;
    started = true;
    if (over) video.pause();
    video.currentTime = over ? length : Math.max(0, n);
    if (over) offer("Replay");
    else end.hidden = true;
    sign();
    draw(n);
  };
  const play = () => video.play()?.catch((error) => error.name === "NotAllowedError" && offer("Play"));
  const gifOn = () => {
    clearTimeout(round);
    image.src = "";
    image.src = gif;
    end.hidden = true;
    show(true);
    round = setTimeout(() => {
      image.src = poster;
      show(false);
      offer("Replay");
    }, seconds * 1000);
  };
  const gifOff = () => {
    clearTimeout(round);
    image.src = poster;
    show(false);
  };
  const restart = () => {
    end.hidden = true;
    if (image) return gifOn();
    video.currentTime = 0;
    play();
  };
  const fail = () => {
    if (image) return;
    image = new Image(960, 600);
    image.alt = video.getAttribute("aria-label");
    video.replaceWith(image);
    note.textContent = "Video failed. Showing the GIF.";
    note.hidden = false;
    cancelAnimationFrame(frame);
    $(".gv-w", figure).remove();
    $("[data-full]", figure)?.remove();
    mid.hidden = true;
    clock.textContent = duration;
    if (still.matches) {
      gifOff();
      offer("Play");
    } else gifOn();
  };
  const toggle = () => {
    // A GIF cannot pause on a frame: it stops on the cover.
    if (image) return image.src.endsWith(".gif") ? gifOff() : gifOn();
    if (video.ended) restart();
    else if (video.paused) play();
    else video.pause();
  };
  // Full screen: the whole player where the browser can, the video alone on iPhone.
  const full = $("[data-full]", figure);
  const box = $(".gv", figure);
  if (!box.requestFullscreen && !video.webkitEnterFullscreen) full.remove();
  full.addEventListener("click", () => {
    if (document.fullscreenElement) document.exitFullscreen();
    else if (box.requestFullscreen) box.requestFullscreen().catch(() => {});
    else {
      try {
        video.webkitEnterFullscreen();
      } catch {
        // iPhone refuses until the video knows its size
      }
    }
  });
  document.addEventListener("fullscreenchange", () => {
    const on = document.fullscreenElement === box;
    full.setAttribute("aria-label", on ? "Leave full screen" : "Full screen");
    $("path", full).setAttribute("d", on ? "M9 4v5H4M20 9h-5V4M15 20v-5h5M4 15h5v5" : "M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5");
  });
  video.removeAttribute("controls");
  video.addEventListener("click", toggle);
  video.addEventListener("play", () => {
    started = true;
    end.hidden = true;
    mid.hidden = true;
    show(true);
    cancelAnimationFrame(frame);
    follow();
  });
  video.addEventListener("pause", () => {
    cancelAnimationFrame(frame);
    show(false);
    sign();
  });
  video.addEventListener("ended", () => {
    offer("Replay");
    draw(Number(line.max));
  });
  video.addEventListener("loadedmetadata", () => Number.isFinite(video.duration) && (line.max = video.duration.toFixed(1)));
  if (Number.isFinite(video.duration)) line.max = video.duration.toFixed(1);
  line.addEventListener("input", () => jump(Number(line.value)));
  line.addEventListener("keydown", (event) => {
    const by = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[event.key];
    if (!by) return;
    event.preventDefault();
    jump(Number(line.value) + by);
  });
  video.addEventListener("waiting", () => (note.hidden = false));
  video.addEventListener("playing", () => (note.hidden = true));
  video.addEventListener("timeupdate", () => draw(video.currentTime));
  video.addEventListener("error", fail);
  const last = $$("source", video).at(-1);
  last.addEventListener("error", fail);
  for (const button of toggles) button.addEventListener("click", toggle);
  $("[data-replay]", figure).addEventListener("click", restart);
  // the whole veil is the target; focus moves to Pause, which stays
  end.addEventListener("click", () => {
    restart();
    toggles[0].focus({ preventScroll: true });
  });
  still.addEventListener("change", () => still.matches && (image ? gifOff() : video.pause()));
  // An error may have fired before these listeners. NO_SOURCE is also a passing state on a first load, so it
  // proves nothing: load again, and a real failure fires "error" where it is heard.
  if (video.networkState === HTMLMediaElement.NETWORK_NO_SOURCE) video.load();
  if (still.matches) offer("Play");
  else {
    video.muted = true;
    play();
  }
}

// Guide cards: the cover; the video plays once while a mouse rests on the card or it has keyboard focus.
// Never on touch, narrow pages or reduced motion, and nothing loads before that.
const covers = [still, matchMedia("(max-width: 760px)"), matchMedia("not ((hover: hover) and (pointer: fine))")];
let stopCard = () => {}; // stops the one card that is playing or about to
for (const card of $$("[data-card]")) {
  let timer, video;
  const stop = () => {
    clearTimeout(timer);
    video?.remove();
    video?.replaceChildren();
    video?.load(); // drops a download still running
    video = undefined;
  };
  const start = (delay) => {
    stopCard();
    stopCard = stop;
    if (covers.some((query) => query.matches)) return;
    timer = setTimeout(() => {
      video = Object.assign(document.createElement("video"), { muted: true, playsInline: true, tabIndex: -1 });
      video.setAttribute("aria-hidden", "true");
      for (const type of ["webm", "mp4"]) video.append(Object.assign(document.createElement("source"), { src: `/media/${card.dataset.card}.${type}`, type: `video/${type}` }));
      video.addEventListener("playing", (event) => event.target.classList.add("on"));
      video.addEventListener("ended", () => {
        video.classList.remove("on"); // fades back to the cover
        timer = setTimeout(stop, 250);
      });
      $(".gv-f", card).append(video);
      video.play()?.catch(() => {}); // the cover stays
    }, delay);
  };
  card.addEventListener("pointerenter", (event) => event.pointerType === "mouse" && start(150));
  card.addEventListener("pointerleave", stop);
  card.addEventListener("focusin", (event) => event.target.matches(":focus-visible") && start(0));
  card.addEventListener("focusout", stop);
  for (const query of covers) query.addEventListener("change", () => query.matches && stop());
}

// Terminal: the page holds the finished story; here it is typed out.
const terminal = $("[data-terminal]");
if (terminal) {
  const screen = $(".lines", terminal);
  const lines = $$("p", screen);
  const texts = lines.map((p) => $(".tx", p).textContent);
  const control = $(".win-k", terminal);
  const name = $(".win-t", terminal);
  const cursor = Object.assign(document.createElement("span"), { className: "cur" });
  let run = 0;
  const label = (text) => (control.textContent = text);
  const finish = () => {
    run++;
    cursor.remove();
    lines.forEach((p, i) => {
      p.hidden = false;
      $(".tx", p).textContent = texts[i];
    });
    name.textContent = "osoji — claude";
    label("Play again");
  };
  const play = async () => {
    const me = ++run;
    const wait = (ms) => new Promise((done) => setTimeout(() => me === run && done(), ms));
    for (const p of lines) p.hidden = true;
    name.textContent = "osoji — zsh";
    label("Skip");
    for (const [i, p] of lines.entries()) {
      const out = $(".tx", p);
      p.hidden = false;
      if (i === 4) name.textContent = "osoji — claude";
      if (p.hasAttribute("data-type")) {
        out.textContent = "";
        out.after(cursor);
        await wait(350);
        for (let k = 1; k <= texts[i].length; k++) {
          out.textContent = texts[i].slice(0, k);
          await wait(45);
        }
        await wait(250);
        cursor.remove();
      } else await wait(600);
    }
    await wait(500);
    finish();
  };
  control.addEventListener("click", () => (control.textContent === "Skip" ? finish() : play()));
  still.addEventListener("change", () => still.matches && finish());
  if (still.matches) label("Play");
  else play();
}

// Search and tag filter on the guides and posts lists
const search = $("#q");
if (search) {
  const items = $$("[data-item]");
  const tags = $$("[data-tag-filter]");
  const empty = $("#empty");
  let tag = "All";
  const apply = () => {
    const words = search.value.trim().toLowerCase();
    let shown = 0;
    for (const item of items) {
      const hit = (tag === "All" || item.dataset.tag === tag) && item.dataset.item.includes(words);
      item.classList.toggle("hide", !hit);
      shown += hit;
    }
    empty.hidden = shown > 0;
  };
  const pick = (next) => {
    tag = next;
    for (const b of tags) b.setAttribute("aria-pressed", b.dataset.tagFilter === tag);
    apply();
  };
  search.addEventListener("input", apply);
  for (const b of tags) b.addEventListener("click", () => pick(b.dataset.tagFilter));
  $("button", empty).addEventListener("click", () => {
    search.value = "";
    pick("All");
    search.focus();
  });
  apply();
}

// "On this page": mark the section being read
const toc = $$(".toc a");
if (toc.length) {
  const heads = toc.map((a) => document.getElementById(a.hash.slice(1)));
  const mark = () => {
    const at = Math.max(0, heads.findLastIndex((h) => h.getBoundingClientRect().top < 160));
    toc.forEach((a, i) => (i === at ? a.setAttribute("aria-current", "true") : a.removeAttribute("aria-current")));
  };
  addEventListener("scroll", mark, { passive: true });
  mark();
}
