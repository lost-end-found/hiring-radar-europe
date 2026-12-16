# Hiring Radar Europe — Design, Accessibility & Functionality Review

*Reviewed against the live static site (`node scripts/serve_site.mjs . --port 8092`) at desktop (`1280×900`, `1280×2600`) and mobile (`390×844`, `390×3200`) viewports, plus `docs/search.png` and `docs/assistant.png`.*

## What works well

- **Single source of truth between page UI and agents.** `App.page` (`script.js:77-280`) owns filtering, stats, company profiles, and shortlist persistence, and both the page controls and `site-actions.js` call the same methods. Changes made by the assistant stay in sync with the DOM.
- **Graceful progressive degradation.** The page loads 2,132 roles from `data/jobs.js` with zero build step and zero runtime dependencies; if the assistant fails to boot, `site.js:55-60` catches the error cleanly and leaves search, shortlist, and the company table usable.
- **Grounded agent & bridge separation.** `bridge/bridge-actions.js:66-75` strips visitor-specific state (`shortlist`, `searchForm`, `searchResultsShown`) before sharing public reads, and `tests/agentified.test.mjs` verifies grounding rules, focus safety, and call budgets.
- **Distinctive base brand palette.** Deep pine (`#123b2f`), emerald (`#1f7a5a`), mint (`#7de2b8`), and radar gold (`#ffd166` in `favicon.svg` and `.dot`) give the site a recognisable identity that stands apart from generic blue SaaS templates.
- **Thoughtful runtime CSS isolation.** `styles.css:52-137` already documents and guards several runtime styling collisions (consent cards, chat forms, confirmation dialogs).

---

## Findings (ranked by severity)

### High severity

1. **Mobile layout is severely broken with horizontal overflow and clipped text (`styles.css:45-48`, `styles.css:145`, `styles.css:40-43`).**
   - At `styles.css:145`, `.filters button { grid-column: 4; } .filters label.check { grid-column: 1; }` appears *after* the `@media (max-width: 760px)` rule (`styles.css:45-48`) that collapses `.filters` to `grid-template-columns: 1fr 1fr`. On a 390px phone screen, `grid-column: 4` forces two implicit extra grid tracks, overflowing the search form off the right edge.
   - `table.companies` (`styles.css:40-43`, `index.html:58-61`) has no responsive scroll wrapper or narrow-screen stacking, pushing the document width past 390px and clipping header copy, assistant settings, and search controls across the entire viewport (visible in `docs/review-neon/before-mobile.png` and `before-mobile-full.png`).

2. **First-time visitors land on a full-viewport "API key required" wall instead of the 2,132 open roles (`index.html:21-34`, `styles.css:78`, `script.js:82`, `script.js:323-337`).**
   - On desktop (`before-desktop.png`), the entire first 900px viewport is occupied by `#assistant` showing three dense paragraphs, a red `API key required` badge, a mostly empty 560px chat pane, and an expanded AI model settings panel below it.
   - Meanwhile, `#search` is buried ~1,100px below the fold *and starts completely blank* (`this.results = null` in `script.js:82`; `setupPage()` never executes an initial render of roles). Visitors who arrive to browse European tech hiring without an API key see an empty search card until they click Search.

3. **Disabled `Saved` buttons fail WCAG AA contrast (`2.11:1`) and trap users from unsaving in-place (`styles.css:31`, `script.js:329-332`).**
   - `button:disabled` sets white `#ffffff` text on `#9fb8ad` (`styles.css:31`), yielding a contrast ratio of **2.11:1** (WCAG 1.4.3 requires ≥ 4.5:1).
   - Once a role is saved, `btn.disabled = saved` (`script.js:331`) prevents un-saving it from the search list; the visitor must scroll past up to 50 results down to `#shortlist` to remove an accidental save.
   - Simultaneously, 50 identical solid-green `Save` buttons (`styles.css:30`, visible in `docs/search.png`) create a heavy green column that competes with the primary `Search` CTA and pulls visual weight away from job titles.

4. **Missing `<h1>`, weak landmark/form semantics, and duplicate accessible names on action buttons (`index.html:12-62`, `script.js:330-346`).**
   - `index.html` has **no `<h1>` element** anywhere on the page; `<header>` uses an `<a class="brand">` and `<p class="lead">`, then `<main>` jumps straight to `<h2>` (`index.html:22, 37, 51, 57, 65`).
   - Form `<label>` elements (`index.html:39-43`) rely on implicit wrapping without `for`/`id` attributes, and the search form is not wrapped in a `<search>` landmark.
   - Every `Save` button (`script.js:330`) and every `Remove` button (`script.js:344`) exposes only `"Save"` or `"Remove"` as its accessible name, giving screen-reader users up to 50 indistinguishable buttons (WCAG 4.1.2).
   - `<ol id="results">` and `<ol id="shortlist-items">` apply `list-style: none` (`styles.css:34`) without `role="list"`, which strips list semantics in Safari/VoiceOver.
   - `table.companies` (`index.html:58-61`) lacks `<caption>`, `scope="col"` on column headers, and `<th scope="row">` on company cells.

5. **Hard cap of 50 search results with no pagination, no sorting, and no filter reset (`script.js:7`, `script.js:156-167`, `script.js:212-220`, `index.html:38-45`).**
   - `showSearch` always truncates results to `MAX_RESULTS = 50` (`script.js:213`). Searching with broad filters (or browsing a company like SumUp with 287 roles) displays *"showing the newest 50"* with no way to view roles 51–2,132.
   - There is no sort selector (order is fixed to title-match then posted date), no **Clear filters** control (clearing a filtered query requires manually resetting 5 controls), and no visual summary of active filters — including `postedSince`, which `showSearch` silently strips from `this.filters` (`script.js:215-216`) even when the assistant applies a date filter.

6. **Input borders fail non-text contrast (`1.30:1`) and there is no custom `:focus-visible` indicator (`styles.css:29`, `styles.css:1-48`).**
   - Form inputs and selects use `border: 1px solid #dbe4e0` on `#ffffff` (`styles.css:29`), giving **1.30:1** contrast (WCAG 1.4.11 requires ≥ 3:1 for UI component boundaries).
   - No `:focus-visible` rule is defined anywhere in `styles.css`, leaving focus visibility inconsistent on the dark `#123b2f` header and interactive controls.

---

### Medium severity

7. **Job titles have no link affordance and open new tabs without notice (`styles.css:36-37`, `script.js:302`).**
   - `.job a` renders in plain body ink with `text-decoration: none` (`styles.css:36`), so visitors cannot tell at a glance that the job title is the direct link to the company's job board posting.
   - Links open with `target="_blank" rel="noopener"` (`script.js:302`) with no external-link icon or screen-reader indication, and without `noreferrer`.

8. **Dense middle-dot metadata soup and raw ISO dates hurt scanability (`script.js:295-305`, `docs/search.png`).**
   - Each row concatenates `Company · Location · Department · Remote · Posted 2026-12-11` into a single uniform grey string (`script.js:296-298`). Company name, location, team, remote badge, and date have identical visual weight, and dates appear as raw ISO strings instead of human-readable dates (unlike the formatted snapshot date in `script.js:22-27`).

9. **Keywords search ignores city/location and company names (`script.js:63-75`).**
   - Because there is no City filter (only Country), typing `"London"` or `"Berlin"` into Keywords returns zero results — `filterJobs` searches only `title` and `department` (`script.js:72`). Including `location` and company name in keyword matching (while preserving title-match priority via `inTitle`) prevents surprising zero-result dead ends.

10. **Shortlist is disconnected from Search, lacks count/utilities, and hides storage limitations (`index.html:50-54`, `script.js:253-259`, `script.js:339-347`).**
    - Because `#shortlist` sits far below a 50-item results list, clicking `Save` gives no visible view of the updated shortlist.
    - The heading shows no count (`0 / 30`), there is no way to copy shortlisted apply links or clear the list, two open tabs do not sync on `storage` events, and `script.js:256-258` silently swallows `localStorage` errors while `index.html:52` claims *"The list stays in this browser."*
    - Closed shortlisted roles render bare text directly inside `<li class="job">` (`script.js:346`) instead of matching `.job-main` structure.

11. **Companies table is static and disconnected from role search (`index.html:56-62`, `script.js:362-370`).**
    - Visitors reading the 36-company breakdown cannot sort by company name, sector, or open role count, cannot filter by sector, and cannot click a company to inspect its roles in `#search`.
    - Numeric volume differences (SumUp's 287 roles vs Duolingo's 1) are only represented as plain digits with no visual proportion cue.

12. **Assistant intro copy is repetitive and includes a misleading confirmation claim; status never updates after connecting a key (`index.html:23-25`, `site.js:47-53`).**
    - `index.html:24` states *"You confirm anything that cannot be undone before it happens"*, even though Hiring Radar has no irreversible actions (`site.js:23-25`).
    - When no key is configured, four separate elements repeat the same "add an API key" message (`#assistant-status`, `.ns-llmbadge`, the first chat bubble, and the open settings form).
    - `site.js:47-53` sets `#assistant-status` only once on boot; after a visitor saves a key in AI model settings, the status line remains stuck on *"Assistant needs your AI provider key"* until page reload.

13. **Site-wide bare element selectors leak into `#agent-app` (`styles.css:28-32`, `styles.css:83-108`).**
    - Bare `button`, `input[type="search"]`, and `select` rules force 25 lines of defensive undo overrides inside `#agent-app`. Scoping page control styles to page classes or `:not(#agent-app *)` avoids style collisions cleanly.

---

### Low severity

14. **Duplicate media query rule in `styles.css:138-144`.**
    - Line 144 duplicates `@media (max-width: 760px) { .assistant-panels { grid-template-columns: 1fr; } }` directly beneath lines 138–143.

15. **Hardcoded `px` font sizes instead of `rem` and no `prefers-reduced-motion` / `forced-colors` rules (`styles.css:18-44`).**
    - Using `rem` (and `max(1rem, 1em)` on form controls) respects user browser text-size preferences and avoids iOS Safari auto-zoom on inputs.

16. **No skip link or in-page jump navigation (`index.html:12-20`).**
    - Adding a skip-to-content link and compact masthead section links (`Roles`, `Shortlist`, `Companies`, `AI Assistant`) improves both keyboard ergonomics and discoverability of the assistant and company directory.

17. **No quick sample prompts visible outside the runtime's chat welcome (`index.html:21-34`, `agent-manifest.json:15-21`).**
    - Surfacing 3–4 real example questions from `agent-manifest.json` beside the assistant helps visitors immediately understand what the two agents can answer (even before connecting a key).

---

## Redesign Summary

The redesign addresses all High and Medium findings (plus Low findings 14–17) in plain HTML/CSS/JS with zero build step and zero new dependencies:

- **Information hierarchy & layout:** Deep-pine masthead (`<h1>`) with live telemetry (roles, companies, countries, remote count, snapshot date), skip link, and jump nav. Above the fold opens directly into an asymmetric 2-column desktop workspace: **Search open roles** (immediately populated on load) paired with a sticky **Your shortlist** rail so saves are visible immediately. **Ask Hiring Radar** sits right below as a framed instrument band (one click from the masthead nav), followed by the interactive **Companies** ledger and a flat colophon **About the data** section.
- **Visual design & contrast:** Refined pine/emerald/mineral palette where every text pair clears WCAG AA (6.4:1–17.1:1) and form borders clear WCAG 1.4.11 (4.08:1). Replaced the wall of 50 solid-green `Save` buttons with quiet outline `Save` / tinted `Saved` toggle buttons (`aria-pressed`), replaced middle-dot metadata soup with structured company, location, team, remote badge, and human-readable dates, and added explicit external-posting link cues.
- **Functionality:** Live initial results, incremental pagination (`Show 25 more roles`), sort selector (`Relevance / Newest`, `Newest first`, `Company A–Z`, `Title A–Z`), active filter chips (including `postedSince` when set by the assistant), one-click `Clear filters`, location+company keyword matching (keeping title-first ranking), shortlist count + copy links + clear + cross-tab `storage` sync + honest persistence note, sortable & sector-filterable Companies table with clickable companies and proportional volume bars, and live `#assistant-status` updates after connecting a key.
- **Mobile & accessibility:** Fixed the `grid-column: 4` mobile overflow bug, added `@container`-based responsive stacking + keyboard-scrollable region (`tabindex="0"`) for the Companies table, explicit `<label for>`, `<search>` landmark, unique button accessible names (`Save <title> at <company>`), `role="list"` on unstyled lists, `aria-sort` + invoker command (`commandfor`/`command="--sort"` with click fallback) on sortable headers, `:focus-visible` rings, `rem` typography, and `forced-colors` / `prefers-reduced-motion` support.

---

## Verification

### Automated tests (`node --test "tests/*.test.mjs"`)

```text
✔ network is valid, has no demo mode and keeps its grounding and partner rules (26.572459ms)
✔ agentTools are local-only page actions or shared bridge actions, with no TODO left (11.546167ms)
✔ a shared write lists exact callers, never "*" (0.491292ms)
✔ front agent reads page state through a website tool (27.37375ms)
ℹ Each model call sends 5817 characters of system prompt and 6432 of tool definitions.
✔ the write tool changes the state and refuses an unknown ID (20.732375ms)
✔ each irreversible action has its own dialog words (1.049292ms)
✔ the page has no template text left (1.802292ms)
✔ the consent card gets focus, and focus then returns to the chat (1.661667ms)
✔ a visitor typing in the page's form keeps focus when a consent card appears (0.240333ms)
✔ the chat asks for a key only when the site needs one from the visitor (0.260583ms)
✔ search filters by every field and puts title matches first (10.101166ms)
✔ search refuses unknown filters without guessing (1.775791ms)
✔ stats add up to the matching total (4.490208ms)
✔ company profile matches the company's count (41.724125ms)
✔ shortlist saves once, removes, and refuses unknown roles (12.414125ms)
✔ the bridge shares only public reads, open to every site, and never the shortlist (1.145375ms)
ℹ tests 16
ℹ suites 0
ℹ pass 16
ℹ fail 0
```

### Browser & viewport checks (headless Chromium via CDP)

- **Desktop (`1280×900`):** `scrollWidth === innerWidth === 1280` (zero horizontal overflow); 25 open roles rendered immediately on initial load; filtering `"data engineer"` + `United Kingdom` returns 15 matches with removable filter chips; saving/unsaving toggles `aria-pressed` and updates the sticky shortlist rail (`2 / 30` -> `1 / 30`); `Show more` expands 25 -> 50 rows; Companies table sorts A–Z (`Adyen` first) and filters by sector (`AI`: 8 rows).
- **Mobile (`390×844`):** `scrollWidth === innerWidth === 390` (zero horizontal overflow, fixing the prior `grid-column: 4` and table overflows); Companies table switches to `@container (width < 640px)` stacked layout cleanly.

### Before & after screenshots

- Before desktop: `docs/review-neon/before-desktop.png`, `docs/review-neon/before-desktop-full.png`
- Before mobile (`390px`): `docs/review-neon/before-mobile.png`, `docs/review-neon/before-mobile-full.png`
- After desktop: `docs/review-neon/after-desktop.png`, `docs/review-neon/after-desktop-active.png`, `docs/review-neon/after-desktop-assistant.png`, `docs/review-neon/after-desktop-companies.png`
- After mobile (`390px`): `docs/review-neon/after-mobile.png`, `docs/review-neon/after-mobile-companies.png`

