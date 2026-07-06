'use strict';
const { PlaywrightCrawler, Configuration } = require('crawlee');
const fs = require('fs');
const path = require('path');
const { urlToFilePath } = require('./utils');

const OUTPUT_DIR = path.join(__dirname, 'output');
const TEST_STORAGE = path.join(__dirname, 'test-storage');

let passed = 0;
let failed = 0;

function assert(desc, condition) {
    if (condition) { console.log(`  ✓ ${desc}`); passed++; }
    else { console.error(`  ✗ ${desc}`); failed++; }
}

async function fetchSites() {
    const res = await fetch('https://help.claris.com/en/');
    const html = await res.text();
    const re = /href="(\/en\/([^/]+)\/content\/index\.html)"/g;
    const seen = new Set();
    const sites = [];
    let m;
    while ((m = re.exec(html)) !== null) {
        const slug = m[2];
        if (seen.has(slug)) continue;
        seen.add(slug);
        sites.push({ slug, url: `https://help.claris.com${m[1]}` });
    }
    return sites;
}

console.log('\nurlToFilePath:');
assert('bare path gets index.html',
    urlToFilePath('https://help.claris.com/en/pro-help/content/', OUTPUT_DIR).endsWith(path.join('content', 'index.html')));
assert('trailing slash gets index.html',
    urlToFilePath('https://help.claris.com/en/pro-help/content/some-page/', OUTPUT_DIR).endsWith(path.join('some-page', 'index.html')));
assert('.html path preserved',
    urlToFilePath('https://help.claris.com/en/pro-help/content/foo.html', OUTPUT_DIR).endsWith('foo.html'));
assert('mirrors URL path under output/',
    urlToFilePath('https://help.claris.com/en/pro-help/content/index.html', OUTPUT_DIR).includes(path.join('en', 'pro-help', 'content')));

async function main() {
    console.log('\nfetchSites:');
    let sites;
    try {
        sites = await fetchSites();
    } catch (e) {
        console.error(`  ✗ Network error: ${e.message}`);
        console.log(`\n${passed} passed, ${failed + 1} failed`);
        process.exit(1);
    }
    assert('returns array', Array.isArray(sites));
    assert('finds pro-help', sites.some(s => s.slug === 'pro-help'));
    assert('each site has slug and url', sites.every(s => s.slug && s.url));
    console.log(`  (found ${sites.length} sites)`);

    console.log('\nsingle-page crawl:');
    Configuration.getGlobalConfig().set('storageClientOptions', { localDataDirectory: TEST_STORAGE });

    let fetchedBytes = 0;
    const crawler = new PlaywrightCrawler({
        maxConcurrency: 1,
        maxRequestsPerCrawl: 1,
        async requestHandler({ page }) {
            fetchedBytes = (await page.content()).length;
        },
    });

    await crawler.run(['https://help.claris.com/en/pro-help/content/index.html']);
    assert('fetched page has content', fetchedBytes > 100);

    fs.rmSync(TEST_STORAGE, { recursive: true, force: true });

    console.log(`\n${passed} passed, ${failed} failed`);
    process.exit(failed > 0 ? 1 : 0);
}

main();
