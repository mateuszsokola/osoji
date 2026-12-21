# Design: where osoji's design lives, board-to-page map, global rules

Read before building or judging any visual part of `site/` (osoji.sh) or `web/` (the app). The canvas is the source of
truth for looks; the CSS variables in `site/index.html` (landing) and `web/app.css` (the app, light and dark) are the source for values.

## Canvases

| Surface | Canvas URL | Owning account | PDF export | Exported |
|---|---|---|---|---|
| www (osoji.sh) | [pending: paste after round 1] | [pending: account with Design access] | none yet | none yet |
| app (127.0.0.1:5317) | [pending: paste after round 1] | [pending: account with Design access] | none yet | none yet |

- Only the owning account opens these canvases; agents work from the PNG export and look at every board.
- Exported HTML or code from Design: `docs/design-source/www/` (reference only, never imported by the build).

## Flows designed

| Flow | Surface | Boards |
|---|---|---|
| Visitor: understand osoji, install it, follow a guide, read posts, contact | www | Home, Docs article, Guides index, Guide detail, Posts index, Post, Contact, 404 |
| Visitor: watch the demo tour without mistaking it for the live app | app (127.0.0.1:5317) | Tour step 1, Tour step 3, End card with starter prompts, App overview in demo mode |

The prompts and their sample data are kept out of the repo.

## Brand

- Name: osoji. Logo: `web/logo.svg`, favicon `site/favicon.svg`. Fonts: Instrument Serif (SIL OFL 1.1,
  `web/fonts/instrument-serif.woff2`), system sans and monospace stacks. Footer credit: "Made by Mateusz Sokola" linking to https://mateu.sh.

## Global rules from the boards

- Guide videos: mp4 and webm for the page, the GIF as fallback and for the README (`docs/*.gif`). A pause button is required.
- The site claims only what the product facts say (see `README.md`); the safety line states the limit of the promise.

## Screenshot-pair rule

A page matches a board only with a screenshot pair beside it (board PNG and build, at 1440 px and about 390 px). Never
claim a match without the pair. Deviations go to the repo's issue tracker, one per finding.
