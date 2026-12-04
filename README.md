# FanterFootbah League Room

[Open the league dashboard](https://dev1niscool.github.io/fanterfootbah-treasurer/)

Choose a team to see its record, earnings, schedule, and locker. The league views cover season prizes, standings, trades, waivers, and playoffs. Team selection is saved on the device.

## Trade standings

The Trades tab ranks participating teams by **points received minus points sent** across completed trades in the 2026 season. Expand a deal to see each player’s contribution. If the players a team receives score 50 after the trade and the players it sends score 20, its net is **+30**.

Each deal follows its players independently through the fantasy season. League-scored points count for starters and bench players. A game counts when its kickoff is after the trade processed. Incomplete scoring history is marked pending.

## Live data and backup

ESPN supplies team identities, competition results, transactions, and player scores. Earnings follow the league’s fixed prize rules. Regular-season wins earn $1.88 in odd weeks and $1.87 in even weeks. The playoff prizes are $180 for first, $60 for second, and $30 for third. The static site opens immediately from its committed snapshot, checks for live updates on entry and on return to the tab, and continues checking every 30 seconds while visible. Saved data is labeled in the dashboard.

GitHub Actions refreshes and publishes the saved 2026 league results every Tuesday at 15:17 UTC (10:17 a.m. Eastern during the remaining weeks of the season). The job validates ESPN data before replacing the snapshot. After the final Week 17 results and prize placements are confirmed, it publishes the final snapshot and disables the weekly workflow. The dashboard displays that archive without polling ESPN.

## Development

Serve the static site locally with `python3 -m http.server 4173 --directory site`. To check the scoring rules, run `npm test`. To validate ESPN data, run `npm run validate-data`. To update the committed backup from validated data, run `npm run refresh-data`. Pushing to `main` deploys the contents of `site/` to GitHub Pages.
