# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Commands

```bash
npm install                        # install deps
npx playwright install chromium    # one-time browser download (required)
npm start                          # crawl pro-help (default), saves .txt to output/
npm start -- --help                # full flag list
npm test                           # run test.js (unit + smoke + single-page crawl)
```

There is no build, lint, or test framework — `test.js` is a hand-rolled runner (`assert()` counts pass/fail, exits non-zero on failure). To run one test, comment out the others in `test.js`; there is no per-test selector. `npm test` hits the live `help.claris.com` site, so it needs network access.

## Architecture

A single-purpose Crawlee + Playwright crawler that mirrors a Claris Help site to disk. Three source files:

- **`crawler.js`** — everything: CLI arg parsing, the interactive `--pick-site` menu, and the per-site crawl (`run()`). `main()` resolves which sites to crawl (from `--pick-site`, `--site slug,...`, or the `pro-help` default) and loops `run()` over each.
- **`utils.js`** — `urlToFilePath(url, outputDir)`: maps a URL to its on-disk path, mirroring the URL path structure and appending `index.html` for directory-style URLs. This is the contract the skip-existing logic depends on, and the only unit-tested function.
- **`test.js`** — standalone test script (does not import `crawler.js`; it redefines a `fetchSites` variant and its own mini crawler).

### Key behaviors to preserve when editing `run()`

- **Per-site storage isolation.** Each site's Crawlee request queue lives in `storage/<slug>/`, set via `Configuration.getGlobalConfig().set('storageClientOptions', { localDataDirectory: storageDir })`. This is what makes crawls resumable and keeps sites from clobbering each other's queues.
- **Skip-existing via preNavigationHooks.** Before navigating, the hook computes the output file path(s) and, if all requested formats already exist, sets `request.userData.skip` and calls `page.route('**', route => route.abort())` to cancel the network request entirely. The `requestHandler` then re-extracts links from the *saved HTML file* (regex over `href="..."`) instead of the live page — so link discovery still works offline, but only if HTML was saved. This is why re-running a completed crawl is near-instant.
- **Text is always saved** (`saveTxt` defaults true); `--html` adds HTML. `--txt` is a no-op kept for symmetry.
- **Link scoping.** New links are enqueued with `globs: ['<baseUrl>**']` where `baseUrl` is `startUrl` minus the trailing `index.html`, keeping the crawl within one help site.
- **Logging.** Each crawl that saves ≥1 page appends `timestamp,site,pages,duration_sec` to `crawl-log.csv`.

### Notes

- `fetchSites()` in `crawler.js` uses a real headless browser (not `fetch`) because the Claris index renders link labels via JavaScript — needed to show human-readable names in the `--pick-site` menu. `test.js` uses a simpler `fetch`-based variant since it only needs slugs.
- Everything except source files is gitignored (`output/`, `storage/`, `crawl-log.csv`, `node_modules/`). Deleting `storage/<slug>/` or passing `--fresh` resets a crawl.
