import assert from "node:assert/strict";
import test from "node:test";
import { buildLeagueData, finalWeekIsOfficial } from "../site/data-source.js";

function completedLeague() {
  const teams = Array.from({ length: 16 }, (_, i) => ({
    id: i + 1, name: `Team ${i + 1}`, rankFinal: i + 1,
  }));
  const schedule = Array.from({ length: 112 }, (_, i) => ({
    id: i + 1, matchupPeriodId: Math.floor(i / 8) + 1, winner: "HOME",
    away: { teamId: (i % 8) * 2 + 1 }, home: { teamId: (i % 8) * 2 + 2 },
  }));
  return {
    seasonId: 2026, scoringPeriodId: 17, status: { finalScoringPeriod: 17 },
    finalWeekStatsOfficial: true, teams, schedule, transactions: [],
    settings: { scheduleSettings: { matchupPeriodCount: 14 } },
  };
}

test("a complete final requires official scoring and three confirmed finishers", () => {
  const input = completedLeague();
  assert.equal(buildLeagueData(input).season.complete, true);
  for (const change of [
    (league) => { league.scoringPeriodId = 16; },
    (league) => { league.finalWeekStatsOfficial = false; },
    (league) => { league.teams[2].rankFinal = 0; },
    (league) => { league.teams[5].rankFinal = 3; },
    (league) => { league.schedule[0].winner = "UNDECIDED"; },
    (league) => { league.schedule.pop(); },
  ]) {
    const modified = structuredClone(input);
    change(modified);
    assert.equal(buildLeagueData(modified).season.complete, false);
  }
  input.scoringPeriodId = 18;
  delete input.finalWeekStatsOfficial;
  assert.equal(buildLeagueData(input).season.complete, true);
});

test("that week's NFL schedule must cover all teams and have every game's stats marked official", () => {
  const proTeams = Array.from({ length: 32 }, (_, i) => ({
    id: i + 1,
    proGamesByScoringPeriod: { 17: [{
      id: Math.floor(i / 2) + 1, scoringPeriodId: 17,
      homeProTeamId: i - (i % 2) + 1, awayProTeamId: i - (i % 2) + 2, statsOfficial: true,
    }] },
  }));
  assert.equal(finalWeekIsOfficial(proTeams, 17), true);
  assert.equal(finalWeekIsOfficial(proTeams.slice(1), 17), false);
  proTeams[0].proGamesByScoringPeriod[17][0].statsOfficial = false;
  assert.equal(finalWeekIsOfficial(proTeams, 17), false);
});

test("decided championship and third-place games settle the season before rankings are published", () => {
  const league = completedLeague();
  for (const team of league.teams) team.rankFinal = 0;
  const games = [
    [16, 1, 2, "AWAY", "WINNERS_BRACKET"], [16, 3, 4, "HOME", "WINNERS_BRACKET"],
    [17, 1, 4, "HOME", "WINNERS_BRACKET"], [17, 2, 3, "AWAY", "WINNERS_CONSOLATION_LADDER"],
  ];
  for (const [matchupPeriodId, away, home, winner, playoffTierType] of games) {
    league.schedule.push({
      id: league.schedule.length + 1, matchupPeriodId, away: { teamId: away },
      home: { teamId: home }, winner, playoffTierType,
    });
  }
  assert.equal(buildLeagueData(league).season.complete, true);
  league.schedule.at(-1).winner = "UNDECIDED";
  assert.equal(buildLeagueData(league).season.complete, false);
});
