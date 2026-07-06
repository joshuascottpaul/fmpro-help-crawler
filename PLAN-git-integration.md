# Implementation Plan: Git Integration (`--git-repo`)

## Overview
Add `--git-repo` flag to commit crawled files to a git repository and push to remote.

```bash
# Init new repo, crawl, commit, push
npm start -- --all --git-repo ~/backup/claris-help

# Non-interactive crawl + git
npm start -- --site pro-help,server-help --git-repo ~/backup/claris-help --concurrency 5
```

## Design

### Workflow
```
1. Crawl files to disk
2. After all sites complete:
   a. Check if --git-repo exists
   b. If not: git init
   c. Stage crawled files (git add .)
   d. Commit with metadata
   e. Push to remote (if config present)
   f. Clean up local files (optional, default: keep)
3. Return to user with success/failure status
```

### New Flags
```
--git-repo PATH          Path to git repo (local or remote URL)
--git-keep-files         Keep crawled files after commit (default: delete)
--git-branch BRANCH      Target branch for push (default: master)
```

### Architecture Changes

**New module: `git-helper.js`**
```javascript
// Helper functions for git operations
- async initRepo(repoPath)
- async hasRemote(repoPath)
- async getRemoteUrl(repoPath)
- async stageCrawledFiles(repoPath, outputDir)
- async commit(repoPath, message)
- async push(repoPath, branch, remote)
- async configureUser(repoPath, name, email)
```

**Modified: `crawler.js`**
```javascript
// New after run() completes all sites:
if (gitRepo) {
    await handleGitIntegration(gitRepo, gitBranch, keepFiles)
}

async function handleGitIntegration(gitRepo, branch, keepFiles) {
    // 1. Init or validate repo
    // 2. Detect if remote configured
    // 3. Get git user config (or use defaults)
    // 4. Stage crawled files from OUTPUT_DIR
    // 5. Create commit with metadata
    // 6. Push if remote exists
    // 7. Clean up local files (unless --git-keep-files)
}
```

### Commit Message Format
```
Crawl: <timestamp> | <sites> | <pages> pages | <duration>s

Crawled:
- pro-help: 342 pages
- server-help: 156 pages
- connect-help: 89 pages

Total: 587 pages in 1247.3s (20m 47s)

Timestamp: 2026-07-06T13:42:00.000Z
Branch: master
```

## Implementation Steps

### Phase 1: MVP (Local repo init + commit)

1. **Add flag recognition** (crawler.js, line ~76)
   - `--git-repo` (required value)
   - `--git-keep-files` (optional flag)
   - Validate flag syntax

2. **Create git-helper.js** (~150 lines)
   - `initRepo(path)` — git init if not exists
   - `stageCrawledFiles(repoPath, outputDir)` — git add *.txt, *.html
   - `commit(repoPath, message)` — git commit
   - Error handling for each operation

3. **Add post-crawl git logic** (crawler.js, after `run()` loop)
   - Call `handleGitIntegration()`
   - Catch and report git errors without crashing
   - Optionally clean up files

4. **Test** 
   - Git init on non-existent path
   - Git add/commit success
   - Error handling (invalid path, permission denied)

### Phase 2: Push to Remote

1. **Add remote detection**
   - Check if repo has `origin` remote
   - Use git config to get remote URL
   - Warn if no remote configured

2. **Add --git-branch flag** (default: master)

3. **Implement push**
   - Call `git push origin <branch>`
   - Handle auth failures gracefully
   - Require SSH keys or HTTPS credentials pre-configured

4. **Test**
   - Push to real remote (with test repo)
   - Handle auth failures

### Phase 3: Future Enhancements

- Auto-configure user.name/user.email from env or prompt
- Support cloning existing repo (not just init)
- Handle merge conflicts (abort, or auto-merge strategy)
- Compress crawled files before committing (optional --git-compress)

## Technical Details

### Git Operations
```bash
# Check if directory is a git repo
git rev-parse --git-dir

# Init if not exists
git init

# Stage all files
git add .

# Commit with message
git commit -m "..."

# Check for remote
git remote -v

# Push
git push origin master
```

### Error Handling
```javascript
// If repo path is invalid
→ Error: Invalid path (not a directory, permission denied)
→ Action: Fail gracefully, suggest --git-repo PATH

// If commit fails
→ Error: Nothing to commit (no files changed)
→ Action: Warn, but don't fail (crawl succeeded, git is optional)

// If push fails (no remote)
→ Warn: No remote configured, commit only
→ Hint: git remote add origin <url>

// If push fails (auth)
→ Error: Permission denied (check SSH key or credentials)
→ Action: Fail, suggest user run git push manually
```

### File Cleanup
```javascript
// After successful commit + push (or commit-only)
if (!keepFiles) {
    fs.rmSync(OUTPUT_DIR, { recursive: true, force: true });
    console.log(`Cleaned up ${OUTPUT_DIR}`);
}
```

## Design Decisions

| Decision | Reasoning |
|----------|-----------|
| **Local init, not clone** | Simpler (no need to clone existing repos); user controls repo location |
| **Push in Phase 1** | Users want "commit + push" as one operation; MVP isn't useful without pushing |
| **Keep files by default** | Users can inspect before deleting; opt-in cleanup is safer |
| **One commit per crawl** | Simpler history; each crawl = one snapshot |
| **CSV-escape commit msg** | Avoid line-break injection in commit messages |
| **No auto-user-config** | Require git user.name/email pre-configured; safer than guessing |

## Risk Areas

1. **Dirty working tree**
   - Problem: Repo has uncommitted changes; git add . adds them too
   - Mitigation: Warn user if git status shows changes; require --force to proceed

2. **SSH key missing**
   - Problem: Push fails silently or prompts for password interactively
   - Mitigation: Check for SSH key first; suggest `ssh-add` if missing

3. **Remote branch diverged**
   - Problem: Push fails if local behind remote
   - Mitigation: Detect with `git fetch` first; fail with clear error

4. **Large crawls + disk space**
   - Problem: Committing 1GB+ of files bloats .git repo
   - Mitigation: Document git LFS option; warn if crawled files exceed 500MB

5. **Multiple concurrent crawls**
   - Problem: Two crawls push to same repo at same time
   - Mitigation: Detect via lock file or git lock; serialize or fail gracefully

## Acceptance Criteria

- [ ] `--git-repo` flag recognized and validated
- [ ] Creates new repo if path doesn't exist
- [ ] Stages crawled files (*.txt, *.html) only (not node_modules, storage, etc.)
- [ ] Commits with proper metadata message
- [ ] Detects and uses existing remote; warns if no remote
- [ ] Pushes to remote successfully
- [ ] Handles errors gracefully (invalid path, auth failure, dirty tree)
- [ ] Optional `--git-keep-files` prevents cleanup
- [ ] `--git-branch` allows targeting non-master branches
- [ ] Works with --all and --site flags
- [ ] All tests pass (new + existing)
- [ ] No regressions
- [ ] Documentation updated (README + CLAUDE.md)

## Open Questions for Joshua

1. **Default branch:** Should we always use `master`, or detect current branch?
   - Current plan: `--git-branch master` (explicit, safe)
   - Alternative: `git symbolic-ref --short HEAD` (follow repo's default)

2. **SSH vs HTTPS:** Any preference for auth method?
   - Current plan: Assume SSH keys configured; fail if unavailable
   - Alternative: Support HTTPS tokens (env var, .gitcredentials)

3. **Commit frequency:** One commit per crawl (current) or one per site?
   - Current plan: One commit per `npm start` invocation (all sites = one commit)
   - Alternative: Per-site commits (more granular history)

4. **File scope:** Include only .txt/.html, or also crawl-log.csv, storage metadata?
   - Current plan: Crawled files only (output/*.txt, output/*.html)
   - Alternative: Include crawl-log.csv for audit trail

5. **Cleanup safety:** Delete local files after push (aggressive), or keep by default?
   - Current plan: Keep by default (`--git-keep-files` is the flag name, but default is to keep)
   - Alternative: Delete by default (`--git-keep-files` to preserve)

---

**Ready for feedback on design & decisions?** Or proceed straight to writing tests?
