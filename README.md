# fmpro-help-crawler

Downloads any [Claris Help](https://help.claris.com/en/) site to disk using [Crawlee](https://crawlee.dev/) + Playwright.

## Requirements

- [Node.js](https://nodejs.org/) v18+
- npm

## Setup

```bash
npm install
npx playwright install chromium
```

## Usage

```bash
npm start [-- options]
# or directly:
node crawler.js [options]
```

For help:
```bash
npm start -- --help
# or
node crawler.js --help
```

Pages are saved to `output/`, mirroring the URL path structure (e.g. `output/en/pro-help/content/foo.txt`).

**Resumable:** the crawler persists its request queue in `./storage/<slug>/`. Kill it and re-run to pick up where it left off.

**Skip-existing:** before loading a page, the crawler checks whether the output file(s) already exist on disk. If all requested formats exist, the browser navigation is aborted entirely (no network request) and links are extracted from the saved HTML file (if present). Re-running a completed crawl is therefore nearly instant. Use `--fresh` to force a full re-download.

**Timed & logged:** every crawl appends a row to `crawl-log.csv`:
```
timestamp,site,pages,duration_sec
2026-04-23T21:00:00.000Z,https://help.claris.com/en/pro-help/content/,342,187.4
```

### Options

| Flag | Description | Default |
|------|-------------|---------|
| `--all` | Fetch all 32 Claris help sites and interactively filter which to crawl | off |
| `--pick-site` | Fetch the Claris help index and interactively choose a site to crawl | off (crawls pro-help) |
| `--site SLUG[,...]` | Crawl specific site(s) by slug (e.g., `pro-help,server-help`) | — |
| `--fresh` | Wipe each site's storage queue and output files, then start from scratch | off |
| `--html` | Also save pages as HTML (`.html`) | off |
| `--txt` | (no-op) Plain text is always saved by default | — |
| `--max-requests N` | Stop after N pages per site (useful for testing) | unlimited |
| `--concurrency N` | Number of parallel browser tabs | 5 |
| `--output-dir DIR` | Directory to save pages | `./output` |

**Non-interactive mode:** If you provide `--concurrency`, `--html`, or `--fresh` flags with `--all` or `--pick-site`, the crawler skips interactive prompts and uses all discovered sites with your provided options. Perfect for cron jobs.

### Examples

```bash
# Crawl FileMaker Pro Help (default, saves .txt)
npm start

# Crawl all 32 Claris help sites with interactive filtering
npm start -- --all

# Crawl all sites non-interactively (perfect for cron)
npm start -- --all --concurrency 3

# Pick specific sites from the interactive list
npm start -- --pick-site
# Prompts: Pick sites [e.g. 1, 3, 5-8]: 1,3,10-15

# Crawl specific sites by slug without prompts
npm start -- --site pro-help,server-help,connect-help

# Fresh crawl of a picked site, limited to 50 pages
npm start -- --pick-site --fresh --max-requests 50

# Save as HTML instead of plain text
npm start -- --html

# Save both plain text and HTML
npm start -- --html --txt
npm start -- --pick-site --html
```

### Storage layout

Each site gets its own resumable queue:
```
storage/
  pro-help/          ← default
  server-help/       ← if you picked FileMaker Server Help
  connect-help/      ← etc.
```

## Test

```bash
npm test
```

Runs:
1. `urlToFilePath` unit tests (4 cases)
2. `fetchSites` smoke test — verifies the Claris help index returns a list of sites including `pro-help`
3. Single-page crawl of the pro-help index — verifies content is fetched
