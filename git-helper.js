'use strict';
const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

function runGit(cmd, repoPath = '.') {
    try {
        return execSync(cmd, { cwd: repoPath, encoding: 'utf8', stdio: 'pipe' });
    } catch (e) {
        const err = new Error(e.message);
        err.code = e.status;
        err.stderr = e.stderr || '';
        throw err;
    }
}

async function initRepo(repoPath) {
    if (!fs.existsSync(repoPath)) {
        fs.mkdirSync(repoPath, { recursive: true });
    }

    const gitDir = path.join(repoPath, '.git');
    if (!fs.existsSync(gitDir)) {
        runGit(`git init`, repoPath);
        console.log(`Initialized git repo at ${repoPath}`);
    } else {
        console.log(`Using existing git repo at ${repoPath}`);
    }
}

async function stageCrawledFiles(repoPath, outputDir, logFile) {
    if (!fs.existsSync(outputDir)) {
        console.log(`Warning: output directory ${outputDir} doesn't exist, nothing to stage`);
        return;
    }

    // Copy crawled files into the repo if they're outside it
    const repoAbsolute = path.resolve(repoPath);
    const outputAbsolute = path.resolve(outputDir);

    if (!outputAbsolute.startsWith(repoAbsolute)) {
        // Output dir is outside repo, copy it into repo
        const repoOutputDir = path.join(repoPath, 'output');
        console.log(`Copying crawled files into repo...`);

        // Remove existing output dir if present
        if (fs.existsSync(repoOutputDir)) {
            fs.rmSync(repoOutputDir, { recursive: true, force: true });
        }

        // Copy entire output directory
        fs.cpSync(outputAbsolute, repoOutputDir, { recursive: true });
        console.log(`Copied crawled files to repo`);
    }

    // Copy crawl-log.csv into repo if provided
    if (logFile && fs.existsSync(logFile)) {
        const repoLogFile = path.join(repoPath, 'crawl-log.csv');
        fs.cpSync(logFile, repoLogFile, { force: true });
    }

    // Now stage the files that are in the repo
    runGit(`git add output/`, repoPath);
    console.log(`Staged crawled files`);

    // Also stage crawl-log.csv if it exists in repo
    const repoLogFile = path.join(repoPath, 'crawl-log.csv');
    if (fs.existsSync(repoLogFile)) {
        runGit(`git add crawl-log.csv`, repoPath);
    }
}

async function commit(repoPath, message) {
    try {
        // Check if there are changes to commit
        const status = runGit(`git status --porcelain`, repoPath);
        if (!status.trim()) {
            console.log(`No changes to commit`);
            return false;
        }

        runGit(`git commit -m "${message.replace(/"/g, '\\"')}"`, repoPath);
        console.log(`Committed with message: ${message.slice(0, 50)}...`);
        return true;
    } catch (e) {
        if (e.stderr && e.stderr.includes('nothing to commit')) {
            console.log(`No changes to commit`);
            return false;
        }
        throw e;
    }
}

async function hasRemote(repoPath) {
    try {
        const remotes = runGit(`git remote -v`, repoPath);
        return remotes.trim().length > 0;
    } catch {
        return false;
    }
}

async function getRemoteUrl(repoPath) {
    try {
        return runGit(`git config --get remote.origin.url`, repoPath).trim();
    } catch {
        return null;
    }
}

async function push(repoPath, branch = 'master') {
    const remoteUrl = await getRemoteUrl(repoPath);

    if (!remoteUrl) {
        console.log(`⚠ No remote configured. Commit complete but not pushed.`);
        console.log(`  To push later: git -C ${repoPath} push origin ${branch}`);
        return false;
    }

    try {
        // Use gh repo create --push if this is a GitHub URL
        if (remoteUrl.includes('github.com')) {
            // Extract owner/repo from URL
            const match = remoteUrl.match(/github\.com[:/]([^/]+)\/([^/.]+)/);
            if (match) {
                const [, owner, repo] = match;
                console.log(`Pushing to GitHub (${owner}/${repo})...`);

                // The repo should already exist, so just do a git push
                try {
                    runGit(`git push origin ${branch}`, repoPath);
                    console.log(`Pushed to origin/${branch}`);
                    return true;
                } catch (e) {
                    // If push fails because repo doesn't exist, create it with gh
                    if (e.message && e.message.includes('not found')) {
                        console.log(`Creating GitHub repo (${owner}/${repo})...`);
                        try {
                            execSync(`gh repo create ${owner}/${repo} --source=. --remote=origin --push`, {
                                cwd: repoPath,
                                stdio: 'pipe',
                                encoding: 'utf8'
                            });
                            console.log(`Created and pushed to GitHub`);
                            return true;
                        } catch (ghErr) {
                            throw new Error(`Failed to create GitHub repo: ${ghErr.message}`);
                        }
                    }
                    throw e;
                }
            }
        } else {
            // Non-GitHub remote, just do a git push
            runGit(`git push origin ${branch}`, repoPath);
            console.log(`Pushed to ${remoteUrl}/${branch}`);
            return true;
        }
    } catch (e) {
        console.error(`Push failed: ${e.message}`);
        console.log(`  To retry: git -C ${repoPath} push origin ${branch}`);
        throw e;
    }
}

module.exports = {
    initRepo,
    stageCrawledFiles,
    commit,
    hasRemote,
    getRemoteUrl,
    push,
};
