# Git Integration Feature: Plan Summary

## What It Does

Adds `--git-repo` flag to crawl Claris help sites and commit them to a git repository with automatic push to remote.

```bash
# Crawl all sites → init repo → commit → push
npm start -- --all --git-repo ~/backup/claris-help

# Crawl specific sites + keep files after commit
npm start -- --site pro-help,server-help --git-repo ~/claris-backup --git-keep-files
```

## Workflow

```
User runs: npm start -- --all --git-repo PATH

1. Crawl all selected sites to disk (existing behavior)
2. After crawl completes:
   - Check if PATH is a git repo (git rev-parse --git-dir)
   - If not: git init PATH
   - Stage files: git add output/*.txt output/*.html
   - Commit: git commit -m "Crawl: <metadata>"
   - If remote exists: git push origin master
   - If no --git-keep-files: rm -rf output/
3. Return status to user
```

## Key Design Decisions

| Decision | Rationale |
|----------|-----------|
| **Init new repo** (not clone) | Simpler; user controls repo location |
| **Push in MVP** | Users want "commit + push" as one operation |
| **Keep files by default** | Safe (users inspect before deleting); `--git-keep-files` is misleading |
| **One commit per crawl** | Simple history; each `npm start` = one snapshot |
| **No auto-user config** | Require `git config user.name/email` pre-set; safer than guessing |

**Possible change:** `--git-keep-files` naming is backwards. Would you prefer:
- Current: `--git-keep-files` (default=delete) — **confusing**
- Better: `--git-clean` (default=keep) — **clearer**

## Architecture

**New file: git-helper.js** (~150 lines)
```javascript
export async function initRepo(repoPath)
export async function stageCrawledFiles(repoPath, outputDir)
export async function commit(repoPath, message)
export async function push(repoPath, branch = 'master')
export async function hasRemote(repoPath)
```

**Modified: crawler.js**
- Add `--git-repo` flag recognition (line ~76)
- Add `handleGitIntegration()` function (after run() loop)
- Call git logic after all sites complete

**Error handling:**
- Invalid path → fail with clear message
- Permission denied → fail
- No remote → warn, commit-only
- Auth failure → fail, suggest manual push
- Dirty tree → fail, suggest user commit first

## Scope: MVP vs Full

### MVP (Phase 1) — 8-12 hours
- ✅ `--git-repo PATH` flag
- ✅ Git init + add + commit + push
- ✅ Remote detection & push
- ✅ Error handling (common cases)
- ✅ Tests (12-15 core tests)
- ✅ Docs

### Enhancements (Phase 2) — 5-6 hours
- `--git-keep-files` / `--git-clean` flag
- `--git-branch` flag
- Better error messages
- Dirty tree detection
- Lock file for concurrent safety

**Recommendation:** Do MVP only first, add enhancements later if needed.

## Open Questions (Need Your Input)

### 1. **File Cleanup Flag Name**
   - Current: `--git-keep-files` (flag means "keep"; default is delete)
   - Better: `--git-clean` (flag means "delete"; default is keep)
   - **Question:** Which is clearer?

### 2. **Default Branch**
   - Option A: Always use `master` (explicit, safe)
   - Option B: Auto-detect current branch in repo
   - **Question:** Preference?

### 3. **SSH vs HTTPS Auth**
   - Option A: Assume SSH keys (fail if unavailable)
   - Option B: Support HTTPS tokens (env var or .gitcredentials)
   - **Question:** Which for MVP?

### 4. **Commit Frequency**
   - Option A: One commit per `npm start` (all selected sites)
   - Option B: One commit per site (more granular)
   - **Question:** Which is more useful?

### 5. **Included Files**
   - Option A: Crawled files only (output/*.txt, output/*.html)
   - Option B: Also include crawl-log.csv for audit trail
   - **Question:** Include the log?

### 6. **File Cleanup Default**
   - Option A: Keep files by default (require `--git-clean` to delete)
   - Option B: Delete files by default (require `--git-keep-files` to preserve)
   - **Question:** Which is safer/more useful?

---

## Next Steps

Once you confirm answers (or approve defaults), I'll:
1. ✅ Write 15-18 comprehensive tests
2. ✅ Implement MVP (git-helper.js + integration)
3. ✅ Verify all tests pass + no regressions
4. ✅ Update docs
5. ✅ Commit + PR + Merge

**Timeline:** ~10-13 hours for full MVP implementation.

**Proceed?** Answer the 6 open questions (or approve defaults), and I'll start with tests.
