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

- **Your AI helps you choose.** It can find posts, suggest them and tick them. osoji gives it no tool to delete them.
- **You decide.** Nothing is deleted until you press **Remove** and confirm. Then osoji deletes the posts in the background. Your AI does not call the X API.
- **There are safety limits.** You can remove up to 50 posts at a time. osoji stops if your X login ends or your X credits run out.
- **There is still a risk.** An AI with full control of your computer could still skip osoji and delete posts on its own. Only use an AI you trust.
- **Deleted posts can't be restored.** Check your list before you confirm.
- **osoji runs on your computer.** The posts your AI reads go to the company that runs your AI, like Anthropic or OpenAI. osoji does not use your direct messages, email address or phone number.
- **The "How it works" video comes from osoji.sh.** It opens once after setup. It sends nothing about you or your posts, but the website's host can see your IP address, like on any website.

Named after Ōsōji (大掃除), the Japanese deep cleaning before the new year. MIT license.
