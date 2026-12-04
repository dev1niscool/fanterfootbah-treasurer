import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { rename, rm, writeFile } from "node:fs/promises";
import { loadLeagueData } from "../site/data-source.js";

const { data } = await loadLeagueData();
assert.equal(data.meta.espnLive, true, "A fresh snapshot requires live ESPN data.");
assert.equal(data.meta.syncMode, "live-espn");

const teamIds = new Set(data.teams.map((team) => team.espnTeamId));
const teamNames = new Set(data.teams.map((team) => team.team));
assert.ok(data.teams.length > 0 && teamIds.size === data.teams.length, "Expected distinct ESPN teams.");
assert.ok(data.teams.every((team) => Number.isInteger(team.espnTeamId) && team.team?.trim()));
assert.equal(data.summary.length, teamIds.size);
assert.ok(data.summary.every((row) => teamIds.has(row.espnTeamId)));

const { regularSeasonWeeks, matchesPerWeek } = data.season;
assert.ok(regularSeasonWeeks > 0 && matchesPerWeek > 0);
assert.equal(data.schedule.length, regularSeasonWeeks * matchesPerWeek);
assert.ok(data.schedule.every((game) => teamNames.has(game.awayTeam) && teamNames.has(game.homeTeam)));
assert.ok(data.schedule.every((game) => Number.isFinite(game.awayScore) && Number.isFinite(game.homeScore)));

const { teamCount, totalPot, buyInPerTeam, playoffPrizePool, regularSeasonPool } = data.finances;
assert.equal(teamCount, teamIds.size);
assert.equal(totalPot, teamCount * buyInPerTeam);
assert.equal(totalPot, playoffPrizePool + regularSeasonPool);
assert.equal(playoffPrizePool, data.playoffs.placements.reduce((sum, row) => sum + row.prize, 0));

assert.equal(data.trades.available, true, "A fresh snapshot requires complete trade history.");
const tradeTotals = data.trades.teamTotals;
assert.equal(tradeTotals.length, teamIds.size);
assert.equal(new Set(tradeTotals.map((row) => row.teamId)).size, teamIds.size);
assert.ok(tradeTotals.every((row) => teamIds.has(row.teamId) && Number.isFinite(row.net)));
assert.ok(Math.abs(tradeTotals.reduce((sum, row) => sum + row.net, 0)) < 0.001, "Trade points must balance.");

assert.equal(data.waivers.available, true, "A fresh snapshot requires season acquisition history.");
assert.equal(data.waivers.totalClaims, data.teams.reduce((sum, row) => sum + row.waiverClaims, 0));
assert.equal(data.waivers.totalFreeAgentAdds, data.teams.reduce((sum, row) => sum + row.freeAgentAdds, 0));
assert.equal(data.waivers.totalAdds, data.waivers.totalClaims + data.waivers.totalFreeAgentAdds);

const json = JSON.stringify(data, null, 2);
assert.doesNotMatch(json, /"[^"]*(?:paid|collected|outstanding|payment|settlement|cashBalance|buyInDue)[^"]*"\s*:/i);
assert.doesNotMatch(json, /"(?:buyIns|due|owner|owners|memberId|abbreviation|sourceUrl|espnLeagueUrl)"\s*:/i);

if (process.argv.includes("--write")) {
  const destination = new URL("../site/data/league.json", import.meta.url);
  const temporary = new URL(`league-${randomUUID()}.tmp`, destination);
  try {
    await writeFile(temporary, json + "\n", "utf8");
    await rename(temporary, destination);
  } finally {
    await rm(temporary, { force: true });
  }
  console.log("Updated site/data/league.json");
}
console.log(`Verified ${teamIds.size} teams, ${data.schedule.length} matchups, ${data.trades.deals.length} completed trades and ${data.waivers.totalAdds} acquisitions.`);
