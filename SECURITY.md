# Security policy

## Reporting a vulnerability

Please report it privately: on GitHub, open **Security > Report a vulnerability** in this repository. Do not put the details in a public issue.

Say which version you used (Mac app or browser version), your macOS or browser version, the steps, what happened and what you expected. Use made-up writing, and never attach a real project, database or manuscript. This is a one-person project, so I can't promise how fast I'll answer.

## What to know

- **Where writing is kept.** The Mac app keeps projects on your Mac. The browser version keeps them in that browser.
- **What goes out.** The Mac app uses the internet only when you ask: **Look up** sends the DOI, ISBN, PubMed number or web address you typed to the service or site it belongs to, and **Check for updates** asks GitHub for the newest version. Details are in [the architecture](docs/architecture.md).
- **Signing.** The Mac app is not signed or notarized by Apple yet.
