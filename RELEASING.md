# Releasing osoji

Pushing a version tag publishes to npm. Pushing to `main` never does.

## Release a version

Start on `main`, with everything committed. Deploy the website first (see below) when the README, `docs/*.gif` or `site/tour/` changed: the README images and the "How it works" videos load from https://osoji.sh, so they are missing until the site is live.

1. Raise the version. This changes `package.json`, `package-lock.json`, the plugin manifests, the tag in `site/marketplace.json`, and the `osoji@<version>` pins in the plugin's `.mcp.json` and `SKILL.md` files:

       npm version 0.2.1 --no-git-tag-version

   Changed the shape of a file in `~/.osoji`? Add a migration to `src/version.ts`, with a test.

   Then add the release to the website: a post in `www/content/posts/`, and its entry in `CHANGES` and the post lists in `www/build.mjs`.

2. Check, commit and tag that commit:

       npm test && npm run typecheck && npm run build
       git commit -am "chore: release 0.2.1"
       git tag --no-sign v0.2.1

3. Push the branch and the tag together. The website's marketplace file installs the plugin from that tag, so the tag must exist when the site goes live:

       git push origin main v0.2.1

4. Watch the `publish` run under **Actions** on GitHub, then check npm:

       npm view osoji version

5. Once npm shows the new version, make the GitHub release from the tag, with the list of merged PRs:

       npx -y gh-axi release create v0.2.1 --verify-tag --title v0.2.1 --generate-notes

## What the workflow does

`.github/workflows/publish.yml` runs on tags that start with `v`:

1. Stops if the tag is not `v` plus the version in `package.json`.
2. Runs the type check, the tests and the build.
3. Runs `npm publish`, only if all of that passed.

## Release the website (GitHub Pages)

The site is served at https://osoji.sh. `node www/build.mjs` builds it from `www/` and `site/` (plus `web/logo.svg`, the font and `docs/*.gif`, which the README images use). It is separate from the npm release.

Pushing to `main` deploys it when `site/**`, `www/**`, `web/logo.svg`, `web/fonts/**`, `docs/*.gif` or `.github/workflows/pages.yml` changed. To deploy by hand:

    npx -y gh-axi workflow run pages.yml --ref main
    npx -y gh-axi run list --workflow pages.yml

Watch the `pages` run under **Actions**, then open the site. If the run fails, fix it on `main` and push again. A failed run leaves the old site up.

## If it fails

- **The tag does not match:** nothing was published. Delete the tag, fix the version or the tag, then tag again:

      git push origin :refs/tags/v0.2.1
      git tag -d v0.2.1

- **A test fails:** nothing was published. Delete the tag the same way, fix it on `main`, then tag again.
- **npm says the version exists:** npm never lets a version be reused. Raise the version and release again.
- **npm refuses the login:** check the setup below. The names must match exactly.

## One-time setup on npm

There is no npm token. npm trusts this one workflow ([trusted publishing](https://docs.npmjs.com/trusted-publishers)).

On npmjs.com, open the `osoji` package > **Settings** > **Trusted Publisher** > **GitHub Actions**:

| Field | Value |
|---|---|
| Organization or user | `mateuszsokola` |
| Repository | `osoji` |
| Workflow filename | `publish.yml` |
| Environment name | `npm` |
| Allowed actions | allow `npm publish` |

The `publish` job runs in the GitHub environment `npm`, which only accepts `v*` tags. Once the repository is public, add yourself as a required reviewer there (Settings > Environments > npm), so every release waits for your approval.

Renaming the repository, `publish.yml` or the environment breaks this until the settings are changed too.

## One-time setup on GitHub Pages

On GitHub, open the repository > **Settings** > **Pages**:

| Field | Value |
|---|---|
| Source | **GitHub Actions** |
| Custom domain | `osoji.sh` |
| Enforce HTTPS | on |

The domain's DNS must point at GitHub Pages. The workflow builds `_site` with `www/build.mjs`, so there is no `CNAME` file in the repo.
