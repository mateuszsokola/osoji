---
share: Quick fixes
title: Troubleshooting
lede: Something went wrong? Find it here and fix it.
---
## osoji won’t open

| You see | Do this |
|---|---|
| Port in use | Another app uses port 5317. Close that app, then run `/osoji` again. |
| osoji is already open in another session | Only one agent session can use osoji at a time. Continue there, or quit that session first. |
| No archive loaded | Open osoji. The page helps you load your archive. |

## Your agent does not answer

The page may say that your agent isn’t listening. Ask in the terminal instead, and the results open on the page. Or say “keep listening” there, then press Ask again.

## You closed the page

Run `/osoji` again. Your ticked posts are saved. Posts you already confirmed are still being removed.

## Your computer went to sleep, or osoji stopped

Run `/osoji` again. The removal starts again where it stopped. Nothing is removed twice.

## You can’t connect to X

| You see | Do this |
|---|---|
| No X client id | Follow the [Client ID guide](/guides/x-api), then paste the ID into the page. |
| Login failed | The callback URL must match exactly. Open the page on 127.0.0.1, not localhost. |
| X 401 | Connect your X account again. |
| X 403 | In the X console, set permissions to Read and write. Then connect again. |

## X asks you to sign in again

The removal pauses. Press **Reconnect X**, and it continues.

## You have no X credits left

The removal stops, and nothing is lost. Add credits in the X console, then press **Resume**.

## Still stuck?

[Open an issue on GitHub](https://github.com/mateuszsokola/osoji/issues). Do not share your tokens, your Client ID or your archive.
