---
title: MCP tools
lede: Know exactly what your agent can do with your archive.
---
Your agent uses these for you; you never have to type them. None of them removes anything from X before you confirm it.

| Tool | Your agent can |
|---|---|
| `open_app` | open the page in your browser |
| `open_view` | take you to a view, such as Selected or the queue |
| `wait_for_feedback` | hear what you ask on the page |
| `find_archives` | look for your archive in Downloads or Desktop |
| `load_archive` | open the archive you chose |
| `archive_summary` | count your posts per year |
| `search_tweets` | search your archive |
| `show_cleanup` | show how it sorted your posts: remove, keep, your call |
| `show_results` | put matches on the page for you to read |
| `report_progress` | show on the page what it is doing |
| `suggest` | suggest posts, each with a short reason |
| `mark_for_removal` | tick up to one batch of posts |
| `unmark` | untick posts |
| `list_marked` | check what is ticked |
| `remove_posts` | ask you to confirm a removal, with its cost |
| `set_batch_size` | change how many posts one confirm removes |
| `queue_status` | see what is left, the cost and your X balance |
| `control_queue` | pause, stop or resume the removal |
| `list_removed` | see what was removed |

## Remove from the terminal

Ask your agent to remove the posts it found. osoji then asks you itself, in the terminal. You see how many posts, the cost and your X balance. Type `DELETE` to confirm. Anything else removes nothing.

- Up to 50 posts per confirm. Want more? Say “set the batch size to 500”. Any number works. Above 50 osoji shows a ⚠️ warning, and you type the number to agree.
- Posts and replies can never be restored.
- If your app can’t show the question, osoji only ticks the posts. Press **Remove** on the page to confirm.

> [!safe] Want the last word?
> You have it. Your agent can ask, but only you can type `DELETE`. An AI with full control of your computer could still skip osoji and delete posts on its own. Only use an AI you trust.
