# FanterFootbah Treasurer Room

[Open the league dashboard](https://dev1niscool.github.io/fanterfootbah-treasurer/)

Choose a team to see its record, earnings, schedule, and locker. The league views cover dues, payouts, standings, trades, waivers, and playoffs. Team selection is saved on the device.

## Trade standings

The Trades tab ranks participating teams by **points received minus points sent** across completed trades in the 2026 season. Expand a deal to see each player’s contribution. If the players a team receives score 50 after the trade and the players it sends score 20, its net is **+30**.

Each deal follows its players independently through the fantasy season. League-scored points count for starters and bench players. A game counts when its kickoff is after the trade processed. Incomplete scoring history is marked pending.

## Live data and backup

ESPN supplies team identities, competition results, transactions, and player scores. Google Sheets supplies buy-ins, prizes, and treasurer payment checkmarks. The static site opens immediately from its committed snapshot, checks for live updates on entry and on return to the tab, and continues checking every 30 seconds while visible. Saved data is labeled in the dashboard.

## Development

Serve the static site locally with `python3 -m http.server 4173 --directory site`. To check the scoring rules, run `npm test`. To validate both live sources, run `npm run validate-google-source`. To update the committed backup from validated data, run `npm run refresh-google-snapshot`. Pushing to `main` deploys the contents of `site/` to GitHub Pages.
