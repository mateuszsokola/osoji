## Layout

- `src/cli.ts`: the `osoji` CLI (TOON output). `src/commands.ts` holds what the CLI and `src/mcp.ts` share.
- `src/server.ts`: plain `node:http` server for the page in `web/` (no framework, no build step for the page) It stops itself 30 seconds after the agent's process ends, or after 15 minutes with no agent (`OSOJI_AWAY_MS`), but not while the removal queue runs; an open page reloads when a new server starts. An agent that finds an older osoji build on the port replaces it.
- `web/setup.js`: the page's five-step first run. The page never reads files: it sends `[osoji] Setup` asks, and the agent's `find_archives` and `load_archive` write `found.json` and `load.json`, which the page shows. `src/setup.ts` saves the current step.
- Agent working view: every `search_tweets` call is logged to `steps.json` against the ask the agent is answering (query and match count only); `/api/live` passes it to the page, which shows the steps, a timer and the folded summary.
- Asks from the terminal: `show_results` and `suggest` without an ask id. `news()` in `web/app.js` opens them on the plain list, or offers Show over a draft or other results. An agent that stopped listening does not block the page (only setup needs it); a gone one does. `ASK_MAX` in `web/rules.js` is the prompt limit for the page and the server.
- `web/tour.js`: "How it works", a popup with a recorded video (one per look, loaded from https://osoji.sh/tour/, source `site/tour/`, never in the npm package; when it does not load, the steps show in words), a timeline with the time left, then "Try it yourself". It opens once after setup, after any other popup; `setup.json` keeps `tour: true`.
- The strip above the list (`drawStrip` in `web/app.js`): 44 px on desktop in every state. Left: only what the tabs don't say. Right: the queued toggle and the list's button. Screen readers hear the full count (`told`).
- `web/demo.js`: demo mode (`/?demo=1`), a made-up server inside the page: sample posts only, a simulated queue, no request to osoji or X. `marketing/tour-kit/record.sh` records the videos from it. Record again when the list, the bar, the confirm popup or the Queue page changes.
- `web/rules.js`: the confirm rules (DELETE over 5, 60-minute snooze, button verbs), shared by the page and the tests.
- `src/version.ts`: the version, the update check (npm, at most once a day, on `open` and plain `osoji`; it never installs) and `MIGRATIONS`, which upgrade files an older osoji left in `~/.osoji`. Both keep their state in `~/.osoji/version.json`. A release that changes a saved file's shape adds a migration at the end of the list, with a test; anything the user or agent must do goes under "Updates" in `docs/guide.md`.
- `src/alive.ts`: checks ticked tweets and replies through X's public oEmbed link; a 404 counts as already removed; answers are cached for 1 hour.
- `src/removed.ts`: the Removed list (`removed.json`, newest last, one entry per removal, "Like again" and "Repost again"); the newest entry per item decides. An old list of plain keys is converted once, after a copy to `removed.json.bak`. When X refuses a removal, the oEmbed link decides: 404 means already gone, no answer means it still exists.
- `src/queue.ts`: the removal queue (`queue.json`). The server removes one item at a time, also with the page closed; when X says wait, only that kind (posts, likes, reposts) waits. A lost login pauses it and Reconnect X resumes it. No X credits (402) stops the whole queue with nothing failed; only Resume asks X again, once. osoji reads the balance (`GET /2/usage/credits`) at start, every 10 minutes while the queue has work, after Resume and from the Queue page: 0 stops the queue before it tries more; a refusal there is ignored (never a lost login). The page shows the last reading with its time; X has no endpoint for the spending cap. X's error codes and titles go to `~/.osoji/server.log`, never ids or text. Stop puts the rest back as ticked; Log out keeps it running; disconnecting X or starting over stops it. After a crash, an item that was in flight is checked through oEmbed.
- `www/`: osoji.sh. `node www/build.mjs` writes `_site/` from `site/` (files copied as they are: tour, marketplace.json, llms.txt, media), `www/content/` (docs and posts in Markdown) and `build.mjs` (the other pages, the changelog, the Cloudflare token). No dependencies; `--og` remakes the share images in `site/og/` with a local Chrome (committed), `--serve 8080` previews it. A new release needs a post in `content/posts/`, an entry in `CHANGES` and the `posts` lists. `sitemap.xml` lists `sitemap-pages.xml` (every page) and `sitemap-videos.xml` (each guide's video, from `GUIDES`); all three are built. Docs, guides, posts, the changelog and privacy also come as Markdown at the same address with `.md` (`MD_PAGES`); a new docs page or guide also gets a line in `site/llms.txt`. The site follows the browser's light or dark setting.
- `marketing/`: README GIF sources. Each scene (`demo.html`, `x-archive.html`, `x-api.html`) is an HTML page drawn from time t with sample data only, on `scene.js` and `scene.css`. `app.js` runs the real page from `web/` inside a scene, with a made-up server and clock, so the GIFs show the current UI. `./marketing/render.sh [scene]` renders `docs/<scene>.gif`; rebuild after a UI change.
- Guide videos on osoji.sh: `node marketing/site-videos.mjs [scene]` renders `site/media/<scene>.webm`, `.mp4` and `.gif` from the same scenes, with a short intro that types the address, with a close-up camera (`closeup.js`, one list of shots per scene) so the text is readable in the player. `--stills 2,5 <folder>` checks single frames. Needs a local Chrome and ffmpeg.
- `skills/osoji/SKILL.md`: a short stub that sends the agent to `osoji guide` (`docs/guide.md`), so the instructions come from the installed version. `.agents/skills` and `.claude/skills` link to it.
- `plugins/osoji/`: the Claude Code and Codex plugin (skill copy, `.mcp.json`, `.claude-plugin/plugin.json` for Claude Code, `.codex-plugin/plugin.json` for Codex). Keep its `SKILL.md` identical to `skills/`: a test checks it. Marketplaces: `.claude-plugin/marketplace.json` and `.agents/plugins/marketplace.json`. `osoji install` (`src/install.ts`) copies both and the plugin to `~/.osoji/plugin` and adds that folder to Claude Code and Codex. `site/marketplace.json` (https://osoji.sh/marketplace.json, Claude Code only) installs the npm package itself as the plugin, through `.claude-plugin/plugin.json` at the root.

## Commands

- `npm install` first. `./marketing/render.sh` rebuilds the README GIFs (needs ffmpeg). `./marketing/tour-kit/record.sh` records the "How it works" videos (needs ffmpeg and Playwright).
- `npm run dev`: serve from source (Node runs `.ts` directly).
- `npm test`, `npm run typecheck`, `npm run build` (esbuild bundles `dist/cli.mjs` for `npx`).
- Releases: a pushed tag `v<version>` publishes to npm. Steps and setup: `RELEASING.md`.

## Checklist: new page, guide or post on osoji.sh

Run through it on every new page, guide or post, and on a changed title.

- [ ] Words in `www/content/`, or the page in `www/build.mjs`; a release also gets an entry in `CHANGES` and the `posts` lists. A post's `date` has the time and time zone (`2026-12-21T22:09:29Z`).
- [ ] A changed guide scene in `marketing/`: `python3 marketing/step-shots.py site/media/steps`, then check the sizes and alt text in `STEP_SHOTS`.
- [ ] A new guide video (silent, no transcript): each action in it is in the numbered steps.
- [ ] A new guide: make its cover (`tools/covers/COVERS.md`) and name it in `cover`.
- [ ] `node www/build.mjs --og`, then commit `site/og/` (and `site/media/cover-*`).
- [ ] `npm test` and `npm run typecheck`.

## Rules

- This repo is public. Never put a private link in it: not in files, commit messages, or PR and issue text or comments. Private means claude.ai artifacts, chats and design canvases, shared docs, and paths on someone's computer. Write "private: ask the maintainer" instead. Before each commit and PR edit, search the diff and the text for `claude.ai/`.
- Nothing is removed before the user confirms, and the agent can never confirm. Two ways: the page (DELETE for more than 5), or the MCP tools `remove_posts` and `control_queue` resume (`src/removal.ts`), which ask the user through MCP elicitation and need the word DELETE every time. A client without elicitation only gets ticks. The CLI has no remove or resume. Every prompt and every list for the agent has the cost (`price` and `money` in `web/rules.js`).
- Removal is real once X is connected; not connected, the page offers "Connect X to remove". `DRY_RUN=1` only simulates: the test fixture sets it, and tests that turn it off use a fake X.
- X login check (`src/x.ts`): the server renews the saved login when it starts and every 15 to 60 minutes (free, no billed call). Only a 4xx from X counts as lost (`x-lost.json`: `ended`, or `gone` when the X app no longer exists); no answer, a 429 or a 5xx keeps the login.
- Log out has "Also start over" (`startOver()` in `src/setup.ts`): it disconnects X and forgets everything osoji saved (its own archive copy, index, selections, prompts, Client ID, setup step), never a zip or folder the user loaded.
- One flow for now: data from the X archive (the agent finds and loads it; the page has no upload), removal through the X API: one confirm adds at most one batch to the queue. A batch is 50 by default (`BATCH_SIZE`, `batchSize()` in `src/config.ts`); the user can set any number with `set_batch_size` or `osoji setup --batch-size`, with a warning above 50.
- Settings and data live in `~/.osoji/` (`OSOJI_HOME` overrides). Never read `config.env` or `data/`.
- Tests never call the real npm: the fixture sets `OSOJI_NO_UPDATE_CHECK=1`; use `OSOJI_NPM_URL` with a local fake server.
- Tests never call the real X: the fixture points `X_OEMBED_URL` at a closed port; use a local fake server instead.
- The X OAuth callback is fixed at `http://127.0.0.1:5317/api/auth/callback`.
