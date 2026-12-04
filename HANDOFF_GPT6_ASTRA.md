# FanterFootbah League Room handoff

The league dashboard is a static site built from the `site/` directory. Production deploys to GitHub Pages from `main`. The README contains the scoring rules, development commands, and live site link.

## League settings

The dashboard uses the 2026 ESPN football league, ID 635040019. The league’s fixed $30 entry and 16 teams produce a $480 prize pool. Regular-season wins share $210. The championship bracket awards $180, $60, and $30 to the top three finishers. Earnings are the sum of regular-season and playoff prizes. The entry fee funds the pot and is excluded from all earnings. The commissioner handles settlement outside the dashboard.

## Display and refresh behavior

- Use ESPN team names and team IDs for display and identity respectively. Keep manager names and source links out of the public interface.
- The team-selection gate remembers a choice on the device under `fanterfootbah-team`. Team logos fall back to initials.
- Overview features the earnings leaderboard and trade leader. Trades ranks participants by season net points and includes a breakdown for each completed deal.
- The Waivers view includes successful waiver and free-agent additions and an expandable 2025 archive.
- Keep tables and brackets readable on phones. Preserve keyboard tab navigation and reduced-motion support.
- Load the saved league snapshot on entry and refresh from ESPN when the dashboard opens, returns to the foreground, and every 30 seconds while visible during the season. The site should identify saved data when a source is unavailable.
- The weekly workflow publishes a validated snapshot each Tuesday after Monday Night Football. The last successful publication with `season.complete` ends the weekly workflow and browser polling.
- For a manual refresh during the season, use `npm run refresh-data`. Run `npm test` and `npm run validate-data` before publishing changes that affect scoring or data sources.
