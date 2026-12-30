# osoji design guide

Read this before any visual work in this repo. It replaces `docs/design.md`.

- **Website** (osoji.sh, `www/` and `site/`): the rules are below.
- **App** (`web/`): has its own look and its own section at the end. Do not mix the two.

This repo is public. Never add links to private design files, chats or shared documents here. Write
"private: ask the maintainer" instead.

When this file and a design board disagree, this file wins. The values live in `www/site.css`. If you change a value or
a rule, update this file in the same pull request.

## Website: idea

Calm, dark and a little playful. Large serif headings, one blue, thin lines, and a folded raccoon. The site talks about
the visitor's problem, not about the system.

The website does not look like X. Only the app does, because posts should look like posts.

## Website: colour

Dark is the default. Light follows the browser setting. There is no theme button. Use the tokens, not a raw colour. The
only exceptions look the same in both themes: the big sign, veil and note on a video, and the three dots of the terminal.
White and black are also used to lighten or darken the main button on hover and press, and full screen video has a
near-black background.

| Token | Dark | Light | Use |
|---|---|---|---|
| `--bg` | `#0b0d10` | `#ffffff` | Page |
| `--win` | `#14171c` | `#ffffff` | Raised surface: code, fields |
| `--bar` | `#1b1f26` | `#eff3f4` | Second surface: table heads, hover, current item |
| `--line` | `#2a2f37` | `#dfe5e8` | Decoration only: rules and card edges |
| `--ink` | `#e7e9ea` | `#0f1419` | Text, headings |
| `--dim` | `#7d8792` | `#536471` | Small secondary text; edges of buttons and fields |
| `--blue` | `#1d9bf0` | `#1d9bf0` | Fill of the main button, glow |
| `--onblue` | `#0b0d10` | `#0f1419` | Text on blue. Never white, it is only 3:1 |
| `--accent` | `#1d9bf0` | `#0b64a8` | Links, focus ring, list marks |
| `--tint` | `#0a1d2c` | `#eaf6fe` | Note callout |
| `--ok` / `--okbg` | `#5fd38d` / `#06351f` | `#05603f` / `#dff5ea` | Safety, success |
| `--warn` / `--warnbg` | `#ffd98a` / `#3a2a00` | `#7a4a00` / `#fff1d6` | Warning |
| `--red` / `--redline` | `#ff8f99` / `#f4536a` | `#a81024` / `#c4162a` | Errors |

- `--line` is too faint for a control (1.45:1 dark, 1.27:1 light). Buttons, fields and chips get a `--dim` edge; the small Copy
  has a `--bar` fill and `--accent` text instead. Boxes
  that hold a readable text link (`.pn`, `.start`) may use `--line`.
- `--dim` on `--bar` is 4.53:1 in dark. Do not put it on anything lighter.
- `--blue` is not a text colour in light mode (3:1). Use `--accent`.
- The terminal is always dark, also on a light page.
- One soft blue glow and faint fold lines, only in the home hero. The 404 page has the fold lines without the glow.

## Website: type

| Style | Desktop | Up to 760 px | Font |
|---|---|---|---|
| Hero | 136px / .94 (96px up to 1000 px) | 62px / .98 | Instrument Serif 400 |
| `.h1` page title | 80px / 1 | 50px | Instrument Serif 400 |
| `.h2` section | 48px / 1.08 | 38px | Instrument Serif 400 |
| `.h3` card, list title | 30px / 1.15 | 27px | Instrument Serif 400 |
| h2 inside an article | 38px / 1.1 | 32px | Instrument Serif 400 |
| `.lede` | 21px / 1.5 | 19px | System sans |
| Body | 17px / 1.6 | 17px | System sans |
| `.small` | 14px / 1.5 | 14px | System sans |
| Code | 14 to 16px | 13 to 15px | System monospace |

- Instrument Serif is for headings, step numbers and the logo word. Never bold it. Menus and buttons use the system sans.
- Only Instrument Serif is a web font (`web/fonts/instrument-serif.woff2`, SIL OFL 1.1, licence beside it). Do not add
  another.

## Website: space and shape

- Content width 1200px, side padding 40px, 20px on phones. Reading column 700px.
- Sections: 104px above and below, 64px on phones.
- Breakpoints are container queries: 1000 px (one column, docs menu folds) and 760 px (phone).
- Radius: 999px for buttons, chips and badges; 50% for round icon buttons; 20px for cards and videos; 16px for previous
  and next links and article images; 14px for code, tables, callouts and step pictures; 12px for fields and the
  terminal; 10px for menu rows. The address bar uses 22px so that it can hold two lines.
- Separate things with space and a 1px line first. Use a card only for one highlighted message or a next step.
- Only the terminal and the big sign over a paused video have a shadow.

## Website: parts

Reuse these before drawing anything new. Classes are in `www/site.css`, markup in `www/build.mjs`.

| Part | Rules |
|---|---|
| Header | Raccoon and name, then Docs, Guides, Changelog; GitHub icon and Install on the right. On phones: Install and Menu, GitHub moves into the menu |
| Main button `.btn.pri` | Blue, dark text, 44px. Install in the header, plus at most one in the page |
| Second button `.btn.sec` | No fill, 1px `--dim` edge |
| Text link `.u` | Underlined. The line gets thicker on mouse hover and goes away when the keyboard ring shows |
| Menus | Plain words, no underline, except the blue line under the current item in "On this page". Rows have the same width, so nothing moves on hover |
| Install box `.inst` | Command in a pill with Copy. One per screen |
| Code block `.block` | Head with a label and Copy, code below |
| Terminal `.win` | Home hero only. Types one short story, then stops, with "Play again" |
| Fact strip `.facts` | Four short facts between two lines, on the home page |
| Problem list | Line above, serif title, one sentence. Three columns, one on phones |
| Guide card `.gc` | Still cover, title, time, number of steps. The whole card is one link, with no controls |
| Guide video `.gv` | Cover, then play, replay, timeline, time and full screen. One big button over the picture. Files in `site/media/`: WebM first, then MP4, then GIF |
| Steps `.steps` | Serif number in a circle, thin line between steps, a picture under the text. Waiting time has a clock, no number, and `--dim` text |
| Address bar `.url` | A link to a page on another site that looks like a browser's address bar, with an external icon |
| Callout `.call` | `note`, `warn`, `safe`. Bold line first, one or two sentences |
| Table `.t` | 1px lines, `--bar` head, rounded frame that scrolls sideways when needed |
| Next steps `.start` | Numbered rows, the whole row is a link |
| Previous / next `.pn` | Two outlined boxes, stacked on phones |
| Post row `.post` | Badge and date on the left, serif title and one sentence on the right |
| Contact | Buttons for Gmail, Proton Mail, Outlook and the default mail app, in their own colours, and "View email address". On phones only the default app |
| About the author | On every page above the footer: 144px photo (88px on phones), two short paragraphs, "Visit mateu.sh". The hoodie colour changes from page to page |
| Footer | Raccoon, tagline, two columns of plain links, "Made by Mateusz Sokola" as plain text. The link to mateu.sh is the button in "About the author" |

Icons: drawn in a 24px box, line style, `currentColor`, shown at 16 to 24px, 28px only on the big sign over a video.
Links in a guide's steps and in the phone menu that leave osoji.sh get a small arrow; buttons and links in running text do
not need one. Other companies' icons appear only on the button that opens that company's service.

Logo: `web/logo.svg`, drawn inline so that it follows `--ink`. Favicon: `site/favicon.svg`. Never redraw the raccoon.

Covers and share images: `tools/covers/COVERS.md`. On the site they use the dark theme and Instrument Serif only. Keep the
grain, because dark glows show bands without it.

## Website: motion

- Allowed: colour changes on hover (.15s), the terminal story, guide videos.
- Videos and the terminal play once, then stop with a replay button. Nothing loops.
- Guide pages start their video without sound. Pause keeps the frame. Only the GIF, the last
  fallback, goes back to the cover, because a GIF cannot stop on a frame.
- The X archive video ends when the zip is in Downloads.
- Guide cards play their video after 150 ms of mouse hover, or at once on keyboard focus, one at a time. On touch, up to
  760 px and with reduced motion they stay still. Nothing loads before.
- With reduced motion nothing plays by itself: the terminal shows its finished text, videos show Play.
- Never: headings that type themselves, content that appears on scroll, looping decoration.
- Nothing jumps. Hover, focus, copying and loading must not move or resize anything around them.

## Website: accessibility

- Text contrast at least 4.5:1 in both themes, edges of buttons and fields at least 3:1.
- Focus: 2px `--accent` ring, 3px away, for keyboard only. It sits closer or inside where rows touch (menus, `.start`) and
  6px away around a guide card. Fields show a 2px `--accent` edge instead.
- New hover styles go in `@media (hover: hover)`, so a tap does not leave them on.
- Buttons at least 44px high. Existing exceptions: Copy 40px, docs menu rows 36px on desktop, the terminal's own
  button 32px.
- Every page works without JavaScript. Controls that need it carry `js-only`.

## Website: words

- Start from the visitor's problem: "New job? Changed your mind?" Then say what osoji does about it.
- Do not explain the system, and do not describe every click. In guides, one step is one action.
- Short, plain sentences. A button says what it does.
- Claim only what `README.md` says. Keep the sentence that removed posts cannot be brought back, and the limit of the
  safety promise on the Installation page.
- Never invent numbers, quotes or reviews.
- The only third-party service is Cloudflare Web Analytics. Do not add fonts, scripts or embeds from other sites.

## Website: rejected, do not bring back

| What | Instead | Why |
|---|---|---|
| Contact form | Buttons that open the visitor's own mail, plus the address | People dislike contact forms |
| Yahoo Mail button | Default mail app | Maintainer's choice |
| Single-colour mail icons | Each service's own colours | Looks better |
| GitHub as a word in the desktop menu | GitHub icon next to Install | Same place as on other developer sites |
| Posts in the main menu | Changelog. Posts stay in the footer | Visitors need it more |
| Licence in the fact strip and footer | Nothing | Not useful there |
| Serif links in the footer or the phone menu | System sans | Menus use one font |
| Author's icon in the footer | The name as text | Maintainer's choice |
| "Ask, pick, remove" steps on the home page | A list of problems people have | Describes the system, not the need |
| Controls on guide cards | One link, video on hover | Leaving the card stops the video, so no button is needed |
| Underline left on a menu link after a tap | Hover styles for mouse only | Looked broken on phones |
| X logo | The word "X" | Must not look official |
| Theme button | Browser setting | One control less |
| Default AI-tool page templates | This guide | They all look the same |

## Website: known gaps

Do not fix these as a side effect of another task. Ask first.

| # | Where | Now | Target |
|---|---|---|---|
| 1 | `www/site.css` | Styles no page uses: `.chk`, `.msg-e`, `.btn.bad`, `.call.err`, `.pages`, `.sk`, `.spin`, `.mono`, `.ph`, `.vh` | Remove. Until then do not treat them as parts |
| 2 | "Copy link" on a post (`www/build.mjs`) | Grows by 35px when it says "✓ Link copied" and pushes "Post on X" aside. The Copy in the install box grows by 8px | Keep room for the longer text |
| 3 | `www/site.css` | Older hover styles for buttons, Copy, header and footer icons can stay on after a tap | Move them into `@media (hover: hover)` |
| 4 | `www/site.css` | Dark tokens are written twice, in `:root` and `.win` | One place |
| 5 | `www/build.mjs` | Much of the spacing is in inline styles | Classes, when a part is touched anyway |

`.fil` (tag filter) is not a gap: it appears on Posts when there is more than one kind of post.

## App

The app at `127.0.0.1:5317` has no full guide yet. Until it does:

- Read `web/app.css` and keep its tokens, parts and spacing. They differ from the website on purpose.
- The posts, their icons and their layout follow X, so people recognise their own posts. This is the only place in osoji
  that looks like X.
- Do not bring website parts into the app, or the other way round, without asking.

Flow already designed: watching the demo tour without mistaking it for the live app (tour step 1, tour step 3, end card
with starter prompts, app overview in demo mode).

## Design boards

- Private: ask the maintainer. Only the maintainer opens them; agents work from PNG exports, when there are any, and look
  at every board of the page they build.
- The website boards cover Home, a docs article, the guides index, three guides, the posts index, a post, the changelog,
  Contact, Privacy and 404. The board page "Archive" is not built.
- Code or HTML exported from the design tool is for reference only. The build never imports it.
- Prompts and sample data are kept out of the repo.

## Before you finish

- New design with a board: compare the board and the build side by side, at 1440 px and 390 px. Never say that they match
  without this pair of screenshots.
- Change without a board: compare the page before and after, at the same widths.
- Check dark and light, keyboard focus and reduced motion.
- Open an issue for each difference you leave.
