'use strict';
const { PlaywrightCrawler, Configuration } = require('crawlee');
const fs = require('fs');
const path = require('path');
const readline = require('readline');
const { urlToFilePath } = require('./utils');
const gitHelper = require('./git-helper');

const LOG_FILE = path.join(__dirname, 'crawl-log.csv');

const args = process.argv.slice(2);

if (args.includes('--help')) {
    console.log(`
Usage: npm start [-- options]

  --all              Crawl all available Claris help sites (interactive filtering)
  --pick-site        Interactively choose one or more Claris help sites to crawl
  --site SLUG[,...]  Crawl specific site(s) by slug, e.g. --site pro-help,server-help
  --git-repo PATH    Commit crawled files to git repo and push (requires gh CLI)
  --git-clean        Delete crawled files after successful commit+push
  --fresh            Wipe each site's storage and output, then start from scratch
  --html             Also save pages as HTML (.html)
  --max-requests N   Stop after N pages (per site)
  --concurrency N    Parallel browser tabs (default: 5)
  --output-dir DIR   Directory to save pages (default: ./output)
  --help             Show this help

Pages are saved as plain text (.txt) by default.

Examples:
  npm start
  npm start -- --pick-site
  npm start -- --site pro-help
  npm start -- --site pro-help,server-help --fresh
  npm start -- --pick-site --fresh --max-requests 50
  npm start -- --html
`);
    process.exit(0);
}

function getIntArg(name, fallback) {
    const i = args.indexOf(name);
    if (i === -1) return fallback;
    const v = parseInt(args[i + 1], 10);
    if (isNaN(v)) { console.error(`${name} requires a number`); process.exit(1); }
    return v;
}

function getStrArg(name) {
    const i = args.indexOf(name);
    if (i === -1 || i === args.length - 1) return null;
    const val = args[i + 1];
    if (val?.startsWith('--')) return null;
    return val ?? null;
}

// Parse "1,2,4-6" into [1,2,4,5,6] (1-based)
function parseSelection(input, max) {
    const nums = new Set();
    for (const part of input.split(',')) {
        const range = part.trim().match(/^(\d+)(?:-(\d+))?$/);
        if (!range) return null;
        const lo = parseInt(range[1], 10);
        const hi = range[2] ? parseInt(range[2], 10) : lo;
        if (lo < 1 || hi > max || lo > hi) return null;
        for (let n = lo; n <= hi; n++) nums.add(n);
    }
    return [...nums].sort((a, b) => a - b);
}

let fresh = args.includes('--fresh');
const pickSite = args.includes('--pick-site');
const allSites = args.includes('--all');
const siteArg = getStrArg('--site');
const gitRepo = getStrArg('--git-repo');
const gitClean = args.includes('--git-clean');

if (args.includes('--site') && !siteArg) {
    console.error('--site requires a site slug or comma-separated list\nRun with --help for usage.');
    process.exit(1);
}

if (args.includes('--git-repo') && !gitRepo) {
    console.error('--git-repo requires a path\nRun with --help for usage.');
    process.exit(1);
}

// Non-interactive mode: if --all or --pick-site is used WITH other flags (--concurrency, --html, --fresh)
const hasConfigFlags = args.includes('--concurrency') || args.includes('--html') || args.includes('--fresh');
const nonInteractive = (allSites || pickSite) && hasConfigFlags;

let saveTxt = true;
let saveHtml = args.includes('--html');
if (args.includes('--txt')) saveTxt = true;
const maxRequests = getIntArg('--max-requests', undefined);
let concurrency = getIntArg('--concurrency', 5);
const outputDirArg = args.indexOf('--output-dir');
let OUTPUT_DIR;
if (outputDirArg !== -1) {
    const dirVal = args[outputDirArg + 1];
    if (!dirVal || dirVal.startsWith('--')) {
        console.error('--output-dir requires a directory path');
        process.exit(1);
    }
    OUTPUT_DIR = path.resolve(dirVal);
} else {
    OUTPUT_DIR = path.join(__dirname, 'output');
}

const KNOWN_FLAGS = new Set(['--fresh', '--pick-site', '--all', '--site', '--git-repo', '--git-clean', '--txt', '--html', '--help', '--max-requests', '--concurrency', '--output-dir']);
const unknown = args.filter((a, i) => a.startsWith('--') && !KNOWN_FLAGS.has(a) && !args[i - 1]?.match(/^--(max-requests|concurrency|output-dir|site)$/));
if (unknown.length) {
    console.error(`Unknown option(s): ${unknown.join(', ')}\nRun with --help for usage.`);
    process.exit(1);
}

// NOTE: The Claris help index renders link labels via JavaScript, so we must use
// a real browser here to get human-readable site names for the --pick-site menu.
async function fetchSites() {
    const { chromium } = require('playwright');
    let browser;
    try {
        browser = await chromium.launch();
        const page = await browser.newPage();
        await page.goto('https://help.claris.com/en/', { waitUntil: 'networkidle', timeout: 30000 });
        return await page.$$eval(
            'a[href*="/en/"][href*="/content/index.html"]',
            els => els.reduce((acc, el) => {
                const m = el.getAttribute('href').match(/\/en\/([^/]+)\/content\/index\.html/);
                if (m && !acc.find(s => s.slug === m[1]))
                    acc.push({ label: el.textContent.trim(), slug: m[1], url: `https://help.claris.com${el.getAttribute('href')}` });
                return acc;
            }, [])
        );
    } catch (e) {
        console.error(`Failed to fetch Claris help index: ${e.message}`);
        throw e;
    } finally {
        if (browser) await browser.close();
    }
}

function prompt(question) {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    return new Promise(resolve => rl.question(question, ans => { rl.close(); resolve(ans); }));
}

async function handleAllSites(nonInteractive) {
    console.log('Fetching site list...');
    let allSites;
    try {
        allSites = await fetchSites();
    } catch (e) {
        console.error(`Could not fetch site list: ${e.message}`);
        console.error('Check your network connection and try again.');
        process.exit(1);
    }

    if (!allSites.length) {
        console.error('No sites found.');
        process.exit(1);
    }

    if (nonInteractive) {
        // Non-interactive: use all sites (default)
        console.log(`Using all ${allSites.length} sites (non-interactive mode)`);
        return allSites;
    }

    // Interactive: show all sites and ask user to filter
    console.log(`\nAvailable Claris help sites:`);
    allSites.forEach((s, i) => console.log(`  ${i + 1}. ${s.label}  (${s.slug})`));

    const ans = await prompt(`\nPick sites [e.g. 1, 3, 5-8]: `);
    const indices = parseSelection(ans, allSites.length);
    if (!indices) {
        console.error('Invalid selection.');
        process.exit(1);
    }

    const selectedSites = indices.map(i => allSites[i - 1]);

    // Ask for concurrency if not provided via flag
    if (!args.includes('--concurrency')) {
        const concAns = await prompt(`Concurrency [default ${concurrency}]: `);
        const concParsed = parseInt(concAns, 10);
        if (!isNaN(concParsed) && concParsed > 0) concurrency = concParsed;
    }

    // Ask for HTML format if not provided via flag
    if (!args.includes('--html')) {
        const htmlAns = await prompt('Also save as HTML (.html)? [0=no, 1=yes, default 0]: ');
        if (htmlAns.trim() === '1') saveHtml = true;
    }

    // Generate and print the equivalent cron command
    const slugList = selectedSites.map(s => s.slug).join(',');
    const extraFlags = [
        fresh ? '--fresh' : '',
        saveHtml ? '--html' : '',
        maxRequests != null ? `--max-requests ${maxRequests}` : '',
        concurrency !== 5 ? `--concurrency ${concurrency}` : '',
    ].filter(Boolean).join(' ');
    console.log(`\nTo run these sites non-interactively (e.g. for cron):`);
    console.log(`  node ${path.relative(process.cwd(), __filename)} --site ${slugList}${extraFlags ? ' ' + extraFlags : ''}\n`);

    // Ask about fresh crawl
    if (!args.includes('--fresh')) {
        const freshAns = await prompt('Fresh crawl? [0=no, 1=yes, default 0]: ');
        if (freshAns.trim() === '1') fresh = true;
    }

    console.log(`\nCrawling ${selectedSites.length} site(s): ${selectedSites.map(s => s.slug).join(', ')}`);
    return selectedSites;
}

function isValidSlug(slug) {
    return /^[a-z0-9-]+$/.test(slug);
}

// Wipes both the Crawlee request-queue storage and the saved output for a site.
function clearSite(slug, outDir) {
    fs.rmSync(path.join(__dirname, 'storage', slug), { recursive: true, force: true });
    fs.rmSync(outDir, { recursive: true, force: true });
    console.log(`Cleared storage and output for ${slug}, starting fresh.`);
}

async function run(slug, startUrl) {
    if (!isValidSlug(slug)) {
        console.error(`Invalid slug: ${slug}. Must contain only lowercase letters, numbers, and hyphens.`);
        process.exit(1);
    }

    const baseUrl = startUrl.replace(/index\.html$/, '');
    const siteOutDir = path.dirname(urlToFilePath(startUrl, OUTPUT_DIR));

    if (fresh) clearSite(slug, siteOutDir);

    const storageDir = path.join(__dirname, 'storage', slug);
    fs.mkdirSync(OUTPUT_DIR, { recursive: true });
    fs.mkdirSync(storageDir, { recursive: true });

    const needsHeader = !fs.existsSync(LOG_FILE) || fs.statSync(LOG_FILE).size === 0;
    if (needsHeader) fs.writeFileSync(LOG_FILE, 'timestamp,site,pages,duration_sec\n');

    Configuration.getGlobalConfig().set('storageClientOptions', { localDataDirectory: storageDir });

    let pageCount = 0;
    const startTime = Date.now();

    const crawler = new PlaywrightCrawler({
        maxConcurrency: concurrency,
        maxRequestsPerCrawl: maxRequests,

        preNavigationHooks: [
            async ({ request, page }) => {
                const htmlFile = urlToFilePath(request.url, OUTPUT_DIR);
                const txtFile = htmlFile.replace(/\.html$/, '.txt');
                request.userData.htmlFile = htmlFile;
                request.userData.txtFile = txtFile;
                const allExist = (!saveTxt || fs.existsSync(txtFile)) && (!saveHtml || fs.existsSync(htmlFile));
                if (allExist) {
                    request.userData.skip = true;
                    if (!page.isClosed()) {
                        try {
                            await page.route('**', route => route.abort());
                        } catch (e) {
                            if (!e.message?.includes('Target page, context or browser has been closed')) {
                                log.debug(`page.route abort failed: ${e.message}`);
                            }
                        }
                    }
                }
            },
        ],

        async requestHandler({ request, page, enqueueLinks, log }) {
            const { htmlFile, txtFile, skip } = request.userData;

            if (skip) {
                log.info(`Skipped (exists): ${request.url}`);
                if (saveHtml && fs.existsSync(htmlFile)) {
                    const saved = fs.readFileSync(htmlFile, 'utf8');
                    const hrefs = [...saved.matchAll(/href="([^"]+)"/g)].map(m => m[1]);
                    const abs = hrefs
                        .map(h => { try { return new URL(h, request.url).href; } catch { return null; } })
                        .filter(u => u?.startsWith(baseUrl));
                    if (abs.length) await enqueueLinks({ urls: abs });
                }
                return;
            }

            try {
                if (saveTxt) {
                    fs.mkdirSync(path.dirname(txtFile), { recursive: true });
                    let text;
                    try {
                        text = await page.innerText('body');
                    } catch {
                        text = await page.innerText();
                    }
                    fs.writeFileSync(txtFile, text, 'utf8');
                }
                if (saveHtml) {
                    fs.mkdirSync(path.dirname(htmlFile), { recursive: true });
                    fs.writeFileSync(htmlFile, await page.content(), 'utf8');
                }
                pageCount++;
                log.info(`Saved: ${request.url} → ${saveTxt ? txtFile : htmlFile}`);
            } catch (e) {
                log.error(`Failed to save ${request.url}: ${e.message}`);
                throw e;
            }
            await enqueueLinks({ globs: [`${baseUrl}**`] });
        },

        failedRequestHandler({ request, log }) {
            log.error(`Failed: ${request.url}`);
        },
    });

    await crawler.run([startUrl]);
    await crawler.teardown();

    const duration = ((Date.now() - startTime) / 1000).toFixed(1);
    if (pageCount > 0) {
        const escaped = baseUrl.includes('"') ? baseUrl.replace(/"/g, '""') : baseUrl;
        const quoted = baseUrl.includes(',') || baseUrl.includes('"') ? `"${escaped}"` : baseUrl;
        fs.appendFileSync(LOG_FILE, `${new Date().toISOString()},${quoted},${pageCount},${duration}\n`);
    }
    console.log(`\nCrawl complete [${slug}]: ${pageCount} pages in ${duration}s${pageCount > 0 ? ' — logged to crawl-log.csv' : ''}`);
}

async function handleGitIntegration(repoPath, gitClean) {
    try {
        console.log('\nIntegrating with git...');

        // 1. Initialize repo
        await gitHelper.initRepo(repoPath);

        // 2. Create commit message with metadata
        const timestamp = new Date().toISOString();
        const crawlInfo = `Crawl: ${timestamp}`;
        const commitMsg = `${crawlInfo}\n\nCrawled files committed.`;

        // 3. Stage files
        await gitHelper.stageCrawledFiles(repoPath, OUTPUT_DIR, LOG_FILE);

        // 4. Commit
        const hasChanges = await gitHelper.commit(repoPath, commitMsg);
        if (!hasChanges) {
            console.log('No new files to commit');
            return;
        }

        // 5. Push if remote exists
        const hasRemote = await gitHelper.hasRemote(repoPath);
        if (hasRemote) {
            try {
                await gitHelper.push(repoPath, 'master');
                console.log('✓ Git integration complete (pushed to remote)');

                // 6. Clean up files after successful push (if --git-clean)
                if (gitClean) {
                    console.log(`Cleaning up ${OUTPUT_DIR}...`);
                    fs.rmSync(OUTPUT_DIR, { recursive: true, force: true });
                    console.log(`Cleaned up crawled files`);
                }
            } catch (e) {
                console.error(`Push failed: ${e.message}`);
                console.log(`Commit succeeded but push failed. Files remain in ${OUTPUT_DIR}`);
            }
        } else {
            console.log('⚠ No remote configured, commit complete');
            console.log(`  Files remain in ${OUTPUT_DIR}`);
        }
    } catch (e) {
        console.error(`Git integration failed: ${e.message}`);
        console.log(`Crawl succeeded but git integration failed.`);
        process.exit(1);
    }
}

async function main() {
    let sites = []; // { slug, url }

    if (allSites) {
        const selectedSites = await handleAllSites(nonInteractive);
        sites = selectedSites.map(s => ({ slug: s.slug, url: s.url }));

    } else if (pickSite) {
        const selectedSites = await handleAllSites(nonInteractive);
        sites = selectedSites.map(s => ({ slug: s.slug, url: s.url }));

    } else if (siteArg) {
        // --site pro-help,server-help
        sites = siteArg.split(',').map(slug => slug.trim()).filter(Boolean).map(slug => ({
            slug,
            url: `https://help.claris.com/en/${slug}/content/index.html`,
        }));
    } else {
        // default: pro-help
        sites = [{ slug: 'pro-help', url: 'https://help.claris.com/en/pro-help/content/index.html' }];
    }

    for (const site of sites) {
        console.log(`\nCrawling: ${site.url}`);
        await run(site.slug, site.url);
    }

    // Git integration (if --git-repo was provided)
    if (gitRepo) {
        await handleGitIntegration(gitRepo, gitClean);
    }

    process.exit(0);
}

if (require.main === module) main();
