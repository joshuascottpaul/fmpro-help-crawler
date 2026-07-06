# Implementation Plan: --all Feature

## Overview
Add `--all` flag to crawl all available Claris help sites with interactive filtering and prompted configuration.

## Design

### Changes to `crawler.js`

#### 1. Add `--all` to flag detection (line ~70)
```javascript
const allSites = args.includes('--all');
```

#### 2. Add `--all` to KNOWN_FLAGS (line ~76)
```javascript
const KNOWN_FLAGS = new Set([..., '--all']);
```

#### 3. Add `--all` to help text (line ~13)
```
--all              Fetch all available Claris help sites and choose which to crawl
```

#### 4. Create site filtering logic in main() (new function)
```javascript
async function handleAllSites() {
    // Similar to --pick-site but uses all sites instead of user-filtered list
    // Same prompts: concurrency, HTML, fresh
    // Returns same sites array
}
```

#### 5. Update main() control flow
```javascript
if (pickSite) {
    // existing: --pick-site flow
} else if (allSites) {
    // new: --all flow (call handleAllSites())
} else if (siteArg) {
    // existing: --site flow
} else {
    // existing: default pro-help
}
```

### Flow Diagram

```
--all flag
  ↓
fetchSites() [existing]
  ↓
Display all 32 sites with numbers: 1. pro-help, 2. server-help, etc.
  ↓
Prompt: "Pick sites [e.g. 1, 3, 5-8]: "
  ↓
Validate input (validate selection, handling ranges)
  ↓
Prompt: "Concurrency [default 5]: "
Prompt: "Also save as HTML? [0=no, 1=yes, default 0]: "
Prompt: "Fresh crawl? [0=no, 1=yes, default 0]: "
  ↓
Generate cron command (show equivalent --site ... command)
  ↓
Crawl selected sites (same as --site)
```

## Implementation Steps

1. **Add flag recognition** (lines 70, 76, 13-23)
   - Add `--all` to args detection, KNOWN_FLAGS, help text

2. **Refactor site-filtering logic** (new function)
   - Extract common prompts from `--pick-site` into reusable function
   - Use for both `--pick-site` and `--all`
   - **Difference:** `--all` doesn't ask "Fresh crawl?" upfront; asks at end (after cron command)

3. **Update main() control flow**
   - Add `else if (allSites) { ... }` branch
   - Call shared filtering function

4. **Test incrementally**
   - Tests 1-2: Flag recognition + site discovery
   - Tests 3-7: Filtering logic
   - Tests 8-11: Prompts + cron generation
   - Tests 12-14: Actual crawl behavior

## Code Dependencies

- `fetchSites()` — already exists, reuse
- `parseSelection()` — already exists, reuse
- `prompt()` — already exists, reuse
- `run()` — already exists, reuse

## Trade-offs & Decisions

| Decision | Reasoning |
|----------|-----------|
| Use existing `fetchSites()` | Already handles JS rendering; no need to duplicate |
| Reuse prompt/selection logic | DRY; consolidates filtering UI |
| Sequential crawl (not parallel yet) | Simpler, matches current design; parallel is P2 feature |
| Same cron command format as --pick-site | Consistency; users already know the pattern |

## Risk Areas

1. **Network failure during site discovery**
   - Mitigated: `fetchSites()` has error handling (added in bug-fix PR)
   - Action: Test with slow/unreliable network

2. **Many prompts (concurrency, HTML, fresh)**
   - Not ideal UX but matches `--pick-site` pattern
   - Action: Consider config file (`~/.fmpro-crawler.json`) in future

3. **Logging with many sites**
   - Each crawl appends to `crawl-log.csv`
   - Current design: fine, each site has its own row
   - Action: Verify log format is readable with 32 sites

## Acceptance Criteria

- [ ] `node crawler.js --all` shows all 32 sites
- [ ] User can select subset (1,3,5-8)
- [ ] Invalid input is rejected with re-prompt
- [ ] Prompts ask for concurrency, HTML, fresh, confirmation
- [ ] Cron command is shown and can be copy-pasted
- [ ] Selected sites are crawled with proper storage isolation
- [ ] crawl-log.csv contains all site crawls
- [ ] All tests pass (14/14)
- [ ] No regressions: existing `npm test` still passes

## Design Decisions (Adopted)

1. **Parallel sites:** Sequential in MVP; design for future `--max-concurrent-sites N`
   - Rationale: MVP simplicity, forward-compatible architecture
   - Future: add `--max-concurrent-sites N` flag for power users

2. **Interactive vs Batch:** Non-interactive if `--concurrency`, `--html`, or `--fresh` flags provided
   - If no flags: always prompt (safe default)
   - If any flag: skip prompts, use defaults + provided flags
   - Rationale: Automation-friendly + safe for interactive use
   - Example: `npm start -- --all --concurrency 5` (non-interactive, uses cron-friendly command)

3. **Filter UI:** Numeric selection (1, 3, 5-8) — matches `--pick-site`
   - Site display: "1. FileMaker Pro Help (pro-help)" for discoverability
   - Rationale: Fast to type, ranges work, familiar pattern
   - Cron command shows slugs for re-runs: `--site pro-help,server-help`

---

**Ready to implement?** Proceed with step-by-step code changes, testing each step.
