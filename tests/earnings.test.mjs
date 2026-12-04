import assert from "node:assert/strict";
import test from "node:test";
import { buildLeagueData } from "../site/data-source.js";

function match(id, week, away, home, winner, playoffTierType) {
  return {
    id, matchupPeriodId: week, winner, playoffTierType,
    away: { teamId: away, totalPoints: 100 }, home: { teamId: home, totalPoints: 100 },
  };
}

function league() {
  const teams = Array.from({ length: 16 }, (_, index) => ({
    id: index + 1, name: `Team ${index + 1}`, playoffSeed: index + 1, rankFinal: 0,
  }));
  const schedule = [];
  for (let week = 1; week <= 14; week++) {
    for (let home = 2; home <= 16; home += 2) {
      schedule.push(match(schedule.length + 1, week, home - 1, home, "UNDECIDED"));
    }
  }
  return { seasonId: 2026, teams, schedule, transactions: [], settings: { scheduleSettings: { matchupPeriodCount: 14 } } };
}

function teamSummary(result, id) {
  return result.summary.find((team) => team.espnTeamId === id);
}

test("ESPN regular-season winners earn the weekly share, ties and undecided games earn zero", () => {
  const input = league();
  input.schedule[0].winner = "AWAY"; // Team 1 wins in odd and even weeks.
  input.schedule[8].winner = "AWAY";
  input.schedule[16].winner = "TIE";
  input.schedule[24].away.totalPoints = 130; // A live lead without a result.
  const result = buildLeagueData(input);
  const winner = teamSummary(result, 1);
  assert.deepEqual([0, 8, 16, 24].map((i) => result.schedule[i].cashPayout), [1.88, 1.87, 0, 0]);
  assert.deepEqual([winner.regularSeasonEarnings, winner.totalEarnings, winner.gamesPlayed, winner.regularTies], [3.75, 3.75, 3, 1]);
  assert.equal(teamSummary(result, 2).totalEarnings, 0);
  assert.equal(winner.finalPlace, null);
  assert.deepEqual(result.playoffs.placements.map((p) => p.espnTeamId), [null, null, null]);
});

test("title and third-place results award each prize once, independently of consolation games", () => {
  const input = league();
  for (const game of input.schedule) game.winner = "AWAY";
  input.schedule.push(
    match(113, 16, 1, 3, "HOME", "WINNERS_BRACKET"),
    match(114, 16, 2, 4, "AWAY", "WINNERS_BRACKET"),
    match(115, 17, 5, 6, "HOME", "LOSERS_CONSOLATION_LADDER"),
    match(116, 17, 1, 4, "HOME", "WINNERS_CONSOLATION_LADDER"),
    match(117, 17, 3, 2, "AWAY", "WINNERS_BRACKET"),
  );
  const result = buildLeagueData(input);
  assert.deepEqual(result.playoffs.placements.map(({ espnTeamId, prize }) => [espnTeamId, prize]), [[3, 180], [2, 60], [4, 30]]);
  assert.equal(teamSummary(result, 3).totalEarnings, 206.25);
  assert.equal(teamSummary(result, 6).playoffPrize, 0);
  assert.equal(result.summary.reduce((sum, team) => sum + team.totalEarnings, 0), 480);

  input.schedule.at(-1).winner = "UNDECIDED";
  input.schedule.at(-2).winner = "TIE";
  const unsettled = buildLeagueData(input);
  assert.deepEqual(unsettled.playoffs.placements.map((p) => p.espnTeamId), [null, null, null]);
  assert.equal(teamSummary(unsettled, 3).totalEarnings, 26.25);
});

test("official final places award the published prizes even when playoff games are absent", () => {
  const input = league();
  [9, 6, 12].forEach((id, index) => { input.teams[id - 1].rankFinal = index + 1; });
  const result = buildLeagueData(input);
  assert.deepEqual(result.playoffs.placements.map((p) => p.espnTeamId), [9, 6, 12]);
  assert.deepEqual([9, 6, 12, 1].map((id) => teamSummary(result, id).totalEarnings), [180, 60, 30, 0]);
});
