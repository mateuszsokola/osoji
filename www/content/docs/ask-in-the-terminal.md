---
title: Use osoji from the terminal
lede: Ask in Claude Code or Codex, and use the page only to pick and remove.
---
## Before you start

You need osoji 0.5.0 or newer, with your archive loaded. New here? Start with [Installation](/docs/installation), then follow the steps on the page.

## Ask in four steps

Prefer to watch? The [terminal guide](/guides/from-the-terminal) shows every step in a short video.

1. Type `/osoji` in Claude Code, or say `open osoji` in Codex. The page opens in your browser.
2. Go back to the terminal and type what you want to find, like “find my old crypto takes”.
3. Look at the page. The results open there by themselves. If you were in the middle of something, press **Show** in the message.
4. Tick the posts that should go, then press **Remove**.

You can also do the first two steps at once:

```
/osoji find my posts about politics
```

## Use a long prompt

The terminal is a good place for detailed rules. Change this one to fit you, then paste it:

```
Go through my posts, replies and reposts in osoji.

Keep:
- posts about my work and things I built
- friendly or funny conversations

Remove:
- arguments, insults and complaints
- politics
- reposts that say nothing about me

Judge by meaning, not only by keywords.
Show the result on the osoji Cleanup page, with a reason for each post.
Leave the ones you are not sure about to me.
```

A big archive takes a while. Ask for one topic or one year at a time to see results sooner. [Sort all your posts](/docs/sort-all-your-posts) shows what you get.

## Find your lists again

Click the ask box on the page. Your last 10 lists are under **Recent**. A new list with the same name replaces the old one.

## If the ask box says your agent isn’t listening

Nothing is wrong. You can still tick and remove posts, and ask in the terminal. To use the ask box again, say “keep listening” in the terminal. Don’t close the terminal: the page needs your agent running.

> [!safe] Who removes the posts?
> You do. Even if your prompt says “delete”, nothing is removed until you confirm: on the page, or by typing `DELETE` when osoji asks you in the terminal. You see the cost first.
