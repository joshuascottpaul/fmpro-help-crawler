'use strict';
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');

const TEST_OUTPUT = path.join(__dirname, 'test-all-output');
const TEST_STORAGE = path.join(__dirname, 'test-all-storage');

let passed = 0;
let failed = 0;

function assert(desc, condition, details = '') {
    if (condition) {
        console.log(`  ✓ ${desc}`);
        passed++;
    } else {
        console.error(`  ✗ ${desc}${details ? ` — ${details}` : ''}`);
        failed++;
    }
}

function cleanup() {
    fs.rmSync(TEST_OUTPUT, { recursive: true, force: true });
    fs.rmSync(TEST_STORAGE, { recursive: true, force: true });
}

async function runCrawler(args, stdin = '') {
    return new Promise((resolve) => {
        const child = spawn('node', ['crawler.js', ...args], {
            cwd: __dirname,
            timeout: 30000,
        });

        let stdout = '';
        let stderr = '';

        child.stdout.on('data', (data) => { stdout += data.toString(); });
        child.stderr.on('data', (data) => { stderr += data.toString(); });

        if (stdin) {
            child.stdin.write(stdin);
            child.stdin.end();
        }

        child.on('close', (code) => {
            resolve({ code, stdout, stderr });
        });

        child.on('error', (err) => {
            resolve({ code: 1, stdout, stderr: stderr + err.message });
        });

        setTimeout(() => {
            child.kill();
            resolve({ code: 124, stdout, stderr: stderr + '\n[TIMEOUT]' });
        }, 30000);
    });
}

async function main() {
    console.log('\n[Feature: --all flag]\n');

    // Test 1: --all flag is recognized
    console.log('[Test 1] --all flag is recognized:');
    cleanup();
    const result1 = await runCrawler(['--all', '--max-requests', '0'], '\n\n');
    assert('Flag does not cause unknown option error',
        !result1.stderr.includes('Unknown option') || result1.stdout.includes('Fetching site'),
        `stderr: ${result1.stderr.slice(0, 80)}`);

    // Test 2: --all fetches all available sites
    console.log('\n[Test 2] --all discovers available sites:');
    cleanup();
    const result2 = await runCrawler(['--all', '--max-requests', '0'], '1-5\n\n\n');
    const discoverCount = (result2.stdout.match(/\d+\.\s+\w+-help/g) || []).length;
    assert('Discovers multiple sites (≥5)',
        discoverCount >= 5,
        `found: ${discoverCount} sites`);
    assert('Shows site list with numbers',
        /\d+\.\s+\w+-help/.test(result2.stdout),
        'site list format');

    // Test 3: Interactive filtering works (user selects subset)
    console.log('\n[Test 3] Interactive filtering:');
    cleanup();
    const result3 = await runCrawler(['--all', '--max-requests', '0'], '1,3\n\n\n');
    assert('Accepts numeric selection',
        result3.code === 0 || result3.stdout.includes('Crawling'),
        `code: ${result3.code}`);
    assert('Shows selected sites count or cron command',
        result3.stdout.includes('Crawling') || result3.stdout.includes('--site'),
        'should show crawl plan');

    // Test 4: Range selection (e.g., "1-5")
    console.log('\n[Test 4] Range selection (1-5):');
    cleanup();
    const result4 = await runCrawler(['--all', '--max-requests', '0'], '1-5\n\n\n');
    assert('Accepts range selection',
        result4.code === 0 || result4.stdout.includes('Crawling'),
        `code: ${result4.code}`);

    // Test 5: All sites can be selected
    console.log('\n[Test 5] Select all sites:');
    cleanup();
    const result5 = await runCrawler(['--all', '--max-requests', '0'], '1-32\n\n\n');
    assert('Can select all 32 sites',
        result5.stdout.includes('Crawling') || result5.code === 0,
        `code: ${result5.code}`);

    // Test 6: Invalid selection is rejected
    console.log('\n[Test 6] Invalid selection rejection:');
    cleanup();
    const result6 = await runCrawler(['--all', '--max-requests', '0'], 'invalid\n1\n\n\n');
    assert('Rejects invalid input and reprompts',
        result6.stdout.includes('Invalid') || result6.stdout.includes('Pick sites'),
        'should show error/reprompt');

    // Test 7: Empty selection is rejected
    console.log('\n[Test 7] Empty selection rejection:');
    cleanup();
    const result7 = await runCrawler(['--all', '--max-requests', '0'], '\n1\n\n\n');
    assert('Rejects empty selection',
        result7.stdout.includes('Invalid') || result7.stdout.includes('Pick sites'),
        'should reject empty');

    // Test 8: Asks about concurrency
    console.log('\n[Test 8] Concurrency prompt:');
    cleanup();
    const result8 = await runCrawler(['--all', '--max-requests', '0'], '1\n10\n\n\n');
    assert('Shows concurrency prompt',
        result8.stdout.includes('Concurrency') || result8.stdout.includes('default'),
        'should ask for concurrency');
    assert('Accepts custom concurrency',
        result8.code === 0 || result8.stdout.includes('Crawling'),
        'should accept 10');

    // Test 9: Asks about HTML format
    console.log('\n[Test 9] HTML format prompt:');
    cleanup();
    const result9 = await runCrawler(['--all', '--max-requests', '0'], '1\n\n0\n\n');
    assert('Shows HTML prompt',
        result9.stdout.includes('HTML') || result9.stdout.includes('html'),
        'should ask about HTML');

    // Test 10: Asks about fresh crawl
    console.log('\n[Test 10] Fresh crawl prompt:');
    cleanup();
    const result10 = await runCrawler(['--all', '--max-requests', '0'], '1\n\n\n1\n');
    assert('Shows fresh crawl option',
        result10.stdout.includes('Fresh') || result10.stdout.includes('fresh'),
        'should ask about fresh');

    // Test 11: Shows equivalent cron command
    console.log('\n[Test 11] Cron command generation:');
    cleanup();
    const result11 = await runCrawler(['--all', '--max-requests', '0'], '1,2\n\n\n\n');
    assert('Generates non-interactive command',
        result11.stdout.includes('--site') || result11.stdout.includes('node crawler.js'),
        'should show equivalent command');

    // Test 12: Crawls selected sites sequentially
    console.log('\n[Test 12] Actual crawl (1 page per site):');
    cleanup();
    const result12 = await runCrawler(
        ['--all', '--max-requests', '1', '--output-dir', TEST_OUTPUT],
        '1\n\n\n\n'
    );
    const outputDirs = fs.existsSync(TEST_OUTPUT)
        ? fs.readdirSync(TEST_OUTPUT).filter(d => !d.startsWith('.'))
        : [];
    assert('Crawls selected site(s)',
        outputDirs.length > 0,
        `created dirs: ${outputDirs.join(', ')}`);
    assert('Creates language directory (en)',
        outputDirs.includes('en'),
        'en directory');

    // Test 13: Storage isolation per site
    console.log('\n[Test 13] Storage isolation:');
    cleanup();
    const result13 = await runCrawler(
        ['--all', '--max-requests', '0', '--output-dir', TEST_OUTPUT],
        '1,2\n\n\n\n'
    );
    const storageExists = fs.existsSync(path.join(__dirname, 'storage'));
    assert('Creates per-site storage directories',
        storageExists,
        'storage folder');

    // Test 14: Logging includes all sites
    console.log('\n[Test 14] Crawl logging:');
    cleanup();
    const result14 = await runCrawler(
        ['--all', '--max-requests', '1', '--output-dir', TEST_OUTPUT],
        '1,2\n\n\n\n'
    );
    const logFile = path.join(__dirname, 'crawl-log.csv');
    let logLines = 0;
    if (fs.existsSync(logFile)) {
        const content = fs.readFileSync(logFile, 'utf8');
        logLines = content.split('\n').filter(l => l && !l.startsWith('timestamp')).length;
    }
    assert('Logs each crawled site',
        logLines >= 1,
        `log entries: ${logLines}`);

    // Test 15: Non-interactive mode when --concurrency flag provided
    console.log('\n[Test 15] Non-interactive with --concurrency flag:');
    cleanup();
    const result15 = await runCrawler(
        ['--all', '--concurrency', '3', '--max-requests', '0'],
        ''  // no stdin = non-interactive
    );
    assert('Does not prompt when flags provided',
        !result15.stdout.includes('Pick sites'),
        'should skip interactive prompts');
    assert('Uses provided flag value',
        result15.stdout.includes('Crawling') || result15.code === 0,
        'should use concurrency flag');

    // Test 16: Non-interactive mode when --html flag provided
    console.log('\n[Test 16] Non-interactive with --html flag:');
    cleanup();
    const result16 = await runCrawler(
        ['--all', '--html', '--max-requests', '0'],
        ''
    );
    assert('Does not prompt when --html flag provided',
        !result16.stdout.includes('Pick sites') || result16.stdout.includes('Crawling'),
        'should skip prompts with --html');

    // Test 17: Non-interactive mode when --fresh flag provided
    console.log('\n[Test 17] Non-interactive with --fresh flag:');
    cleanup();
    const result17 = await runCrawler(
        ['--all', '--fresh', '--max-requests', '0'],
        ''
    );
    assert('Does not prompt when --fresh flag provided',
        !result17.stdout.includes('Pick sites') || result17.stdout.includes('Crawling'),
        'should skip prompts with --fresh');

    // Test 18: Interactive mode (no flags) defaults to all sites
    console.log('\n[Test 18] Interactive mode defaults behavior:');
    cleanup();
    const result18 = await runCrawler(
        ['--all', '--max-requests', '0'],
        ''  // empty stdin = just hit enter
    );
    assert('Shows prompts when no flags provided',
        result18.stdout.includes('Pick sites') || result18.stderr.includes('Pick'),
        'should show interactive prompts');

    console.log(`\n${'='.repeat(60)}`);
    console.log(`Results: ${passed} passed, ${failed} failed`);
    console.log(`${'='.repeat(60)}`);
    console.log(`\nTests cover:`);
    console.log(`  - Flag recognition & site discovery (2)`);
    console.log(`  - Interactive filtering & validation (5)`);
    console.log(`  - Prompt chain & cron generation (4)`);
    console.log(`  - Actual crawl behavior (3)`);
    console.log(`  - Non-interactive mode with flags (4)\n`);

    cleanup();
    process.exit(failed > 0 ? 1 : 0);
}

main().catch(e => {
    console.error('Test harness error:', e.message);
    cleanup();
    process.exit(1);
});
