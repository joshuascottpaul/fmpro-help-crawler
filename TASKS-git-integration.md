# Task List: Git Integration Feature

## Phase 1: MVP (Local Init + Commit + Push)

### P1: Foundation Tasks (Must Do)

| Task | Effort | Dependencies | Notes |
|------|--------|--------------|-------|
| Add `--git-repo` flag recognition | 0.5h | — | Validate path argument, add to KNOWN_FLAGS |
| Create git-helper.js module | 2-3h | — | initRepo, stageCrawledFiles, commit, push functions |
| Implement post-crawl git integration | 1-2h | git-helper.js | handleGitIntegration() function in crawler.js |
| Write git integration tests | 2-3h | git-helper.js | Test init, commit, push, error handling |
| Test end-to-end with real repo | 1h | All above | Crawl 1-2 sites to actual git repo |
| Update README | 0.5h | All above | Document --git-repo flag & examples |
| Update CLAUDE.md | 0.5h | README | Document behavior & limitations |

**Subtotal: 8-12 hours**

### P2: Enhancements (Should Do)

| Task | Effort | Dependencies | Notes |
|------|--------|--------------|-------|
| Add `--git-keep-files` flag | 0.5h | P1 complete | Don't delete files after push |
| Add `--git-branch` flag | 0.5h | P1 complete | Target non-master branches |
| Remote detection + warning | 1h | P1 complete | Warn if no remote; suggest git remote add |
| Better error messages | 1h | P1 complete | SSH auth failures, dirty trees, invalid paths |
| Dirty tree detection | 1h | P1 complete | Warn if repo has uncommitted changes |
| Lock file to prevent concurrent pushes | 1h | P1 complete | Serialize writes to same repo |

**Subtotal: 5-6 hours**

### P3: Polish (Nice to Have)

| Task | Effort | Dependencies | Notes |
|------|--------|--------------|-------|
| Auto-detect git user.name/email | 1h | P1 complete | Or prompt user |
| File size warnings (>500MB) | 0.5h | P1 complete | Warn about git LFS |
| Compress large crawls | 2h | P1 complete | Optional tar.gz before commit |

**Subtotal: 3.5 hours**

---

## Effort Summary

| Phase | Effort | Priority |
|-------|--------|----------|
| **P1: MVP** | 8-12h | MUST DO |
| **P2: Enhancements** | 5-6h | SHOULD DO |
| **P3: Polish** | 3.5h | NICE TO HAVE |
| **Total MVP** | 8-12h | **Realistic for one session** |
| **Total with P2** | 13-18h | **Two sessions** |

---

## Recommended Scope for First Pass

**Go with P1 only** (MVP):
- ✅ Local git init
- ✅ Stage & commit crawled files
- ✅ Push to remote
- ✅ Error handling for common cases
- ✅ Tests + docs

**Skip for later:**
- --git-keep-files (can add quickly if needed)
- --git-branch (default to master)
- Dirty tree detection (warn in error message)
- Lock file (assume single user for now)

This keeps the first pass focused and unblocks the workflow. Enhancements are cheap to add once MVP is solid.

---

## Test Coverage Goals

**test-git-integration.js (18-20 tests)**

Core tests (P1):
1. Flag recognition (`--git-repo`)
2. Path validation (exists/not exists, writable)
3. Git init on new path
4. Git add crawled files (.txt, .html only)
5. Git commit with proper message
6. Remote detection
7. Git push to remote
8. Error: invalid path
9. Error: permission denied
10. Error: no remote (warn, don't fail)
11. Error: auth failure (SSH)
12. End-to-end: crawl → commit → push
13. Works with --all (multiple sites)
14. Works with --site (specific sites)
15. Handles dirty tree gracefully

Enhanced tests (P2):
16. `--git-keep-files` prevents cleanup
17. `--git-branch` targets specific branch
18. Lock file prevents concurrent writes

---

## Timeline

**Realistic scenario:**
- **Step 1: Review + plan** (done) — 1h
- **Step 2: Write tests** — 2-3h
- **Step 3: Implement MVP** — 5-7h
- **Step 4: Verify + docs** — 1-2h
- **Total MVP time** — 9-13h

**Best approach:** Do P1 in one focused session, then P2 in a follow-up once MVP is stable.
