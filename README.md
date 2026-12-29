<img src="https://osoji.sh/logo.svg" width="96" alt="osoji raccoon logo">

# osoji

*Declutter your digital past.*

Bulk-remove your old posts, replies, reposts and likes from X. Your AI finds them, you pick what goes away, osoji removes it.

![osoji: you ask your agent to sort your posts, the Cleanup page opens, you decide and confirm, and osoji removes them one by one](https://osoji.sh/cleanup.gif)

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
2. Ask for what you want gone: "old crypto takes", "near-duplicates", "what should I remove?" You can also [ask in the terminal](https://osoji.sh/docs/ask-in-the-terminal): what it finds opens on the page.
   Want everything checked? Say "go through my posts and sort them for a professional profile". The [Cleanup page](https://osoji.sh/docs/sort-all-your-posts) shows what to keep, what to remove and why.
3. Tick the posts, up to 50 at a time (you can change that), and press **Remove**. For more than 5 you type DELETE.
4. osoji removes them one by one, also with the page closed. X allows about 50 per 15 minutes.

## Good to know

- **You decide.** Your AI can find, sort and tick posts, and ask you to remove them. Only you can confirm: on the page, or by typing DELETE when osoji asks you in the terminal. You see the cost first.
- **Deleted posts can't be restored.** Check your list before you confirm.
- **Only use an AI you trust.** An AI with full control of your computer could still skip osoji and delete posts on its own.
- **osoji runs on your computer.** The posts your AI reads go to the company that runs your AI, like Anthropic or OpenAI. Once a day, osoji asks npm if a newer version is out; `OSOJI_NO_UPDATE_CHECK=1` turns that off. More on the [privacy page](https://osoji.sh/privacy).
- **What changed?** See the [changelog](https://osoji.sh/changelog).

Named after Ōsōji (大掃除), the Japanese deep cleaning before the new year. MIT license.
