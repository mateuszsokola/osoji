// Makes the share images and guide covers from cover-template.html with a local Chrome. No dependencies.
//   node tools/covers/render.mjs cover <name> "Export|X archive" <symbol> <color>   -> site/media/cover-<name>{,-760}.webp
// www/build.mjs --og calls renderAll() for the share images. An unknown symbol or colour, or a cut title, throws.
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";

const TEMPLATE = pathToFileURL(path.join(import.meta.dirname, "cover-template.html")).href;
const SYMBOLS = ["raccoon", "archive", "key", "sweep", "play", "book", "pen", "tag", "mail", "shield", "terminal"];
const COLORS = ["blue", "gold", "green", "rose"];

function findChrome() {
  const found = [
    process.env.CHROME,
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/usr/bin/google-chrome",
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
  ].find((f) => f && existsSync(f));
  if (!found) throw new Error("No Chrome found. Set CHROME to its path.");
  return found;
}

/** A headless Chrome driven over its debugging pipe. It reaches no network. */
async function browser() {
  const profile = mkdtempSync(path.join(tmpdir(), "osoji-covers-"));
  const chrome = spawn(findChrome(), ["--headless=new", "--remote-debugging-pipe", `--user-data-dir=${profile}`, "--host-resolver-rules=MAP * ~NOTFOUND", "--hide-scrollbars", "--force-color-profile=srgb", "--no-first-run"], { stdio: ["ignore", "ignore", "ignore", "pipe", "pipe"] });
  const waiting = new Map();
  let id = 0;
  let buffer = "";
  chrome.stdio[4].setEncoding("utf8").on("data", (chunk) => {
    const parts = (buffer + chunk).split("\0");
    buffer = parts.pop();
    for (const message of parts.map((p) => JSON.parse(p))) {
      const call = waiting.get(message.id);
      if (!call) continue;
      waiting.delete(message.id);
      clearTimeout(call.timer);
      if (message.error) call.reject(new Error(message.error.message));
      else call.resolve(message.result);
    }
  });
  const send = (method, params = {}, sessionId) =>
    new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`Chrome did not answer ${method}`)), 30_000);
      waiting.set(++id, { resolve, reject, timer });
      chrome.stdio[3].write(`${JSON.stringify({ id, method, params, sessionId })}\0`);
    });
  const close = async () => {
    const gone = new Promise((done) => chrome.once("exit", done));
    chrome.kill();
    await gone;
    rmSync(profile, { recursive: true, force: true, maxRetries: 5 });
  };
  const { targetId } = await send("Target.createTarget", { url: "about:blank" });
  const { sessionId } = await send("Target.attachToTarget", { targetId, flatten: true });
  return { send: (method, params) => send(method, params, sessionId), close };
}

/** Loads the template with these options and returns a function that takes screenshots of it. */
async function open(tab, options, width, height, scale) {
  const { title, symbol, color } = options;
  if (!SYMBOLS.includes(symbol)) throw new Error(`Unknown symbol "${symbol}" for "${title}"`);
  if (!COLORS.includes(color)) throw new Error(`Unknown colour "${color}" for "${title}"`);
  const address = `${TEMPLATE}?${new URLSearchParams(Object.entries(options).filter(([, v]) => v))}`;
  await tab.send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: scale, mobile: false });
  await tab.send("Page.navigate", { url: address });
  const value = async (expression) => (await tab.send("Runtime.evaluate", { expression, returnByValue: true })).result.value;
  for (let tries = 0; !(await value(`location.href === ${JSON.stringify(new URL(address).href)} && document.documentElement.dataset.ready === "yes"`)); tries++) {
    if (tries > 200) throw new Error(`The template did not finish for "${title}"`);
    await new Promise((done) => setTimeout(done, 25));
  }
  // A share title is cut when it needs a fourth line (the template hides it) or one word is wider than the column.
  const cut = await value(`(() => {
    const t = document.querySelector(".og-t, .cv-t");
    // A cover title must stay inside the padding and under the raccoon.
    if (!t.matches(".og-t")) return t.getBoundingClientRect().right > ${width} - 80 || t.offsetHeight + t.previousElementSibling.getBoundingClientRect().height > t.parentElement.clientHeight;
    t.style.webkitLineClamp = "unset";
    const { lineHeight, paddingBottom } = getComputedStyle(t);
    const lines = Math.round((t.offsetHeight - parseFloat(paddingBottom)) / parseFloat(lineHeight));
    const wide = t.scrollWidth > t.clientWidth + 2;
    t.style.webkitLineClamp = "";
    return lines > 3 || wide;
  })()`);
  if (cut) throw new Error(`The title does not fit, shorten it: "${title}"`);
  return async (params) => Buffer.from((await tab.send("Page.captureScreenshot", params)).data, "base64");
}

/** images: [{ file, title, symbol, color, label?, tag?, date? }] as 1200x630 JPEG. */
export async function renderAll(images) {
  const tab = await browser();
  try {
    for (const { file, ...options } of images) {
      const shot = await open(tab, { format: "og", ...options }, 1200, 630, 1);
      mkdirSync(path.dirname(file), { recursive: true });
      writeFileSync(file, await shot({ format: "jpeg", quality: 90 }));
    }
  } finally {
    await tab.close();
  }
}

/** A guide cover: 2560 px for the guide page, 760 px for cards. */
async function renderCover(name, title, symbol, color) {
  const out = path.join(import.meta.dirname, "../../site/media", `cover-${name}`);
  const tab = await browser();
  try {
    const shot = await open(tab, { format: "cover", title, symbol, color }, 1280, 800, 2);
    writeFileSync(`${out}.webp`, await shot({ format: "webp", quality: 88 }));
    const clip = { x: 0, y: 0, width: 1280, height: 800, scale: 760 / 1280 / 2 };
    writeFileSync(`${out}-760.webp`, await shot({ format: "webp", quality: 90, clip }));
  } finally {
    await tab.close();
  }
}

if (import.meta.filename === process.argv[1]) {
  const [kind, name, title, symbol = "play", color = "gold"] = process.argv.slice(2);
  if (kind !== "cover" || !name || !title) throw new Error('Usage: node tools/covers/render.mjs cover <name> "Short|title" [symbol] [color]');
  await renderCover(name, title, symbol, color);
  console.log(`site/media/cover-${name}.webp and -760.webp`);
}
