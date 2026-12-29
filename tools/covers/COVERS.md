# Covers and share images

One file, `tools/covers/cover-template.html`, makes every guide cover and share image. Change the address, not the file.

## Make one

Share images (1200x630 JPEG, quality 90) are committed, in `site/og/`. After adding a page, guide or post, or changing its title,
run `node www/build.mjs --og` and commit them. CI only copies them, and a test fails when one is missing. Each page's title and options sit in `www/build.mjs` (`og`, `GUIDES`); a page with none gets the raccoon in blue.
An unknown symbol or colour, or a title that does not fit, fails the build.
To use a shorter title on the image only, add `share: <title>` to a docs page's front matter.

Guide covers are committed, in `site/media/`. Make one, then name it in the guide's `cover` in `www/build.mjs`:

```
node tools/covers/render.mjs cover <name> "Short|title" <symbol> <colour>
```

It saves `cover-<name>.webp` (2560 px, quality 88, for the guide page) and `cover-<name>-760.webp` (quality 90, for
cards). Do not lower the quality or remove the grain: dark glows show bands without them.

The script uses a local Chrome (`CHROME=<path>` picks another) and no network.

A new guide without a symbol of its own uses `play`, with an issue opened for a new symbol.

To look at one by hand, open `cover-template.html?format=og&title=Contact&symbol=mail&color=gold` in a browser.

## Options

| Name | Values |
|---|---|
| `title` | Page title. In covers `\|` starts a new line |
| `label` | Docs only: `Docs / Trust` |
| `tag`, `date` | Posts only: `Release` or `Essay`, `2026-12-21` |
| `symbol` | `raccoon` `archive` `key` `sweep` `play` `book` `pen` `tag` `mail` `shield` `terminal` |
| `color` | `blue` `gold` `green` `rose` |
| `theme` | `dark` `light` `bold` |

## What each page uses (theme: dark)

| Page | Symbol | Colour | Extra |
|---|---|---|---|
| Home, 404, anything else | raccoon | blue | |
| Guides | play | gold | |
| Export X archive | archive | blue | cover: `Export\|X archive` |
| X API Client ID | key | gold | cover: `Get a\|Client ID` |
| First batch | sweep | green | cover: `Remove\|a batch` |
| From the terminal | terminal | rose | cover: `From the\|terminal` |
| Docs pages | book | blue | label |
| Posts, every post | pen | rose | tag and date on posts |
| Changelog | tag | green | |
| Contact | mail | gold | |
| Privacy | shield | green | |

## Rules

- Site images use `dark`. `light` and `bold` are for social posts.
- Home title: `5,000 tweets. Which old takes must go?`
- Titles take 3 lines at most. If one is cut, shorten the title, not the type.
- Cover titles: 2 lines, up to 9 letters each, look best.
- A new guide gets its own symbol and a colour the cards next to it don't use.
- New symbol: 320 box, 10 px outline, 7 px folds, one facet filled with `var(--g)`, one star. Straight, folded shapes like the raccoon. Add it to `SYMBOLS` and to this file.
- Never change the raccoon. No X or company logos. No claims that are not on the page.
