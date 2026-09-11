# FanterFootbah Treasurer Room — GPT-6 Astra Handoff

## Start the new task with this prompt

> Continue development of the FanterFootbah Treasurer Room in `/Users/devin/Documents/ChatGPT/FantasyFootballSite`. Read `HANDOFF_GPT6_ASTRA.md` completely before changing anything, then inspect the current working tree and the files relevant to my next request. Treat the “Current product requirements” and “Latest architectural decision” sections as authoritative over older history. Make reasonable assumptions, implement requested changes through completion, run proportionate checks, commit to `main`, push to `origin`, and verify the GitHub Pages deployment unless I explicitly ask for local-only work. Preserve unrelated user changes and do not resurrect real-name UI or visible source links.

## Project identity

- Product: **FanterFootbah Treasurer Room**, a public fantasy-football treasurer dashboard.
- Workspace: `/Users/devin/Documents/ChatGPT/FantasyFootballSite`
- Repository: `https://github.com/dev1niscool/fanterfootbah-treasurer.git`
- Production: `https://dev1niscool.github.io/fanterfootbah-treasurer/`
- Default branch: `main`
- Current reviewed HEAD: `62f0e49` (`Restore direct live stat refreshes`)
- Working tree at handoff creation: clean before adding this handoff file.
- Hosting: GitHub Pages via `.github/workflows/pages.yml`.
- Framework: none. This is a static HTML/CSS/JavaScript site using ES modules.

## Current product requirements

These are the accumulated user requirements. Preserve them unless the user explicitly changes them.

1. The public interface must identify people only by **ESPN team name**. Do not render manager/owner real names or team abbreviations.
2. Do not show clickable or visible links to ESPN or Google Sheets in the frontend.
3. Source URLs and personal data may be exposed in client-side code/network traffic. The user explicitly accepted this on August 25, 2026 because live updates matter more than hiding implementation details.
4. The first screen is a lightweight team-selection gate. The user chooses a team, then enters the dashboard. No password or actual authentication is involved.
5. Team selection is stored locally under `fanterfootbah-team`.
6. The visible tabs are Overview, Teams, Waivers, Schedule, Playoffs, Pot Split, and My Locker.
7. The UI should remain compact, polished, and mobile-friendly. Charts, tables, and brackets must not require horizontal swiping on phones.
8. The Overview is competition-first:
   - Earnings leaderboard near the top.
   - Fun competitive stats before “League at a glance.”
   - No duplicate “earnings race” chart.
   - Avoid filler copy and overly large hero/banner blocks.
9. Earnings exclude the $30 buy-in by default, so everyone starts at $0 rather than −$30.
10. A small floating checkbox at the bottom-left can include the buy-in in all earnings displays. Keep it compact on desktop and mobile.
11. Schedule results, team names, scores, logos, standings, and transaction activity defer to ESPN.
12. Treasurer/payment facts defer to Google Sheets, including buy-ins, prizes, and whether a weekly-match payout has been sent.
13. Schedule cards show whether the treasurer paid the winner for that matchup.
14. The Pot Split tab uses animated visuals and arrows, not division symbols. It explains:
    - $480 total pot.
    - $270 playoff pool divided among first, second, and third.
    - $210 regular-season pool.
    - 14 weeks × 8 winners per week.
    - Exact share of $1.875 per win, paid in cash by alternating $1.88 and $1.87 weeks so the pool totals exactly $210.
15. My Locker shows the already-selected team’s record, points, money, payout status, seed, and recent/upcoming games. Do not restore the old empty-state block or copy telling the user to choose a name.
16. Use ESPN team profile images/logos, with generated initials from the team name as the failure fallback.
17. Waivers tab:
    - Current leaderboard counts both processed waivers and free-agent additions.
    - Show a bottom-three “shame” section.
    - If everyone has zero activity, do not shame arbitrary teams.
    - Include an expandable 2025 waiver + free-agent archive and its bottom three.
18. The site must update live while open. Do not replace this with scheduled GitHub Actions data refreshes unless the user explicitly reverses the latest decision.

## Latest architectural decision: direct live refresh

The most recent user decision replaced scheduled backend refreshes with direct browser polling.

- `site/app.js` imports `loadGoogleSheetData` from `site/data-source.js`.
- Initial load tries both live sources. If that fails, it loads `site/data/league.json` as a fallback.
- While visible, the page polls every **30 seconds** (`UPDATE_CHECK_INTERVAL_MS = 30_000`).
- Returning to the tab triggers an immediate update check.
- When the source signature changes, the app replaces in-memory data and rerenders without a full-page reload.
- During an in-page team rename, the selected team is remapped by `espnTeamId` and the new team name is saved to local storage.
- GitHub Actions deploys only on pushes to `main` or manual dispatch. It does not fetch league stats on a schedule.
- `site/data-source.js` is intentionally included in the public Pages artifact.
- The visible UI remains team-name-only even though source identifiers and Google’s raw response are accessible to a visitor who inspects network traffic.

## Source authority and URLs

### Google Sheets

- Sheet ID: `1NtRDgw3Jzo5HtB4zU-lnx5niiFDKfPLJww4ToEjqsHg`
- Editing URL: `https://docs.google.com/spreadsheets/d/1NtRDgw3Jzo5HtB4zU-lnx5niiFDKfPLJww4ToEjqsHg/edit?usp=sharing`
- Authoritative for money and treasurer actions, not current team names or game outcomes.
- Read through Google Visualization JSONP because it works from a static GitHub Pages origin without credentials.
- Queried tabs/ranges:
  - `League Setup!A1:F200`
  - `Buy-Ins!A1:H200`
  - `Regular Season!A1:N200`
  - `Playoffs!A1:N200`
- Manager names exist in the sheet. `parseGoogleSheetData` uses the manager cell only to detect the end of the setup table, then discards it.
- Buy-in and schedule notes are parsed internally but stripped by `mergeEspnData` before public data is returned.

### ESPN

- League ID: `635040019`
- Season: `2026`
- League URL: `https://fantasy.espn.com/football/league?leagueId=635040019&seasonId=2026`
- Members URL: `https://fantasy.espn.com/football/tools/leaguemembers?leagueId=635040019`
- Schedule URL: `https://fantasy.espn.com/football/league/schedule?leagueId=635040019`
- API endpoint and filter are exported from `site/data-source.js`.
- Views: `mTeam`, `mMatchup`, `mStandings`, `mSettings`, and `mTransactions2`.
- Transaction filter includes `WAIVER` and `FREEAGENT`, limit 1000, newest process date first.
- ESPN is authoritative for live team names, logos, schedule, scores, results, records, playoff seed, and acquisition activity.
- A 15-second timeout protects the ESPN request.

## Data mapping and calculations

### Team identity

- ESPN team IDs 1–16 are the stable canonical identities.
- Google team and buy-in rows are assigned `slotId` values in row order, starting at 1.
- `canonicalTeamMap` currently assumes Google’s team order matches ESPN IDs 1–16. This is a fragile but intentional mapping because manager names were removed from the public data model.
- Current ESPN names override fallback and spreadsheet team names.
- `ESPN_TEAM_FALLBACK` is used only when the live ESPN request fails.
- The final public `teams` and `summary` arrays strip `oldTeam` and `abbreviation`.
- Real-name `owner` fields and source-link metadata are not emitted.

### Schedule and payouts

- Live ESPN schedule rows are limited to regular-season weeks 1–14 and sorted by matchup period then ESPN match ID.
- Each week’s games are numbered in that sorted order.
- Google payout status is matched to ESPN games by `week:game`.
- This assumes the spreadsheet game order matches sorted ESPN game order. Treat any payout mismatch as a mapping problem before changing displayed data.
- An ESPN winner earns $1.88 in odd-numbered weeks and $1.87 in even-numbered weeks.
- A payout is considered paid only if a winner exists and the corresponding Google row is checked.
- Ties are represented and excluded from win earnings.

### Summary fields

Each team summary combines identity, record, finance, and activity fields. Important fields include:

- `team`, `espnTeamId`, `active`, `logo`, `logoType`
- `pointsFor`, `pointsAgainst`, `espnWins`, `espnLosses`, `espnTies`, `playoffSeed`
- `waiverClaims`, `freeAgentAdds`, `wireAdds`
- `buyInDue`, `buyInPaid`, `buyInCollected`, `buyInOutstanding`
- `gamesPlayed`, `regularWins`, `regularLosses`, `regularTies`
- `regularSeasonEarnings`, `finalPlace`, `playoffPrize`, `totalEarnings`
- `winningsPaid`, `outstandingWinnings`, `netAfterBuyIn`

### Public data shape

The top-level merged object contains:

- `meta`
- `season`
- `finances`
- `teams`
- `waivers`
- `history.wireAdds[2025]`
- `buyIns`
- `schedule`
- `playoffs.games`
- `playoffs.placements`
- `summary`

The current schema version is 5.

## UI implementation map

### `site/index.html`

- Semantic shell and all seven tab panels.
- Team-selection modal/gate at the start.
- Compact header with sync state and team-switch button.
- Quick personalized strip.
- Static containers populated by `app.js`.
- Floating buy-in checkbox and toast live region.
- No visible ESPN or Google Sheets anchors.

### `site/app.js`

- Owns all client state and rendering.
- `setTab`/`setupTabs`: hash-based tabs plus keyboard navigation.
- `renderSync`: live/fallback state and 30-second refresh copy.
- `renderQuickStrip`: selected-team greeting and headline stats.
- `renderOverview`: earnings leaderboard, competitive stats, league metrics.
- `renderTeamCards`: team search and cards.
- `renderWaivers`/`renderHistoricalWaivers`: current and 2025 wire activity.
- `renderSchedule`/`renderScheduleWeek`: week selection, scores, winners, payout state.
- `renderPlayoffs`: three-column desktop bracket and prize podium.
- `renderPotSplit`: donut, prize bars, waterfall arrows, animations.
- `renderLockerForTeam`: selected-team profile, money trail, and games.
- `setActiveTeam`/`setupTeamExperience`: local team selection.
- `init`: live-first boot with committed snapshot fallback.
- `startUpdateChecks`: 30-second polling and in-place refresh.
- Dynamic text that enters `innerHTML` is generally passed through `escapeHtml`; preserve that discipline for any new sheet/ESPN strings.

### `site/data-source.js`

- Contains all live-source URLs, parsing, merge logic, sanitization, and signature generation.
- Google tables load concurrently through short-lived JSONP script tags.
- ESPN loads concurrently with all four Google tables.
- Google signatures use the Visualization API `sig` when present, otherwise an FNV-style `stableHash` of rows.
- ESPN signature hashes teams, schedule, and transactions.
- A source change therefore triggers a complete rerender.

### `site/styles.css`

- About 3,458 lines of custom CSS; no CSS framework.
- Palette: cream/paper backgrounds, forest green, mint, gold, orange/red accents.
- Typography: system sans with Georgia for display moments.
- Responsive breakpoints: 1060px, 820px, 560px, and 380px.
- At phone width, the tab rail becomes a three-column wrapped grid, leaderboard columns are reduced, bracket/waterfall become single-column, and horizontal overflow is explicitly avoided.
- `prefers-reduced-motion` is honored.
- The compact dashboard redesign begins around the comment `/* Compact 2026 dashboard */` and overrides many earlier rules.
- There is substantial dead/duplicated legacy CSS for a removed hero, scoreboard, dashboard grid, payout panel, locker empty state, icon links, and similar prior layouts. It works because later rules win, but it is technical debt. Do not broadly rewrite it during an unrelated feature request.

### `site/data/league.json`

- Committed emergency fallback snapshot.
- Schema version 5.
- Last committed sync at review time: `2026-08-24T18:44:14.408Z`.
- It is stale relative to the live sources and should not be treated as current league state.
- It intentionally contains no `owner` or `abbreviation` keys and no source links.

## Supporting scripts and deployment

### `scripts/validate-google-source.mjs`

- Fetches the four Google ranges and ESPN from Node.
- Parses and merges them using `site/data-source.js`.
- Checks team count, buy-ins, 112 matchups, three placements, logos, wire totals, schedule source, payout-pool math, and the sanitized public schema.
- `--write` refreshes `site/data/league.json`.
- This is the intended snapshot refresh path.

### `scripts/refresh-data.mjs`

- Legacy OneDrive/Excel downloader and parser using Playwright + `xlsx`.
- It still targets the old OneDrive share, emits schema version 1, includes `owner`, `notes`, and `sourceUrl`, and does not merge ESPN.
- Running `pnpm run refresh-data` or `pnpm run refresh-data:local` can overwrite the current snapshot with an obsolete, privacy-regressing schema.
- Treat this script and those two package scripts as legacy. Prefer removing or clearly disabling them in a future maintenance change, but do not do so unless it is in scope.

### `.github/workflows/pages.yml`

- Triggered by push to `main` or manual dispatch only.
- Uploads the entire `site` directory and deploys it with official GitHub Pages actions.
- `data-source.js` is publicly served by design.
- There is no build or scheduled data-refresh step.

### Dependencies

- Package manager declared as `pnpm@11.19.0`.
- Direct dependencies are Playwright and `xlsx`, used only by the legacy OneDrive path.
- Lockfile currently resolves Playwright 1.62.1 and `xlsx` 0.18.5.
- The production site itself has no runtime package dependencies or build step.

## Current live state observed on September 11, 2026

This is diagnostic context, not a fixture. Re-fetch before relying on it.

- Live merge succeeds with 16 ESPN teams and 112 regular-season matchups.
- ESPN team ID 1 is now named **Olave Rodrigo**, replacing the old fallback/name assertion `Bobsondinho's Revenge`.
- Team ID 7 remains **Futbol Experts**.
- Live acquisition totals: 4 waiver claims + 17 free-agent adds = 21 total adds.
- Google reports all 16 buy-ins paid, $480 collected, and $0 outstanding.
- At audit time, ESPN reported zero decided regular-season games and zero points for every team.
- The last successful Pages deployment was for current HEAD `62f0e49`, on August 25, 2026.

## Known issues and risks

### 1. Validator currently fails on a legitimate team rename

`pnpm run validate-google-source` currently throws:

```text
Error: Team 1 was not matched to its current league name.
```

Cause: `scripts/validate-google-source.mjs` hard-codes team ID 1 as `Bobsondinho's Revenge`. ESPN now returns `Olave Rodrigo`.

Recommended fix: validate stable IDs, uniqueness, nonempty team names, and expected count instead of asserting mutable team-name strings. Do not merely replace the hard-coded name with today’s name; names are expected to change.

### 2. Fallback snapshot is stale

The committed snapshot predates the current team name and wire activity. After repairing the validator, run `pnpm run refresh-google-snapshot`, inspect the JSON diff, and commit it if the user wants the fallback brought current. This is fallback maintenance only; do not reintroduce scheduled Actions refreshes.

### 3. Google-to-ESPN identity mapping depends on row order

Finance data maps by Google row position to ESPN team ID. Reordering teams or buy-in rows in the sheet can silently attach payments to the wrong team. A future hardening task should add a stable non-personal ESPN team ID column to the spreadsheet and map by that ID.

### 4. Team rename persistence is only partially stable

An in-page refresh preserves selection by ESPN ID. A full browser reload after an ESPN name change reads the old team-name string from local storage, cannot find it, and shows the team-selection gate again. Storing ESPN team ID instead of name would make selection durable across reloads.

### 5. Full rerenders can reset incidental UI state

Any source signature change rebuilds most views. The current schedule helper preserves the selected week, but the team option lists and other dynamic sections are regenerated. If adding stateful interactions, preserve their state explicitly during refresh.

### 6. Client-side source availability is an operational dependency

Google JSONP and ESPN CORS must remain available to the visitor’s browser. If either request fails during initial boot, the site uses the saved snapshot. If a later poll fails, the current in-memory data remains visible and the error is logged.

### 7. CSS is larger and more duplicated than necessary

The stylesheet contains an older design plus a later compact override layer. This raises regression risk when editing broad selectors. Prefer targeted additions near the active compact/mobile sections unless the user explicitly requests a cleanup.

## Verification status at handoff creation

Passing checks:

- `node --check site/app.js`
- `node --check site/data-source.js`
- `node --check scripts/validate-google-source.mjs`
- `node --check scripts/refresh-data.mjs`
- 43 static `app.js` ID references resolve to IDs in `index.html`.
- CSS braces balance to zero.
- `git diff --check` passes.
- Production root returns HTTP 200.
- Latest recorded Pages workflow for HEAD `62f0e49` completed successfully.

Failing check:

- `pnpm run validate-google-source` fails only because of the stale hard-coded team ID 1 name assertion described above. The live source fetch and merge complete before that assertion.

## Normal commands

Use the bundled Node runtime if `node` is unavailable on PATH:

```bash
NODE=/Users/devin/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/bin/node
$NODE --check site/app.js
$NODE --check site/data-source.js
$NODE scripts/validate-google-source.mjs
$NODE scripts/validate-google-source.mjs --write
```

Local static preview:

```bash
python3 -m http.server 4173 --directory site
```

Git/deploy flow used in prior work:

```bash
git status --short
git diff --check
git add <scoped files>
git commit -m "<concise change>"
git push origin main
```

Then monitor the GitHub Pages workflow and verify the production URL. Do not perform destructive Git operations or discard unrelated changes.

## Recommended first actions in the new GPT-6 Astra task

1. Read this handoff completely.
2. Run `git status --short` and inspect any new user changes before editing.
3. Treat the user’s next message as the active request; do not perform every maintenance idea in this file automatically.
4. For any live-data issue, fetch current Google and ESPN data rather than trusting the August snapshot or the September diagnostic values above.
5. If validation is relevant, repair the mutable-name assertion first and keep the check based on stable ESPN IDs.
6. Preserve team-name-only UI, hidden source links, direct 30-second polling, mobile no-horizontal-scroll behavior, and buy-in-excluded-by-default earnings.
7. Run checks proportional to the actual change, publish requested site changes to GitHub Pages, and verify the deployed result.

## Model handoff note

The user intends to open the new task with **GPT-6 Astra**. Official OpenAI guidance identifies `gpt-6-astra` as the target model ID and recommends explicit instructions about autonomy, instruction priority, writing style, and proportionate verification. The start prompt above incorporates those points while preserving the user’s established workflow.
