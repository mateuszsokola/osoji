# Security policy

## Supported versions

Only the latest release gets security fixes. Update with `npx -y osoji install`.

| Version | Supported |
| ------- | --------- |
| Latest 0.2.x (see [releases](https://github.com/mateuszsokola/osoji/releases)) | Yes |
| Older | No |

## Reporting a vulnerability

Please report it privately, not in a public issue:

1. Open the [Security tab](https://github.com/mateuszsokola/osoji/security/advisories/new) and choose **Report a vulnerability**.
2. Say what you found, how to reproduce it and what it lets an attacker do.

I aim to reply within a week, and to fix confirmed issues in the next release. You will be told if a report is accepted or declined, and why. Please give me time to fix it before you share it publicly.

## What counts

- Anything that deletes from X without the user confirming on the page.
- Anything that exposes the X login, the Client ID or the loaded archive to another program or website.
- A way for another website to talk to the local osoji server.
- A malicious package or workflow change in this repository.

osoji cannot stop an AI with full control of your computer from going around its page. That is a known limit, not a vulnerability.

Never include your X tokens, Client ID or archive in a report.
