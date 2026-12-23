---
title: Installation
lede: One command, and you can start cleaning up.
---
## What you need

On your computer:

- Claude Code or Codex
- Node 22.12 or newer
- A free port 5317: X sign-in returns to that exact port

From X:

| You need | What for | How long it takes |
|---|---|---|
| [Your X archive](/guides/x-archive) | finding your old posts | up to 24 hours of waiting |
| [Your own X API Client ID](/guides/x-api) | removing posts from your account | about 10 minutes, once |
| A few dollars of X API credits | X charges about $0.01 per removal | a minute |

You can install now and get these after. Your archive is enough to search and tick. You only need the Client ID and credits when you are ready to remove.

## Run one command

```
npx -y osoji install
```

If Claude Code or Codex is already open, restart it after installing.

> [!safe] Worried about losing the wrong post?
> Nothing is removed until you confirm. Removed posts can’t be restored, so check your list first. An AI with full control of your computer could still skip osoji and delete posts on its own. Only use an AI you trust.

## Open osoji

Use `/osoji` in Claude Code, `open osoji` in Codex, or this command:

```
npx -y osoji open
```

Does it not start? See [Troubleshooting](/docs/troubleshooting).

## CLI commands

Run each one as `npx -y osoji …`.

| Command | Use it to |
|---|---|
| `osoji install` | start using osoji in Claude Code and Codex |
| `osoji find downloads desktop` | find the archive you downloaded from X |
| `osoji load <zip or folder>` | open a specific archive |
| `osoji search "words" --section tweets --to 2015-12-31 --max-likes 2` | find posts up to 2015 with 2 likes or fewer |
| `osoji mark <key>...` | line up to 50 posts for removal; nothing is deleted yet |
| `osoji open` | see your posts and remove them, at http://127.0.0.1:5317 |

## Next steps

2. [Get your X archive](/guides/x-archive) | 2 minutes, then up to 24 hours of waiting
3. [Get your X API Client ID](/guides/x-api) | 10 minutes
4. [Remove your first batch](/guides/first-cleanup) | 5 minutes
