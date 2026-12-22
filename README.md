<img src="https://osoji.sh/logo.svg" width="96" alt="osoji raccoon logo">

# osoji

*Declutter your digital past.*

Bulk-remove your old posts, replies, reposts and likes from X. Your AI finds them, you pick what goes away, osoji removes it.

![osoji: you ask, your agent finds old posts, you confirm and they are removed one by one](https://osoji.sh/demo.gif)

## What you need

- Claude Code or Codex
- Node 22.12 or newer

That's all. osoji walks you through the rest: getting your archive from X (X needs about 24 hours) and connecting your X account. Removing costs about $0.01 per post, paid to X.

## Add it to your AI

    npx -y osoji install

This adds osoji to Claude Code and Codex, whichever you have. Then restart it.

Or, inside Claude Code:

    /plugin marketplace add https://osoji.sh/marketplace.json
    /plugin install osoji@osoji

## Use it

1. Type `/osoji` in Claude Code, or say "open osoji". A page opens and guides you step by step.
2. Ask for what you want gone: "old crypto takes", "near-duplicates", "what should I remove?"
3. Tick the posts, up to 50 at a time, and press **Remove**. For more than 5 you type DELETE.
4. osoji removes them one by one, also with the page closed. X allows about 50 per 15 minutes.

## Good to know

- Your AI can find, suggest and tick posts. Only the page deletes, after you confirm. osoji can't stop an AI that has full control of your computer from going around it.
- Removed posts can't be brought back.
- osoji runs on your computer. Posts your AI reads are sent to its provider. Direct messages, email addresses and phone numbers are not used.
- The "How it works" video plays from osoji.sh and opens once by itself after setup. Nothing about you or your posts is sent with it, but, as with any website, its host sees your IP address.

Named after Ōsōji (大掃除), the Japanese deep cleaning before the new year. MIT license.
