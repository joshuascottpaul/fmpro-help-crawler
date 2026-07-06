'use strict';
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');

const TEST_OUTPUT = path.join(__dirname, 'test-critical-output');
const TEST_STORAGE = path.join(__dirname, 'test-critical-storage');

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

async function runCrawler(args) {
    return new Promise((resolve) => {
        const child = spawn('node', ['crawler.js', ...args], {
            cwd: __dirname,
            timeout: 5000,
        });

        let stdout = '';
        let stderr = '';

        child.stdout.on('data', (data) => { stdout += data.toString(); });
        child.stderr.on('data', (data) => { stderr += data.toString(); });

        child.on('close', (code) => {
            resolve({ code, stdout, stderr });
        });

        child.on('error', (err) => {
            resolve({ code: 1, stdout, stderr: stderr + err.message });
        });

        setTimeout(() => {
            child.kill();
            resolve({ code: 124, stdout, stderr: stderr + '\n[TIMEOUT]' });
        }, 5000);
    });
}

async function main() {
    console.log('\n[Critical Bug Tests]\n');

    // Test 1: --output-dir without value crashes
    console.log('[Test 1] --output-dir without value should error:');
    cleanup();
    const result1 = await runCrawler(['--output-dir', '--fresh', '--max-requests', '0']);
    assert('Crashes with helpful error or validation',
        result1.code !== 0 && (result1.stderr.includes('path') || result1.stderr.includes('argument')),
        `code: ${result1.code}, stderr: ${result1.stderr.slice(0, 100)}`);

    // Test 2: CSV injection - baseUrl with comma in site slug
    console.log('\n[Test 2] CSV injection prevention (--site with comma):');
    cleanup();
    const result2 = await runCrawler(['--site', 'pro,help', '--max-requests', '1']);
    const csvFile = path.join(__dirname, 'crawl-log.csv');
    if (fs.existsSync(csvFile)) {
        const content = fs.readFileSync(csvFile, 'utf8');
        const lines = content.split('\n').filter(l => l && !l.startsWith('timestamp'));
        if (lines.length > 0) {
            const fields = lines[lines.length - 1].split(',');
            assert('CSV has exactly 4 fields (not broken by comma in URL)',
                fields.length === 4 || fields[1].startsWith('"'),
                `got ${fields.length} fields: ${lines[lines.length - 1].slice(0, 80)}`);
        }
    }

    // Test 3: Path traversal - slug with ../
    console.log('\n[Test 3] Path traversal prevention (--site ../evil):');
    cleanup();
    const result3 = await runCrawler(['--site', '../evil', '--max-requests', '0']);
    const evilStorageDir = path.join(__dirname, 'evil');
    assert('Does not create directory outside storage/ tree',
        !fs.existsSync(evilStorageDir),
        `evil storage created at: ${evilStorageDir}`);

    // Test 4: --site flag passed as another flag's value
    console.log('\n[Test 4] Flag validation (--site --fresh):');
    cleanup();
    const result4 = await runCrawler(['--site', '--fresh', '--max-requests', '0']);
    assert('Rejects flag as site name or shows clear error',
        result4.code !== 0 || result4.stderr.includes('Invalid') || result4.stderr.includes('Claris'),
        `code: ${result4.code}`);

    // Test 5: Filesystem write errors are caught and logged
    console.log('\n[Test 5] Filesystem error handling (read-only output dir):');
    cleanup();
    // Create read-only output dir (can't write files to it)
    const readOnlyDir = path.join(TEST_OUTPUT, 'readonly');
    fs.mkdirSync(readOnlyDir, { recursive: true });
    fs.chmodSync(readOnlyDir, 0o444);

    const result5 = await runCrawler([
        '--output-dir', readOnlyDir,
        '--max-requests', '1',
    ]);

    // Should either fail gracefully or log a clear error, not silently succeed
    const hasError = result5.code !== 0 || result5.stderr.includes('Failed') || result5.stderr.includes('Error');
    assert('Logs error when filesystem write fails (not silent)',
        hasError,
        `code: ${result5.code}, stderr: ${result5.stderr.slice(0, 100)}`);

    fs.chmodSync(readOnlyDir, 0o755);
    cleanup();

    // Test 6: --output-dir value validation (reject if missing)
    console.log('\n[Test 6] --output-dir value is required:');
    cleanup();
    const result6 = await runCrawler(['--output-dir']);
    assert('Errors when --output-dir has no value',
        result6.code !== 0,
        `code: ${result6.code}, should be non-zero`);

    console.log(`\n${'='.repeat(60)}`);
    console.log(`Results: ${passed} passed, ${failed} failed`);
    console.log(`${'='.repeat(60)}\n`);

    cleanup();
    process.exit(failed > 0 ? 1 : 0);
}

main().catch(e => {
    console.error('Test harness error:', e.message);
    cleanup();
    process.exit(1);
});
