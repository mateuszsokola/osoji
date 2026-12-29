// Builds osoji.sh into _site/: node www/build.mjs [--og] [--serve [port]]. No dependencies.
// --og also remakes the share images in site/og/ with a local Chrome (tools/covers/). They are committed.
// Words live in www/content/ (docs, posts) and below (the other pages). site/ is copied as it is.
import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import path from "node:path";
import { renderAll } from "../tools/covers/render.mjs";
import { callout, codeBlock, esc, frontMatter, fromHtml, inline, markdown, plainMarkdown, slug, stroke } from "./markdown.mjs";

const ROOT = path.join(import.meta.dirname, "..");
const OUT = path.join(ROOT, "_site");
const URL_ = "https://osoji.sh";
/** Cloudflare Web Analytics site token. Public by design; empty means no beacon. */
const CF_TOKEN = "59f31b72405b4ea493cde718c7ea2b4c";
const EMAIL = "contact@mateush.email";
const REPO = "https://github.com/mateuszsokola/osoji";
const INSTALL = "npx -y osoji install";

const HOME_HEADING = "5,000 tweets. Which old takes must go?";

const DOCS = [
  ["Start", ["How it works", "Installation", "Troubleshooting"]],
  ["Use", ["Open osoji", "Ask AI and select", "Ask in the terminal", "Sort all your posts", "Bulk remove old X posts"]],
  ["Reference", ["CLI commands", "MCP tools", "Limits and cost"]],
];

/** Old addresses that send people on: [from, to, title]. The host has no redirects, so each is a small page. */
const MOVED = [
  ["/docs/index", "/docs/how-it-works", "How it works"],
  ["/docs/search-and-tick", "/docs/ask-ai-and-select", "Ask AI and select what to remove"],
  ["/docs/remove", "/docs/bulk-remove-old-x-posts", "Bulk remove old X posts"],
];

const GUIDES = [
  {
    slug: "x-archive",
    cover: "archive",
    og: { symbol: "archive", color: "blue" },
    video: "x-archive",
    title: "How to export X archive",
    time: "2 minutes, then up to 24 hours of waiting",
    count: "4 steps",
    duration: "0:31",
    published: "2026-12-23T17:42:00Z",
  },
  {
    slug: "x-api",
    cover: "client-id",
    og: { symbol: "key", color: "gold" },
    video: "x-api",
    title: "How to get an X API Client ID",
    time: "10 minutes",
    count: "5 steps",
    duration: "1:22",
    published: "2026-12-23T17:42:00Z",
  },
  {
    slug: "first-cleanup",
    cover: "first-batch",
    og: { symbol: "sweep", color: "green" },
    video: "demo",
    title: "Remove your first batch of X posts",
    time: "5 minutes",
    count: "4 steps",
    duration: "0:41",
    published: "2026-12-23T17:42:00Z",
  },
  {
    slug: "from-the-terminal",
    cover: "terminal",
    og: { symbol: "terminal", color: "rose" },
    video: "terminal",
    title: "Clean up X from your terminal",
    time: "5 minutes",
    count: "4 steps",
    duration: "0:49",
    published: "2026-12-29T08:40:00Z",
  },
];

const CHANGES = [
  {
    version: "0.6.0",
    date: "2026-12-29",
    post: "/posts/v0-6-0",
    changes: ["Cleanup page: your agent sorts your posts, you decide", "Remove from the terminal: see the cost, then type `DELETE` to confirm", "Set your own batch size. Above 50, osoji warns you first", "Your agent can open the right view for you, such as Selected", "The page shows what your agent is doing when you ask in the terminal", "One list holds up to 2,000 posts", "Lists sent while the page is loading now open"],
  },
  {
    version: "0.5.0",
    date: "2026-12-29",
    post: "/posts/v0-5-0",
    changes: ["Paste long prompts: the ask box takes up to 20,000 characters and shows the length", "Ask in Claude Code or Codex: what it finds opens on the page", "The page stays usable when your agent stops listening", "Long searches no longer end with “No answer” after 5 minutes"],
  },
  {
    version: "0.4.0",
    date: "2026-12-28",
    post: "/posts/v0-4-0",
    changes: ["osoji tells you when a newer version is out, and never installs it without your yes", "Files saved by an older osoji are upgraded for you", "`osoji --version` shows which version you have"],
  },
  {
    version: "0.3.0",
    date: "2026-12-23",
    post: "/posts/v0-3-0",
    changes: ["A short video shows how osoji works, inside the app", "A simpler bar above the list of posts", "osoji no longer reads an X Client Secret", "Every agent tool says if it only reads or also changes something", "Clearer words: removed posts can’t be “restored”", "The setup page names your Downloads and Desktop folders on Windows, too"],
  },
  {
    version: "0.2.1",
    date: "2026-12-21",
    post: "/posts/v0-2-1",
    changes: ["No surprise updates: the plugin uses one exact osoji version", "Every release needs approval before it goes out", "The safety note is easier to understand", "osoji is easier to find, thanks to keywords"],
  },
  {
    version: "0.2.0",
    date: "2026-12-21",
    post: "/posts/v0-2-0",
    changes: ["The first public release", "Big archives that X splits into several files now load", "The verified badge shows correctly"],
  },
];

// ---- shared pieces ----

const LOGO = (size) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 320" role="img" aria-label="osoji raccoon" width="${size}" height="${size}" style="display:block"><g fill="currentColor"><path fill="none" stroke="currentColor" stroke-width="10" stroke-linejoin="round" d="M25 218 58 139 46 121 60 51 132 98 208 118 245 168 284 164 277 180 214 240 82 276Z"></path><path fill="none" stroke="currentColor" stroke-width="7" stroke-linejoin="round" d="M58 139 132 98 25 218M82 276 192 193"></path><path fill-rule="evenodd" d="M25 218 203 136 245 168 192 196ZM209 171a16 16 0 1 0-32 0 16 16 0 1 0 32 0"></path><path d="M258 165 291 159 278 183ZM282 100Q285 118 301 121Q285 124 282 142Q279 124 263 121Q279 118 282 100"></path></g></svg>`;

const GITHUB = `<svg viewBox="0 0 24 24" aria-hidden="true" fill="currentColor"><path d="M12 .297c-6.63 0-12 5.373-12 12 0 5.303 3.438 9.8 8.205 11.385.6.113.82-.258.82-.577 0-.285-.01-1.04-.015-2.04-3.338.724-4.042-1.61-4.042-1.61C4.422 18.07 3.633 17.7 3.633 17.7c-1.087-.744.084-.729.084-.729 1.205.084 1.838 1.236 1.838 1.236 1.07 1.835 2.809 1.305 3.495.998.108-.776.417-1.305.76-1.605-2.665-.3-5.466-1.332-5.466-5.93 0-1.31.465-2.38 1.235-3.22-.135-.303-.54-1.523.105-3.176 0 0 1.005-.322 3.3 1.23.96-.267 1.98-.399 3-.405 1.02.006 2.04.138 3 .405 2.28-1.552 3.285-1.23 3.285-1.23.645 1.653.24 2.873.12 3.176.765.84 1.23 1.91 1.23 3.22 0 4.61-2.805 5.625-5.475 5.92.42.36.81 1.096.81 2.22 0 1.606-.015 2.896-.015 3.286 0 .315.21.69.825.57C20.565 22.092 24 17.592 24 12.297c0-6.627-5.373-12-12-12"></path></svg>`;
const OUT_ARROW = "M7 17 17 7M8 7h9v9";
const arrow = (size = 18, style = "") => stroke(OUT_ARROW, ` width="${size}" height="${size}"${style && ` style="${style}"`}`);

const NAV = [["Docs", "/docs/how-it-works"], ["Guides", "/guides/"], ["Changelog", "/changelog"]];

function header(active) {
  const links = NAV.map(([label, href]) => `<a href="${href}"${label === active ? ' aria-current="page"' : ""}>${label}</a>`).join("");
  return `<header class="hd">
<div class="wrap hd-in">
<a class="brand" href="/" aria-label="osoji home">${LOGO(44)}<span>osoji</span></a>
<nav class="nav" aria-label="Main">${links}</nav>
<a class="btn gho gh" href="${REPO}" target="_blank" rel="noopener" aria-label="osoji on GitHub (opens in a new tab)">${GITHUB}</a>
<a class="btn pri" href="/docs/installation">Install</a>
<button type="button" class="btn sec burger js-only" aria-expanded="false" aria-controls="menu" data-toggle="menu" data-open="Close" data-closed="Menu">Menu</button>
</div>
<nav class="menu" id="menu" aria-label="Mobile">${links}<a class="ext" href="${REPO}" target="_blank" rel="noopener" aria-label="GitHub (opens in a new tab)">GitHub${arrow()}</a></nav>
</header>`;
}

const HOODIES = {
  sky: "Mateusz Sokola in a blue hoodie, looking over his sunglasses",
  raspberry: "Mateusz Sokola in a pink hoodie, looking over his sunglasses",
  purple: "Mateusz Sokola in a purple hoodie and a black cap",
  charcoal: "Mateusz Sokola in a black hoodie, looking over his sunglasses",
};

const author = (hoodie) => `<div class="wrap"><section class="author" aria-labelledby="author-h">
<img src="/media/author-${hoodie}.jpg" alt="${HOODIES[hoodie]}" width="144" height="144" loading="lazy">
<div class="stack" style="gap:12px;align-items:flex-start"><h2 class="h3" id="author-h">About the author</h2><p>I’m Mateusz Sokola, a developer living in Dubai, and I made osoji. I work at stakefish, a crypto staking company with $1.3 billion staked.</p><p>I got into AI in 2017, when I co-created a system that protects small companies from hackers and data leaks. Later, I was the sixth person hired to start AIQ, where I built its first AI products for oil and gas. Today it is worth over $1.4 billion.</p><a class="btn sec" href="https://mateu.sh" style="margin-top:8px">Visit mateu.sh</a></div>
</section></div>`;

const FOOTER = `<footer class="ft"><div class="wrap ft-in">
<div class="stack" style="gap:14px;align-items:flex-start">${LOGO(88)}<p class="h3">declutter your digital past</p></div>
<ul><li><a href="/docs/how-it-works">Docs</a></li><li><a href="/guides/">Guides</a></li><li><a href="/posts/">Posts</a></li><li><a href="/contact">Contact</a></li></ul>
<ul><li><a href="${REPO}">GitHub</a></li><li><a href="https://www.npmjs.com/package/osoji">npm</a></li><li><a href="/llms.txt">llms.txt</a></li><li><a href="/privacy">Privacy</a></li></ul>
<div class="ft-end small"><p>Made by Mateusz Sokola</p></div>
</div></footer>`;

const BEACON = CF_TOKEN && `<!-- Cloudflare Web Analytics: no cookies, no consent banner needed -->
<script type="module" src="https://static.cloudflareinsights.com/beacon.min.js" data-cf-beacon='{"token": "${CF_TOKEN}"}'></script>`;

/** Where a page's share image lives. The 404 page has no address of its own, so it shows the home image. */
const ogPath = (url) => `/og${url === "/404" || url === "/" ? "/index" : url.endsWith("/") ? `${url}index` : url}.jpg`;

const shareTags = (url, alt) => `<meta property="og:type" content="website">
<meta property="og:site_name" content="osoji">
${url === "/404" ? "" : `<meta property="og:url" content="${URL_}${url}">\n`}<meta property="og:image" content="${URL_}${ogPath(url)}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="${esc(url === "/404" ? HOME_HEADING : alt)}">
<meta name="twitter:card" content="summary_large_image">`;

/** JSON-LD: tells search engines what a page is. Only what the page itself shows. */
const jsonLd = (items) =>
  items?.length ? `<script type="application/ld+json">${JSON.stringify({ "@context": "https://schema.org", "@graph": items }).replaceAll("<", "\\u003c")}</script>\n` : "";
/** The same @id as on mateu.sh, so both sites name one person. */
const PERSON = { "@type": "Person", "@id": "https://mateu.sh/#person", name: "Mateusz Sokola", url: "https://mateu.sh/" };
/** The path to a page: [[label, address]]. The last one is the page itself. A docs group like "Start" has no address, so it is left out. */
const pathData = (...parts) => ({
  "@type": "BreadcrumbList",
  name: parts.at(-1)[0],
  itemListElement: parts.map(([name, href], i) => ({ "@type": "ListItem", position: i + 1, name, item: URL_ + href })),
});

/** One whole page. `url` is its path on the site, `data` its JSON-LD. */
function page({ url, title, description, hoodie, active, main, og, data }) {
  const full = url === "/" ? "osoji · bulk-remove your old posts from X" : `${title} · osoji`;
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(full)}</title>
<meta name="description" content="${esc(description)}">
${url === "/404" ? '<meta name="robots" content="noindex">' : `<link rel="canonical" href="${URL_}${url}">`}
<meta property="og:title" content="${esc(full)}">
${shareTags(url, og?.title ?? title)}
<meta property="og:description" content="${esc(description)}">
<meta name="color-scheme" content="dark light">
<meta name="theme-color" content="#0b0d10">
<meta name="theme-color" content="#ffffff" media="(prefers-color-scheme: light)">
<link rel="icon" href="/favicon.ico" sizes="32x32">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="preload" href="/fonts/instrument-serif.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="/site.css">
${MD_PAGES.has(url) ? `<link rel="alternate" type="text/markdown" href="${mdPath(url)}">\n` : ""}${jsonLd(data)}<script>document.documentElement.classList.add("js")</script>
<script type="module" src="/site.js"></script>
</head>
<body class="os">
<a class="skip" href="#main">Skip to content</a>
${header(active)}
<main id="main">
${main}
</main>
${author(hoodie)}
${FOOTER}
${BEACON}
</body>
</html>
`;
}

const installChip = `<div class="inst"><code>${INSTALL}</code><button type="button" class="copy js-only" data-copy="${INSTALL}" aria-live="polite">Copy</button></div>`;

const crumb = (...parts) =>
  `<nav class="crumb" aria-label="Breadcrumb">${parts.map(([label, href]) => (href ? `<a href="${href}">${esc(label)}</a>` : `<span${label === parts.at(-1)[0] ? ' aria-current="page"' : ""}>${esc(label)}</span>`)).join('<span aria-hidden="true">/</span>')}</nav>`;

const REPLAY_ICON = `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 12a8 8 0 1 1-2.6-5.9M20 3v4.5h-4.5"></path></svg>`;

function video(g) {
  const name = g.video;
  const movie = `<video muted playsinline controls preload="metadata" width="960" height="600" poster="/media/cover-${g.cover}.webp" aria-label="Silent video: ${esc(g.title)}. The steps on this page say the same."><source src="/media/${name}.webm" type="video/webm"><source src="/media/${name}.mp4" type="video/mp4"></video>`;
  const [minutes, seconds] = g.duration.split(":").map(Number);
  const button = (data, label, icon) => `<button type="button" class="gv-i" ${data} aria-label="${label} video: ${esc(g.title)}">${icon}</button>`;
  return `<figure data-video="${name}" data-title="${esc(g.title)}" data-duration="${g.duration}" data-gif="/media/${name}.gif">
<div class="gv">
<div class="gv-f">${movie}<span class="gv-mid" aria-hidden="true" hidden><svg viewBox="0 0 24 24" fill="currentColor"><path d="M8 5l11 7-11 7z"></path></svg></span><div class="gv-end" hidden><button type="button" class="gv-big" aria-label="Replay video: ${esc(g.title)}">${REPLAY_ICON}<svg viewBox="0 0 24 24" aria-hidden="true" fill="currentColor"><path d="M8 5l11 7-11 7z"></path></svg><span>Replay</span></button></div><span class="gv-n" role="status" hidden>Loading video</span></div>
<div class="gv-b js-only" role="group" aria-label="Video controls: ${esc(g.title)}">
${button("data-play", "Play", `<svg viewBox="0 0 24 24" aria-hidden="true" fill="currentColor"><path d="M8 5l11 7-11 7z"></path></svg>`)}
${button("data-replay", "Replay", REPLAY_ICON)}
<span class="gv-w"><input class="gv-t" type="range" min="0" max="${minutes * 60 + seconds}" step="0.1" value="0" aria-label="Video timeline" aria-valuetext="0:00 of ${g.duration}"></span>
<span class="gv-c" data-clock>0:00 / ${g.duration}</span>
<button type="button" class="gv-i gv-fs" data-full aria-label="Full screen"><svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5"></path></svg></button>
</div>
</div>
</figure>`;
}

/** The whole card is one link. The cover shows; site.js adds the video on mouse hover or keyboard focus. */
const guideCard = (g, level) => `<article class="gc stack" data-card="${g.video}" style="gap:18px">
<div class="gv-f"><img src="/media/cover-${g.cover}-760.webp" alt="" width="760" height="475" loading="lazy"></div>
<div class="stack" style="gap:8px"><${level} class="h3"><a class="gc-a" href="/guides/${g.slug}" style="color:var(--ink)">${esc(g.title)}</a></${level}><p class="dim small">${g.time}</p><p class="small">${g.count}</p></div></article>`;

const tagBadge = (tag) => `<span class="badge${tag === "Release" ? " rel" : ""}">${tag}</span>`;
const when = (date) => `<time class="dim small" datetime="${date}">${date}</time>`;

const postRow = (p, level) => `<article class="post" data-item="${esc(`${p.title} ${p.excerpt}`.toLowerCase())}" data-tag="${p.tag}">
<div class="stack" style="gap:10px;align-items:flex-start">${tagBadge(p.tag)}${when(p.date)}</div>
<div class="stack" style="gap:10px"><${level} class="h3"><a href="/posts/${p.slug}" style="color:var(--ink)">${esc(p.title)}</a></${level}>${p.excerpt ? `<p>${esc(p.excerpt)}</p>` : ""}</div>
</article>`;

const searchField = (label) => `<div class="fld srch js-only" style="flex-direction:column"><label for="q">${label}</label><input class="in" id="q" type="search" autocomplete="off"></div>`;
const emptyState = (what) => `<div class="card stack" id="empty" hidden style="align-items:flex-start;gap:18px;padding:48px 40px" role="status"><h2 class="h3">No ${what} match that search.</h2><button type="button" class="btn sec">Show all ${what}</button></div>`;

const pager = (label, previous, next) =>
  `<nav class="pn" aria-label="Previous and next ${label}" style="margin-top:32px">${previous ? `<a href="${previous[1]}"><span>Previous${label === "post" ? " post" : ""}</span>${esc(previous[0])}</a>` : ""}${next ? `<a class="nx" href="${next[1]}"><span>Next${label === "post" ? " post" : ""}</span>${esc(next[0])}</a>` : ""}</nav>`;

// ---- content ----

const read = (file) => frontMatter(readFileSync(path.join(import.meta.dirname, "content", file), "utf8"));
const docs = DOCS.flatMap(([group, titles]) => titles.map((name) => ({ group, ...read(`docs/${slug(name)}.md`), name, url: `/docs/${slug(name)}` })));
/** Newest first, as the list shows them. Previous and next go from the oldest. */
const posts = ["v0-6-0", "v0-5-0", "v0-4-0", "v0-3-0", "v0-2-1", "v0-2-0"].map((s) => {
  const p = read(`posts/${s}.md`);
  return { slug: s, ...p, date: p.date.slice(0, 10), published: p.date }; // pages show the day, search engines get the time
});
const inOrder = [...posts].reverse();

// ---- pages ----

const TERMINAL = [
  ["", "", "# bulk-remove your old posts from X", "dim"],
  ["ok", "➜ ~ ", INSTALL, "", true],
  ["ok", "✔ ", "added to Claude Code and Codex", "dim"],
  ["ok", "➜ ~ ", "claude", "gap", true],
  ["blue", "> ", "/osoji", "gap", true],
  ["ok", "● ", "osoji is open in your browser", "dim"],
  ["blue", "> ", "find my old crypto takes", "", true],
  ["ok", "● ", "found 48 posts. you pick what goes away.", "dim"],
];

const terminal = `<div class="win" data-terminal>
<div class="win-b"><i style="background:#ff5f57"></i><i style="background:#febc2e"></i><i style="background:#28c840"></i><span class="win-t" aria-hidden="true">osoji — claude</span><button type="button" class="win-k js-only">Play again</button></div>
<div class="win-s"><div class="lines">${TERMINAL.map(([color, mark, text, cls, typed]) => `<p class="${cls === "gap" ? "gap" : ""}"${typed ? " data-type" : ""}>${mark && `<span style="color:var(--${color})">${esc(mark)}</span>`}<span class="tx"${cls === "dim" ? ' style="color:var(--dim)"' : ""}>${esc(text)}</span></p>`).join("")}</div></div>
</div>`;

const WANTS = [
  ["One person", "Your whole history with an ex, an old boss or someone you blocked."],
  ["Old opinions", "Takes on sensitive subjects, like patriarchy, that you would word differently today."],
  ["Crypto tips", "The coins you recommended and would rather not be quoted on."],
  ["Repeats", "The same joke or link, posted again and again."],
  ["Posts nobody liked", "Years of noise between you and your best posts."],
  ["Not sure?", "Ask “what should I remove?” and get suggestions."],
];
const FACTS = [["Removes", "Posts, replies, reposts, likes"], ["Works in", "Claude Code, Codex"], ["Runs on", "Your computer"], ["Cost", "About $0.01 per removal, paid to X"]];

const SUMMARY = "Bulk-remove your old posts (tweets), replies, reposts and likes from X. An open-source plugin for Claude Code and Codex: ask your AI to find them, pick what goes away.";
const home = () => ({
  url: "/",
  title: "osoji",
  og: { title: HOME_HEADING },
  description: SUMMARY,
  data: [
    { "@type": "WebSite", "@id": `${URL_}/#website`, name: "osoji", alternateName: "osoji.sh", url: `${URL_}/`, inLanguage: "en" },
    {
      "@type": "SoftwareApplication",
      "@id": `${URL_}/#app`,
      name: "osoji",
      description: SUMMARY,
      url: `${URL_}/`,
      image: URL_ + ogPath("/"),
      applicationCategory: "UtilitiesApplication",
      operatingSystem: "macOS, Windows, Linux",
      softwareVersion: CHANGES[0].version,
      softwareRequirements: "Node 22.12 or newer, Claude Code or Codex",
      license: "https://opensource.org/license/mit",
      sameAs: [REPO, "https://www.npmjs.com/package/osoji"],
      offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
      author: PERSON,
    },
  ],
  hoodie: "purple",
  main: `<section class="hero"><div class="glow"></div>
<svg class="crease" viewBox="0 0 1440 900" preserveAspectRatio="xMidYMid slice" aria-hidden="true" fill="none" stroke="currentColor"><path d="M1230 128 0 640M1230 128 420 900M1230 128 1440 520M1230 128 760 0M1230 128 1440 60M0 640 420 900M1440 520 980 900"></path><path fill="currentColor" stroke="none" d="M1230 98Q1234 124 1260 128Q1234 132 1230 158Q1226 132 1200 128Q1226 124 1230 98"></path></svg>
<div class="wrap hero-in"><h1 class="h1 hero-h">${HOME_HEADING}</h1>
<div class="hero-g"><div class="stack" style="gap:28px;align-items:flex-start"><p class="lede">Don’t scroll through years of posts. AI finds the ones you regret, you decide what goes.</p>${installChip}<a class="u" href="/docs/installation" style="display:inline-flex;min-height:28px;align-items:center">Read the install docs</a></div>
<div>${terminal}</div></div></div></section>
<section class="wrap" aria-label="Facts"><dl class="facts">${FACTS.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join("")}</dl></section>
<section class="wrap sec"><h2 class="h2" style="margin-bottom:48px">What do you want gone?</h2>
<ul class="g3" style="row-gap:48px">${WANTS.map(([h, t]) => `<li class="stack" style="gap:12px;padding-top:22px;border-top:1px solid var(--dim)"><h3 class="h3">${h}</h3><p>${t}</p></li>`).join("")}</ul>
<p class="lede" style="margin-top:56px">Press Remove and osoji removes it for you.</p></section>
<section class="wrap"><div class="card trust"><h2 class="h1" style="font-size:clamp(38px,5.2cqi,72px)">New job? Changed your mind? A joke that aged badly?</h2>
<div class="stack" style="gap:18px"><p class="lede">AI goes through everything for you.</p><p>Say what bothers you and get a list to choose from, instead of reading years of old posts.</p><a class="u" href="/docs/how-it-works">How it works</a></div></div></section>
<section class="wrap sec"><div class="row" style="justify-content:space-between;gap:12px 24px;margin-bottom:40px"><h2 class="h2">Guides</h2><a class="u" href="/guides/">All guides</a></div>
<div class="g2">${GUIDES.map((g) => `<div>${guideCard(g, "h3")}</div>`).join("")}</div></section>
<section class="wrap" style="padding-bottom:104px"><div class="row" style="justify-content:space-between;gap:12px 24px;margin-bottom:28px"><h2 class="h2">Latest post</h2><a class="u" href="/posts/">All posts</a></div>
${postRow(posts[0], "h3")}</section>`,
});

function docPage(d, i) {
  const { html, headings } = markdown(d.body);
  const menu = () => DOCS.map(([group, titles]) => `<div><p class="grp">${group}</p><ul>${titles.map((name) => `<li><a href="/docs/${slug(name)}"${name === d.name ? ' aria-current="page"' : ""}>${name}</a></li>`).join("")}</ul></div>`).join("");
  const toc = headings.length > 1 ? `<nav class="toc" aria-label="On this page"><p class="grp">On this page</p><ul>${headings.map((h, n) => `<li><a href="#${h.id}"${n ? "" : ' aria-current="true"'}>${esc(h.text)}</a></li>`).join("")}</ul></nav>` : "";
  return {
    url: d.url,
    title: d.title,
    og: { symbol: "book", label: `Docs / ${d.group}`, ...(d.share && { title: d.share }) },
    description: d.lede,
    data: [pathData(["Docs", "/docs/how-it-works"], [d.title, d.url])],
    hoodie: "charcoal",
    active: "Docs",
    main: `<div class="wrap docs">
<div class="side"><nav class="stack" style="gap:28px" aria-label="Docs">${menu()}</nav>
<details class="card" style="padding:0 18px"><summary style="min-height:48px;display:flex;align-items:center;font-weight:600;cursor:pointer;justify-content:space-between"><span>Docs menu: ${d.name}</span>${stroke("M5 9l7 7 7-7", ' width="16" height="16"')}</summary><nav class="stack" style="gap:24px;padding:8px 12px 18px" aria-label="Docs">${menu()}</nav></details></div>
<article class="prose">${crumb(["Docs", "/docs/how-it-works"], [d.group], [d.title])}<h1 class="h1">${esc(d.title)}</h1>${d.lede ? `<p class="lede">${esc(d.lede)}</p>` : ""}
${html}
${pager("page", i ? [docs[i - 1].title, docs[i - 1].url] : ["Home", "/"], docs[i + 1] && [docs[i + 1].title, docs[i + 1].url])}</article>
${toc}
</div>`,
  };
}

const guidesIndex = () => ({
  url: "/guides/",
  title: "Guides",
  og: { symbol: "play", color: "gold" },
  description: "From your first download to a clean profile.",
  hoodie: "raspberry",
  active: "Guides",
  main: `<div class="wrap" style="padding-top:72px;padding-bottom:104px">
<div class="row" style="justify-content:space-between;align-items:flex-end;gap:28px;margin-bottom:52px"><div class="stack" style="gap:14px"><h1 class="h1">Guides</h1><p class="lede">From your first download to a clean profile.</p></div>${searchField("Search guides")}</div>
<div class="g2">${GUIDES.map((g) => `<div class="card-w" data-item="${esc(g.title.toLowerCase())}">${guideCard(g, "h2")}</div>`).join("")}</div>
${emptyState("guides")}</div>`,
});

const external = (href, label, html) => `<a class="u" href="${href}" target="_blank" rel="noopener" aria-label="${label} (opens in a new tab)">${html}</a>`;
const urlBar = (href, html) => `<p style="margin-top:12px"><a class="url" href="${href}" target="_blank" rel="noopener" aria-label="${href.replace("https://", "")} (opens in a new tab)">${stroke("M5 11h14v10H5zM8 11V7a4 4 0 0 1 8 0v4")}<span>${html}</span>${stroke(OUT_ARROW)}</a></p>`;
const nextCard = (title, text, small, href, button) => `<div class="card stack" style="gap:12px;padding:28px;align-items:flex-start"><p class="dim small">What next</p><h2 class="h3">${title}</h2><p>${text}</p>${small ? `<p class="small dim">${small}</p>` : ""}<a class="btn sec" href="${href}" style="margin-top:8px">${button}</a></div>`;
const notInstalled = `<div class="stack" style="gap:12px;align-items:flex-start"><p style="font-weight:600">Not installed yet?</p>${installChip}</div>`;

const DOWNLOAD = "https://x.com/settings/download_your_data";
const GUIDE_PAGES = {
  "x-archive": {
    hoodie: "sky",
    lede: "Your oldest posts are in your X archive. Here is how to get it.",
    steps: `<ol class="steps lede">
<li>Find ${external(DOWNLOAD, "Download an archive of your data", `Download an archive of your <span style="white-space:nowrap">data${arrow(18, "margin-left:4px;vertical-align:-2px")}</span>`)} in X settings.${urlBar(DOWNLOAD, "x.com/settings/<wbr>download_your_data")}<dl class="path"><div><dt>Browser</dt><dd>More › Settings and privacy › Your account</dd></div><div><dt>X app</dt><dd>Profile icon › Settings and privacy › Your account</dd></div></dl></li>
<li>Confirm your password, then press <b>Request archive</b>.</li>
<li class="wait">${stroke("M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18M12 7v5l3.5 2")}<span>It can take up to 24h to get your archive.</span></li>
<li>Download the archive when X emails you.</li>
<li>Keep it in your <code class="cd">Downloads</code> folder. osoji finds it for you.</li>
</ol>`,
    aside: nextCard("How to get an X API Client ID", "So osoji can remove posts from your account.", "10 minutes, 5 steps", "/guides/x-api", "Get your Client ID") + notInstalled,
  },
  "x-api": {
    hoodie: "charcoal",
    lede: "This lets osoji remove posts from your account. You set it up once.",
    steps: `<ol class="steps lede">
<li>Sign in to the ${external("https://console.x.com", "X Developer Console", `X Developer <span style="white-space:nowrap">Console${arrow(18, "margin-left:4px;vertical-align:-2px")}</span>`)} with the account you want to clean up.${urlBar("https://console.x.com", "console.x.com")}</li>
<li>Press <b>Create App</b>. Any name works. Choose <b>Pay Per Use</b>.</li>
<li>Buy a few dollars of credits. Removing a post costs about $0.01.</li>
<li>In <b>Keys &amp; Tokens</b>, find <b>User authentication settings</b> and press <b>Set up</b>. Fill in:
<dl class="path wide"><div><dt>App permissions</dt><dd>Read and write</dd></div><div><dt>Type of app</dt><dd>Native app</dd></div></dl>
<div style="margin-top:14px">${codeBlock("http://127.0.0.1:5317/api/auth/callback", "Callback URI / redirect URL")}</div>
<dl class="path wide"><div><dt>Website URL</dt><dd>https://x.com/ and your username</dd></div><div><dt>Everything else</dt><dd>Leave it empty</dd></div></dl></li>
<li>Press <b>Save changes</b> and copy the <b>Client ID</b>. Paste it into osoji and press <b>Connect X</b>.</li>
</ol>
<div class="stack" style="gap:16px">${callout("warn", "Copy only the Client ID", "Keep your Client Secret and API keys to yourself. osoji never needs them.")}${callout("note", "X login failed?", 'The callback must match exactly. <code class="cd">localhost</code> does not work.')}</div>`,
    aside: nextCard("Remove your first batch of X posts", "You have everything you need. Time to choose what goes.", "5 minutes, 4 steps", "/guides/first-cleanup", "Remove some posts") + notInstalled,
  },
  "first-cleanup": {
    hoodie: "raspberry",
    lede: "Say what you want gone. AI finds it, you decide.",
    steps: `<ol class="steps lede">
<li>Type <code class="cd">/osoji</code> in Claude Code, or say <code class="cd">open osoji</code> in Codex.</li>
<li>Ask for what you want gone, like “old crypto takes”. No idea? Try <b>What should I remove?</b></li>
<li>Tick the posts and press <b>Remove</b>.</li>
<li>Type <b>DELETE</b> if you picked more than 5. You can close the tab, just keep your computer awake.</li>
</ol>
<div class="stack" style="gap:16px">${callout("warn", "Take a second look", "Removed posts can’t be restored. Likes and reposts can.")}${callout("note", "More than 50 posts?", "Remove them in batches of up to 50. X allows about 50 per 15 minutes, and osoji waits for you.")}</div>`,
    aside:
      nextCard("What else could go?", "An old boss, a crypto tip, the same joke five times.", "", "/#wants", "Get ideas") +
      `<div class="stack" style="gap:12px"><p style="font-weight:600">Have these ready</p><ul class="bul"><li><a class="u" href="/docs/installation">osoji, installed</a></li><li><a class="u" href="/guides/x-archive">Your X archive</a></li><li><a class="u" href="/guides/x-api">Your X API Client ID</a></li></ul></div>`,
  },
  "from-the-terminal": {
    hoodie: "sky",
    lede: "Ask in Claude Code or Codex. Use the page only to pick and remove.",
    steps: `<ol class="steps lede">
<li>Type <code class="cd">/osoji</code> in Claude Code, or say <code class="cd">open osoji</code> in Codex. The page opens in your browser.</li>
<li>Go back to the terminal and say what you want gone. Long rules are fine.</li>
<li>Look at the page. What your agent found opens there by itself.</li>
<li>Tick the posts and press <b>Remove</b>. For more than 5, type <b>DELETE</b>. Press <b>See queue</b> to watch the progress.</li>
</ol>
<div class="stack" style="gap:16px">${callout("note", "Need a prompt to start from?", 'Copy one from <a class="u" href="/docs/ask-in-the-terminal#use-a-long-prompt">Use osoji from the terminal</a>.')}${callout("warn", "Keep the terminal open", "The page needs your agent running.")}</div>`,
    aside:
      nextCard("Use osoji from the terminal", "Long prompts, finding old lists, and what to do when the agent isn’t listening.", "", "/docs/ask-in-the-terminal", "Read the docs") +
      `<div class="stack" style="gap:12px"><p style="font-weight:600">Have these ready</p><ul class="bul"><li><a class="u" href="/docs/installation">osoji 0.5.0 or newer</a></li><li><a class="u" href="/guides/x-archive">Your X archive</a></li><li><a class="u" href="/guides/x-api">Your X API Client ID</a></li></ul></div>`,
  },
};

// marketing/step-shots.py makes these: <cover>-<step>: [what, width, height, alt]
const STEP_SHOTS = {
  'archive-1': ['find', 1264, 680, 'X settings, Your account. Download an archive of your data is outlined.'],
  'archive-2': ['request', 1264, 480, 'Download an archive of your data page. The Request archive button is outlined.'],
  'archive-3': ['download', 1264, 480, 'The archive is ready. The Download archive button is outlined.'],
  'archive-4': ['load', 1264, 680, 'osoji lists the zip in Downloads. The Load this archive button is outlined.'],
  'client-id-2': ['create-app', 1280, 680, 'Create app window with a name and Pay Per Use chosen. The Create button is outlined.'],
  'client-id-3': ['credits', 1280, 600, 'Buy credits window with $10 chosen. The Buy button is outlined.'],
  'client-id-4': ['settings', 1600, 1180, 'User authentication settings filled in: Read and write, Native app, callback and website. The Save changes button is outlined.'],
  'client-id-5': ['copy', 1432, 600, 'OAuth 2.0 Client ID window with a sample ID. The Copy button is outlined.'],
  'first-batch-2': ['ask', 1404, 878, 'osoji with "old crypto takes" typed in the search box. The Ask button is outlined.'],
  'first-batch-3': ['tick', 1404, 878, 'Ticked posts with 8 selected. The Remove 8 button is outlined.'],
  'first-batch-4': ['delete', 1280, 800, 'Remove 8 posts window with DELETE typed. The Remove 8 button is outlined.'],
  'terminal-2': ['ask', 1280, 680, 'A terminal. The prompt asks for old crypto takes, with what to keep and what to remove, and is outlined.'],
  'terminal-3': ['open', 2268, 1418, 'The terminal says it found 8 posts. Behind it, the osoji page shows them, with the Results tab outlined.'],
  'terminal-4': ['tick', 1404, 878, 'Ticked posts with 8 selected. The Remove 8 button is outlined.'],
};
/** Puts each screenshot at the end of its numbered step; a "wait" line is not a step. */
const withShots = (cover, steps) => {
  let n = 0;
  return steps.replace(/<li>([\s\S]*?)<\/li>/g, (li, body) => {
    const shot = STEP_SHOTS[`${cover}-${++n}`];
    if (!shot) return li;
    const [what, width, height, alt] = shot;
    return `<li>${body}<img class="shot" src="/media/steps/${cover}-${n}-${what}.webp" alt="${esc(alt)}" width="${width}" height="${height}" loading="lazy"></li>`;
  });
};

const guidePage = (g) => {
  const p = GUIDE_PAGES[g.slug];
  const [minutes, seconds] = g.duration.split(":").map(Number);
  return {
    url: `/guides/${g.slug}`,
    title: g.title,
    og: { symbol: "play", color: "gold", ...g.og },
    description: p.lede,
    data: [
      pathData(["Guides", "/guides/"], [g.title, `/guides/${g.slug}`]),
      {
        "@type": "VideoObject",
        name: g.title,
        description: p.lede,
        thumbnailUrl: `${URL_}/media/cover-${g.cover}.webp`,
        contentUrl: `${URL_}/media/${g.video}.mp4`,
        duration: `PT${minutes}M${seconds}S`,
        uploadDate: g.published,
      },
    ],
    hoodie: p.hoodie,
    active: "Guides",
    main: `<div class="wrap" style="padding-top:56px;padding-bottom:104px">${crumb(["Guides", "/guides/"], [g.title])}
<h1 class="h1" style="margin:18px 0 16px;max-width:14em">${esc(g.title)}</h1><p class="lede" style="margin-bottom:8px">${p.lede}</p><p class="dim">${g.time}</p>
<div class="gd" style="margin-top:44px"><div class="stack" style="gap:52px">${video(g)}
${withShots(g.cover, p.steps)}</div><aside class="stack" style="gap:28px">${p.aside}</aside></div></div>`,
  };
};

const tags = [...new Set(posts.map((p) => p.tag))];
const postsIndex = () => ({
  url: "/posts/",
  title: "Posts",
  og: { symbol: "pen", color: "rose" },
  description: "What is new in osoji, release by release.",
  hoodie: "purple",
  main: `<div class="wrap" style="padding-top:72px;padding-bottom:104px"><h1 class="h1">Posts</h1>
<div class="row js-only" style="justify-content:space-between;align-items:flex-end;gap:24px;margin:40px 0 44px;width:100%">
${tags.length > 1 ? `<div class="row" role="group" aria-label="Filter by tag" style="gap:8px">${["All", ...tags].map((t, i) => `<button type="button" class="fil" aria-pressed="${!i}" data-tag-filter="${t}">${t}</button>`).join("")}</div>` : ""}
${searchField("Search posts")}</div>
${posts.map((p) => postRow(p, "h2")).join("\n")}
${emptyState("posts")}</div>`,
});

function postPage(p) {
  const i = inOrder.indexOf(p);
  const url = `/posts/${p.slug}`;
  const link = (other) => other && [other.title, `/posts/${other.slug}`];
  return {
    url,
    title: p.title,
    og: { symbol: "pen", color: "rose", tag: p.tag, date: p.date },
    description: p.excerpt,
    data: [
      pathData(["Posts", "/posts/"], [p.title, url]),
      {
        "@type": "BlogPosting",
        "@id": `${URL_}${url}#article`,
        mainEntityOfPage: URL_ + url,
        name: p.title,
        headline: p.title,
        description: p.excerpt,
        image: URL_ + ogPath(url),
        inLanguage: "en",
        datePublished: p.published,
        dateModified: lastmod(url),
        author: PERSON,
      },
    ],
    hoodie: "raspberry",
    main: `<div class="wrap" style="padding-top:56px;padding-bottom:104px"><article class="read prose">
${crumb(["Posts", "/posts/"], [p.title])}<h1 class="h1">${esc(p.title)}</h1><div class="row" style="gap:14px">${tagBadge(p.tag)}${when(p.date)}</div><p class="lede">${esc(p.excerpt)}</p>
${markdown(p.body).html}
<div class="row" style="gap:10px;padding-top:20px;border-top:1px solid var(--line)"><span class="small" style="font-weight:600;margin-right:6px">Share</span><button type="button" class="btn sec js-only" data-copy="${URL_}${url}" data-done="✓ Link copied" aria-live="polite">Copy link</button><a class="btn sec" href="https://x.com/intent/post?url=${URL_}${url}" target="_blank" rel="noopener">Post on X</a></div>
${pager("post", link(inOrder[i - 1]), link(inOrder[i + 1]))}</article></div>`,
  };
}

const changelog = () => ({
  url: "/changelog",
  title: "Changelog",
  og: { symbol: "tag", color: "green" },
  description: "What changed in each osoji release.",
  hoodie: "raspberry",
  active: "Changelog",
  main: `<div class="wrap" style="padding-top:72px;padding-bottom:104px"><h1 class="h1" style="margin-bottom:44px">Changelog</h1>
${CHANGES.map((c, i) => `<article class="post"><div class="stack" style="gap:10px;align-items:flex-start">${i ? "" : '<span class="badge rel">Latest</span>'}${when(c.date)}</div><div class="stack" style="gap:16px"><h2 class="h3">${c.post ? `<a href="${c.post}" style="color:var(--ink)">osoji ${c.version}</a>` : `osoji ${c.version}`}</h2><ul class="bul">${c.changes.map((t) => `<li>${inline(t)}</li>`).join("")}</ul></div></article>`).join("\n")}</div>`,
});

const GMAIL = `<svg viewBox="52 42 88 66" aria-hidden="true"><path fill="#4285f4" d="M58 108h14V74L52 59v43c0 3.32 2.69 6 6 6"></path><path fill="#34a853" d="M120 108h14c3.32 0 6-2.69 6-6V59l-20 15"></path><path fill="#fbbc04" d="M120 48v26l20-15v-8c0-7.42-8.47-11.65-14.4-7.2"></path><path fill="#ea4335" d="M72 74V48l24 18 24-18v26L96 92"></path><path fill="#c5221f" d="M52 51v8l20 15V48l-5.6-4.2c-5.94-4.45-14.4-.22-14.4 7.2"></path></svg>`;
const PROTON = `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none"><path fill="#6d4aff" d="m15.24 8.998 3.656-3.073v15.81H2.482C1.11 21.735 0 20.609 0 19.223V6.944l7.58 6.38a2.186 2.186 0 0 0 2.871-.042l4.792-4.284h-.003z"></path><path fill="#9f8aff" d="M9.784 12.536l1.809-1.616a2.438 2.438 0 0 1-1.178-.533L.905 2.395A.552.552 0 0 0 0 2.826v2.811l8.226 6.923a1.186 1.186 0 0 0 1.558-.024zM23.871 2.463a.551.551 0 0 0-.776-.068l-3.199 2.688v16.653h1.623c1.371 0 2.481-1.127 2.481-2.513V2.824a.551.551 0 0 0-.129-.36z"></path></svg>`;

function contact() {
  const to = encodeURIComponent(EMAIL);
  const web = (href, icon, label) => `<a class="btn sec web" href="${href}" target="_blank" rel="noopener">${icon}${label}</a>`;
  return {
    url: "/contact",
    title: "Contact",
    og: { symbol: "mail", color: "gold" },
    description: "Write to the author of osoji.",
    hoodie: "sky",
    main: `<div class="wrap ct" style="padding-top:72px;padding-bottom:104px">
<div class="stack" style="gap:28px"><h1 class="h1">Contact</h1><div class="stack" style="gap:12px"><p class="lede">I usually reply within 3 days. Complex questions can take longer.</p><p class="dim">I don’t reply to marketing emails or proposals.</p></div>
${callout("note", "Found a bug?", `Bugs go to <a class="u" href="${REPO}/issues">GitHub issues</a>.`)}</div>
<section class="mail stack" aria-labelledby="mail-h"><h2 class="h3" id="mail-h">Send me an email</h2><p>Write to me from the mail you already use.</p>
<div class="mail-g">${web(`https://mail.google.com/mail/?view=cm&amp;fs=1&amp;to=${to}`, GMAIL, "Gmail")}${web(`https://mail.proton.me/inbox/#mailto=${encodeURIComponent(`mailto:${EMAIL}`)}`, PROTON, "Proton Mail")}${web(`https://outlook.live.com/mail/0/deeplink/compose?to=${to}`, '<img src="/media/outlook.svg" alt="" width="20" height="20">', "Outlook")}<a class="btn pri" href="mailto:${EMAIL}">${stroke("M3 5.5h18v13H3zM3.5 6.5l8.5 6.5 8.5-6.5", ' width="20" height="20"')}Default email app</a></div>
<button type="button" class="tog js-only" aria-expanded="false" aria-controls="address" data-toggle="address" data-open="Hide email address" data-closed="View email address">View email address</button>
<div class="inst" id="address" data-hide hidden><code>${EMAIL}</code><button type="button" class="copy" data-copy="${EMAIL}" aria-live="polite">Copy</button></div>
<noscript><p><a class="u" href="mailto:${EMAIL}">${EMAIL}</a></p></noscript>
</section></div>`,
  };
}

const PRIVACY = `## What I collect

- Visit stats through Cloudflare Web Analytics: pages viewed, device and rough location. It sets no cookies.
- Your IP address, logged by GitHub to keep the site secure.
- Your message and email address, only if you write to me. I use them to reply.

## Who handles it

| Provider | What for | Where |
|---|---|---|
| GitHub, Inc. | Hosting (GitHub Pages) and security logs | USA |
| Cloudflare, Inc. | Visit stats | USA, global edge |

## Your X posts

They never reach this website. osoji runs on your computer and keeps your archive, your ticked posts and your X login there. It does not use your direct messages, email address or phone number.

This is what leaves your computer:

- The posts your AI reads go to the company that runs your AI, like Anthropic or OpenAI.
- X gets your sign-in, the posts you remove or restore, and links to ticked posts and replies, to check if they are already gone.
- This website gets a request for the “How it works” video when osoji plays it.
- npm gets a request at most once a day, to check for a newer osoji. It holds nothing about you or your posts. Set \`OSOJI_NO_UPDATE_CHECK=1\` to turn it off.

Want to start fresh? Log out of osoji and choose **Also start over**. It disconnects X and forgets your archive copy, ticked posts, searches, Removed list and X login. A small log and a few status files stay in \`~/.osoji\`, with no post text. It never deletes a zip or folder you loaded.

## Questions

Want to know what I hold, or have it deleted? Write to [${EMAIL}](mailto:${EMAIL}).`;

const privacy = () => ({
  url: "/privacy",
  title: "Privacy",
  og: { symbol: "shield", color: "green" },
  description: "No ads, no sign-in. What this website collects and who handles it.",
  hoodie: "purple",
  main: `<div class="wrap" style="padding-top:72px;padding-bottom:104px"><article class="read prose">
<h1 class="h1">Privacy</h1><p class="lede">No ads, no sign-in. Here is what this website collects and who handles it.</p>
${markdown(PRIVACY).html}
<p class="small dim">Last reviewed <time datetime="2026-12-28">2026-12-28</time></p>
</article></div>`,
});

const notFound = () => ({
  url: "/404",
  title: "Page not found",
  description: "This page was cleaned up.",
  hoodie: "charcoal",
  main: `<div class="hero"><svg class="crease" viewBox="0 0 1440 720" preserveAspectRatio="xMidYMid slice" aria-hidden="true" fill="none" stroke="currentColor"><path d="M1130 150 0 520M1130 150 520 720M1130 150 1440 420M1130 150 820 0M1130 150 1440 40"></path></svg>
<div class="wrap" style="position:relative;padding-top:104px;padding-bottom:120px"><div class="stack" style="gap:24px;align-items:flex-start">${LOGO(220)}<h1 class="h1">404. Nothing here.</h1><p class="lede">Looks like this page was cleaned up. Try one of these.</p><div class="row" style="gap:12px"><a class="btn pri" href="/docs/how-it-works">Docs</a><a class="btn sec" href="/guides/">Guides</a></div></div></div></div>`,
});

// ---- write ----

/** Every link to another website gets rel="nofollow", next to what it already has. Search engines may follow mateu.sh, the author's site. */
const nofollow = (html) =>
  html.replace(/<a\b[^>]*\shref="https?:\/\/(?!(?:osoji|mateu)\.sh[/"])[^>]*>/g, (a) => (/\srel="/.test(a) ? a.replace(/\srel="/, ' rel="nofollow ') : a.replace(/^<a/, '<a rel="nofollow"')));

/** When the page's words last changed, from git. Docs and posts have their own file; the other pages live in this one. A file not in git yet: now. */
function lastmod(url) {
  const own = url === "/llms.txt" ? "site/llms.txt" : url === "/posts/" ? "www/content/posts" : `www/content${url}.md`;
  const file = existsSync(path.join(ROOT, own)) ? own : "www/build.mjs";
  return execFileSync("git", ["log", "-1", "--format=%cI", "--", file], { cwd: ROOT, encoding: "utf8" }).trim() || new Date().toISOString().replace(/\.\d+/, "");
}

/** The guide's video for sitemap-videos.xml, with the same facts as the page's JSON-LD. */
function videoEntry(url) {
  const g = GUIDES.find((guide) => url === `/guides/${guide.slug}`);
  const [minutes, seconds] = g.duration.split(":").map(Number);
  const tags = {
    thumbnail_loc: `${URL_}/media/cover-${g.cover}.webp`,
    title: g.title,
    description: GUIDE_PAGES[g.slug].lede,
    content_loc: `${URL_}/media/${g.video}.mp4`,
    duration: minutes * 60 + seconds,
    publication_date: g.published,
  };
  return `\n    <video:video>${Object.entries(tags).map(([tag, value]) => `\n      <video:${tag}>${esc(String(value))}</video:${tag}>`).join("")}\n    </video:video>`;
}

/** The pages that also come as Markdown, for AI agents: the same address with .md. llms.txt links to these. */
const MD_PAGES = new Map([
  ...docs.map((d) => [d.url, d]),
  ...GUIDES.map((g) => {
    const p = GUIDE_PAGES[g.slug];
    return [`/guides/${g.slug}`, { title: g.title, lede: p.lede, body: `${g.time}. [Watch the video](/media/${g.video}.mp4) (${g.duration}, no sound).\n\n${fromHtml(p.steps)}` }];
  }),
  ...posts.map((p) => [`/posts/${p.slug}`, { title: p.title, lede: p.excerpt, body: `${p.date}\n\n${p.body}` }]),
  ["/changelog", { title: "Changelog", body: CHANGES.map((c) => `## [${c.version}](${c.post}) (${c.date})\n\n${c.changes.map((change) => `- ${change}`).join("\n")}`).join("\n\n") }],
  ["/privacy", { title: "Privacy", lede: "No ads, no sign-in. Here is what this website collects and who handles it.", body: PRIVACY }],
]);
const mdPath = (url) => `${url}.md`;
/** The full address of a link on this site: the Markdown version when there is one. */
const mdLink = (to) => {
  const [url, hash] = to.split("#");
  return `${URL_}${MD_PAGES.has(url) ? mdPath(url) : url}${hash ? `#${hash}` : ""}`;
};

function build() {
  rmSync(OUT, { recursive: true, force: true });
  cpSync(path.join(ROOT, "site"), OUT, { recursive: true, filter: (f) => !f.endsWith(".DS_Store") });
  cpSync(path.join(ROOT, "web/logo.svg"), path.join(OUT, "logo.svg"));
  // The README shows these from osoji.sh.
  for (const f of readdirSync(path.join(ROOT, "docs"))) if (f.endsWith(".gif")) cpSync(path.join(ROOT, "docs", f), path.join(OUT, f));
  mkdirSync(path.join(OUT, "fonts"), { recursive: true });
  for (const f of ["instrument-serif.woff2", "OFL.txt"]) cpSync(path.join(ROOT, "web/fonts", f), path.join(OUT, "fonts", f));
  const font = '@font-face { font-family: "Instrument Serif"; src: url(/fonts/instrument-serif.woff2) format("woff2"); font-display: swap; }\n';
  writeFileSync(path.join(OUT, "site.css"), font + readFileSync(path.join(ROOT, "www/site.css"), "utf8"));
  cpSync(path.join(ROOT, "www/site.js"), path.join(OUT, "site.js"));

  const home_ = home();
  home_.main = home_.main.replace('<section class="wrap sec"><h2', '<section class="wrap sec" id="wants"><h2');
  const pages = [home_, ...docs.map(docPage), guidesIndex(), ...GUIDES.map(guidePage), postsIndex(), ...posts.map(postPage), changelog(), contact(), privacy(), notFound()];
  for (const p of pages) {
    const file = path.join(OUT, p.url.endsWith("/") ? `${p.url}index.html` : `${p.url}.html`);
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, nofollow(page(p)));
  }
  for (const [url, source] of MD_PAGES) writeFileSync(path.join(OUT, mdPath(url)), plainMarkdown(source, mdLink));
  for (const [from, to, title] of MOVED)
    writeFileSync(path.join(OUT, `${from}.html`), `<!DOCTYPE html>\n<meta charset="utf-8">\n<title>${title} · osoji</title>\n<link rel="canonical" href="${URL_}${to}">\n<meta property="og:title" content="${title} · osoji">\n${shareTags(to, title)}\n<meta http-equiv="refresh" content="0; url=${to}">\n<a href="${to}">${title}</a>\n`);
  const urls = [...pages.filter((p) => p.url !== "/404").map((p) => p.url), "/llms.txt"];
  // sitemap.xml lists the other two, so Search Console counts pages and videos apart.
  const sitemap = (file, list, space = "", more = () => "") =>
    writeFileSync(path.join(OUT, file), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"${space}>\n${list.map((u) => `  <url>\n    <loc>${URL_}${u}</loc>\n    <lastmod>${lastmod(u).slice(0, 10)}</lastmod>${more(u)}\n  </url>`).join("\n")}\n</urlset>\n`);
  sitemap("sitemap-pages.xml", urls);
  sitemap("sitemap-videos.xml", GUIDES.map((g) => `/guides/${g.slug}`), ' xmlns:video="http://www.google.com/schemas/sitemap-video/1.1"', videoEntry);
  writeFileSync(path.join(OUT, "sitemap.xml"), `<?xml version="1.0" encoding="UTF-8"?>\n<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${["sitemap-pages.xml", "sitemap-videos.xml"].map((file) => `  <sitemap>\n    <loc>${URL_}/${file}</loc>\n  </sitemap>`).join("\n")}\n</sitemapindex>\n`);
  const images = pages
    .filter((p) => p.url !== "/404")
    .map((p) => ({ file: path.join(ROOT, "site", ogPath(p.url)), title: p.title, symbol: "raccoon", color: "blue", ...p.og }));
  return { urls, images };
}

/** A local preview that answers like GitHub Pages: /docs/installation is docs/installation.html, unknown paths get 404.html. */
function serve(port) {
  const TYPES = { html: "text/html; charset=utf-8", css: "text/css", js: "text/javascript", json: "application/json", svg: "image/svg+xml", png: "image/png", jpg: "image/jpeg", webp: "image/webp", gif: "image/gif", webm: "video/webm", mp4: "video/mp4", woff2: "font/woff2", xml: "application/xml", txt: "text/plain", ico: "image/x-icon", vtt: "text/vtt" };
  const isFile = (f) => existsSync(f) && statSync(f).isFile();
  createServer((req, res) => {
    const at = path.join(OUT, path.normalize(decodeURIComponent(new URL(req.url, "http://x").pathname)));
    const file = [at, `${at}.html`, path.join(at, "index.html")].find(isFile);
    const send = file ?? path.join(OUT, "404.html");
    const body = readFileSync(send);
    const head = { "content-type": TYPES[path.extname(send).slice(1)] ?? "application/octet-stream", "accept-ranges": "bytes" };
    // byte ranges: a video cannot jump without them, and iPhones will not play it at all
    const range = file && /^bytes=(\d*)-(\d*)$/.exec(req.headers.range ?? "");
    if (!range) return res.writeHead(file ? 200 : 404, head).end(body);
    const start = range[1] ? Number(range[1]) : Math.max(0, body.length - Number(range[2]));
    const end = range[1] && range[2] ? Math.min(Number(range[2]), body.length - 1) : body.length - 1;
    res.writeHead(206, { ...head, "content-range": `bytes ${start}-${end}/${body.length}` }).end(body.subarray(start, end + 1));
  }).listen(port, "127.0.0.1", () => console.log(`http://127.0.0.1:${port}`));
}

const { urls, images } = build();
console.log(`${urls.length - 1} pages in _site/`);
if (process.argv.includes("--og")) {
  await renderAll(images);
  cpSync(path.join(ROOT, "site/og"), path.join(OUT, "og"), { recursive: true });
  console.log(`${images.length} share images in site/og/`);
}
if (process.argv.includes("--serve")) serve(Number(process.argv[process.argv.indexOf("--serve") + 1]) || 8080);
