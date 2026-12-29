---
title: CLI commands
lede: Search and tick from the terminal when you prefer it to chat.
---
Run each one as `npx -y osoji …`. None of them deletes anything from X.

| Command | Use it to |
|---|---|
| `osoji` | see where you are and what to do next |
| `osoji install` | start using osoji in Claude Code and Codex |
| `osoji find downloads desktop` | find the archive you downloaded from X |
| `osoji load <zip or folder>` | open a specific archive |
| `osoji open` | see your posts in the browser and remove them |
| `osoji open --view selected` | go straight to one view |
| `osoji cleanup <file.json>` | show sorted posts on the Cleanup page |
| `osoji summary` | count your posts per year, and what is ticked |
| `osoji search "words"` | find posts |
| `osoji mark <key>...` | tick up to one batch of posts; nothing is deleted yet |
| `osoji unmark <key>...` | untick posts |
| `osoji marked` | check what is ticked now, and who ticked it |
| `osoji setup --client-id <id>` | save your X Client ID without the page |
| `osoji setup --batch-size <n>` | remove more or fewer than 50 posts per confirm |
| `osoji setup --dry-run` | practise: removal is only simulated |
| `osoji setup --live` | go back to real removal |
| `osoji guide` | read the instructions your agent follows |
| `osoji --version` | see which version you have |
| `osoji --help` | list every command and option |

## Narrow a search

| Option | Keeps |
|---|---|
| `--section <name>` | one kind, such as tweets or likes |
| `--from`, `--to` | posts between two dates, written YYYY-MM-DD |
| `--max-likes <n>` | posts with that many likes or fewer |
| `--sort <order>` | newest, oldest, least_liked or most_liked first |

```
npx -y osoji search "crypto" --to 2021-12-31 --max-likes 2
```
