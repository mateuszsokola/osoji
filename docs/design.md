# Design: where osoji's design lives, board-to-page map, global rules

Read before building or judging any visual part of `site/` (osoji.sh) or `web/` (the app). The canvas is the source of
truth for looks; the CSS variables in `www/site.css` (the website) and `web/app.css` (the app) are the source for values, light and dark.

## Canvases

| Surface | Canvas URL | Owning account | PDF export | Exported |
|---|---|---|---|---|
| www (osoji.sh) | private: ask the maintainer | the maintainer | none | none |
| app (127.0.0.1:5317) | pending (never paste the link here) | [pending: account with Design access] | none yet | none yet |

- Only the owning account opens these canvases; agents work from the PNG export and look at every board.
- Exported HTML or code from Design: `docs/design-source/www/` (reference only, never imported by the build).

## Flows designed

| Flow | Surface | Boards |
|---|---|---|
| Visitor: understand osoji, install it, follow a guide, read posts, contact | www | Home, Docs article, Guides index, 3 guides, Posts index, Post, Changelog, Contact, Privacy, 404 (the canvas page "Archive" is not built) |
| Visitor: watch the demo tour without mistaking it for the live app | app (127.0.0.1:5317) | Tour step 1, Tour step 3, End card with starter prompts, App overview in demo mode |

The prompts and their sample data are kept out of the repo.

## Brand

- Name: osoji. Logo: `web/logo.svg`, favicon `site/favicon.svg`. Fonts (self-hosted): Instrument Serif (SIL OFL 1.1,
  `web/fonts/instrument-serif.woff2`), system sans and monospace stacks. Footer credit: "Made by Mateusz Sokola" linking to https://mateu.sh.

## Global rules from the boards

- Guide videos: WebM, then MP4, then GIF (`site/media/`). On guide pages a pause button is required, pause keeps the frame, reduced motion never autoplays.
- Guide videos play once. A big Replay follows the end; a big Play shows when nothing started.
- Guide cards: a still cover, one link, no controls. The video plays after 150 ms of mouse hover or at once on keyboard focus, one at a time, and nothing loads before; cover only on touch, up to 760 px and with reduced motion.
- The x-archive video on the site ends when the zip is in Downloads (the README GIF scene cut at 13.9 s).
- Covers and share images: `tools/covers/` (one template, dark theme on the site), Instrument Serif only, keep the grain.
- The website follows the browser's light or dark setting (dark when none); no toggle. The terminal stays dark.
- Breakpoints 1000 and 760 px. Focus outline for keyboard only; fields get a blue border.
- The only third-party service is Cloudflare Web Analytics.
- The site claims only what the product facts say (see `README.md`); the safety line states the limit of the promise.

## Screenshot-pair rule

A page matches a board only with a screenshot pair beside it (board PNG and build, at 1440 px and about 390 px). Never
claim a match without the pair. Deviations go to the repo's issue tracker, one per finding.
