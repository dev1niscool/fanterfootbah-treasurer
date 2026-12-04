import { loadTradeLedger, unavailableTrades } from "./trade-source.js";

import { loadSeasonWireTransactions } from "./waiver-source.js";
export const ESPN_API_URL =
  "https://lm-api-reads.fantasy.espn.com/apis/v3/games/ffl/seasons/2026/segments/0/leagues/635040019?view=mTeam&view=mMatchup&view=mStandings&view=mSettings&view=mTransactions2";
export const ESPN_API_FILTER = JSON.stringify({
  transactions: {
    filterType: { value: ["WAIVER", "FREEAGENT"] },
    limit: 1000,
    offset: 0,
    sortProcessDate: { sortPriority: 1, sortAsc: false },
  },
});

const ESPN_2025_WIRE_ADDS = [
  { id: 1, team: "Hawk Invert Tetrahedron Etienne", wireAdds: 41 },
  { id: 2, team: "Team Newman", wireAdds: 49 },
  { id: 3, team: "brazil bru h", wireAdds: 10 },
  { id: 4, team: "Big Chungus", wireAdds: 4 },
  { id: 5, team: "Hot Dog U Bean Eaters", wireAdds: 5 },
  { id: 6, team: "Ball Fondilers", wireAdds: 8 },
  { id: 7, team: "Grilled Cheese Enjoyers", wireAdds: 21 },
  { id: 8, team: "De'von 8chan", wireAdds: 9 },
  { id: 9, team: "Hawk travis etienne jr.", wireAdds: 45 },
  { id: 10, team: "New Orleans Nicks", wireAdds: 18 },
  { id: 11, team: "It was a G.I. Jane joke", wireAdds: 13 },
  { id: 12, team: "Kancharbonnet", wireAdds: 48 },
];

function stableHash(value) {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(36);
}

export async function loadEspnLeagueData() {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15_000);
  try {
    const response = await fetch(ESPN_API_URL, {
      cache: "no-store",
      headers: { "x-fantasy-filter": ESPN_API_FILTER },
      signal: controller.signal,
    });
    if (!response.ok) throw new Error(`ESPN returned ${response.status}.`);
    const data = await response.json();
    if (!Array.isArray(data.teams) || !Array.isArray(data.schedule) || !Array.isArray(data.transactions)) {
      throw new Error("ESPN returned incomplete league data.");
    }
    const [transactions, tradeLedger, finalWeekStatsOfficial] = await Promise.all([
      loadSeasonWireTransactions(data, { url: ESPN_API_URL, filter: ESPN_API_FILTER }).catch((error) => {
        console.warn("Season waiver history is unavailable.", error);
        return null;
      }),
      loadTradeLedger(ESPN_API_URL, data),
      loadFinalWeekStatus(data),
    ]);
    data.transactions = transactions;
    data.tradeLedger = tradeLedger;
    data.finalWeekStatsOfficial = finalWeekStatsOfficial;
    return data;
  } finally {
    clearTimeout(timeout);
  }
}

// All 32 NFL teams play in the 2026 league's final scoring week. A partial
// schedule must never turn a running ledger into a final one.
export function finalWeekIsOfficial(proTeams, period) {
  if (!Array.isArray(proTeams)) return false;
  const teamIds = new Set();
  const gameIds = new Set();
  for (const team of proTeams) {
    if (team.id === 0) continue; // ESPN's free-agent placeholder.
    const games = team.proGamesByScoringPeriod?.[period];
    if (games?.length !== 1) return false;
    const game = games[0];
    if (!game.id || game.scoringPeriodId !== period || game.statsOfficial !== true ||
        ![game.homeProTeamId, game.awayProTeamId].includes(team.id)) return false;
    teamIds.add(team.id);
    gameIds.add(game.id);
  }
  return teamIds.size === 32 && gameIds.size === 16;
}

async function loadFinalWeekStatus(league) {
  const period = league.status?.finalScoringPeriod;
  if (!Number.isInteger(period) || league.scoringPeriodId !== period) return false;
  const url = new URL(ESPN_API_URL);
  url.pathname = url.pathname.split("/segments/")[0];
  url.search = new URLSearchParams({ view: "proTeamSchedules_wl" });
  try {
    const response = await fetch(url, { cache: "no-cache", signal: AbortSignal.timeout(12_000) });
    if (!response.ok) throw new Error(`NFL schedule returned HTTP ${response.status}.`);
    return finalWeekIsOfficial((await response.json()).settings?.proTeams, period);
  } catch (error) {
    console.warn("Could not verify final-week scoring.", error);
    return false;
  }
}

// The league's published prize rules. ESPN supplies every game result.
const ENTRY_FEE = 30;
const PLACE_PRIZES = [180, 60, 30];

function roundPoints(value) {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

function leagueTeams(espn) {
  const adds = new Map();
  for (const transaction of espn.transactions || []) {
    if (transaction.status !== "EXECUTED" || !["WAIVER", "FREEAGENT"].includes(transaction.type)) continue;
    const teamId = transaction.teamId;
    const counts = adds.get(teamId) || { waiverClaims: 0, freeAgentAdds: 0 };
    if (transaction.type === "WAIVER") counts.waiverClaims++;
    else counts.freeAgentAdds++;
    adds.set(teamId, counts);
  }
  return espn.teams.map((team) => {
    const record = team.record?.overall || {};
    const { waiverClaims, freeAgentAdds } = adds.get(team.id) || { waiverClaims: 0, freeAgentAdds: 0 };
    return {
      espnTeamId: team.id,
      team: team.name,
      active: true,
      logo: typeof team.logo === "string" && team.logo.startsWith("https://") ? team.logo : null,
      logoType: team.logoType || null,
      pointsFor: record.pointsFor ?? team.points ?? 0,
      pointsAgainst: record.pointsAgainst ?? 0,
      espnWins: record.wins ?? 0,
      espnLosses: record.losses ?? 0,
      espnTies: record.ties ?? 0,
      playoffSeed: team.playoffSeed || null,
      waiverClaims,
      freeAgentAdds,
      wireAdds: waiverClaims + freeAgentAdds,
    };
  });
}

function historicalWaivers(teamsById) {
  const teams = ESPN_2025_WIRE_ADDS.map(({ id, team, wireAdds }) => ({
    espnTeamId: id, team, wireAdds, season: 2025,
    logo: teamsById.get(id)?.logo || null,
    logoType: teamsById.get(id)?.logoType || null,
  }));
  return { season: 2025, source: "espn-transaction-counter", teams, totalAdds: teams.reduce((sum, team) => sum + team.wireAdds, 0) };
}

function regularSchedule(games, teamsById, exactShare) {
  const counts = new Map();
  return games.map((match) => {
    const week = match.matchupPeriodId;
    const game = (counts.get(week) || 0) + 1;
    counts.set(week, game);
    const away = teamsById.get(match.away?.teamId);
    const home = teamsById.get(match.home?.teamId);
    const winner = match.winner === "AWAY" ? away : match.winner === "HOME" ? home : null;
    // Round alternating weeks in opposite directions to allocate the whole pool.
    const cents = week % 2 ? Math.ceil(exactShare * 100) : Math.floor(exactShare * 100);
    return {
      matchId: match.id, week, game,
      awayTeamId: away?.espnTeamId ?? null,
      homeTeamId: home?.espnTeamId ?? null,
      awayTeam: away?.team || "TBD",
      homeTeam: home?.team || "TBD",
      awayScore: roundPoints(match.away?.totalPoints || 0),
      homeScore: roundPoints(match.home?.totalPoints || 0),
      awayWon: match.winner === "AWAY",
      homeWon: match.winner === "HOME",
      winner: winner?.team || null,
      winnerTeamId: winner?.espnTeamId ?? null,
      tied: match.winner === "TIE",
      scheduledShare: exactShare,
      cashPayout: winner ? cents / 100 : 0,
      source: "espn",
    };
  });
}

function playoffBracket(matches, teamsById, regularWeeks, espnTeams) {
  const games = [];
  function bracketGame(match, week, round, game) {
    const teamA = teamsById.get(match?.away?.teamId);
    const teamB = teamsById.get(match?.home?.teamId);
    const teamAWon = match?.winner === "AWAY";
    const teamBWon = match?.winner === "HOME";
    const winner = teamAWon ? teamA : teamBWon ? teamB : null;
    const loser = teamAWon ? teamB : teamBWon ? teamA : null;
    games.push({
      week, round, game, teamA: teamA?.team ?? null, teamB: teamB?.team ?? null,
      teamAWon, teamBWon, winner: winner?.team ?? null,
    });
    return { winner, loser };
  }
  function winnersGames(week) {
    return matches.filter((game) => game.matchupPeriodId === week && game.playoffTierType === "WINNERS_BRACKET");
  }
  const quarterWeek = regularWeeks + 1;
  const semiWeek = regularWeeks + 2;
  const finalWeek = regularWeeks + 3;
  const quarters = winnersGames(quarterWeek);
  const semis = winnersGames(semiWeek);
  for (let i = 0; i < 4; i++) bracketGame(quarters[i], quarterWeek, "Quarterfinals", i + 1);
  const semiResults = [0, 1].map((i) => bracketGame(semis[i], semiWeek, "Semifinals", i + 1));
  const finalistIds = semiResults.map(({ winner }) => winner?.espnTeamId);
  const bronzeIds = semiResults.map(({ loser }) => loser?.espnTeamId);
  const finalRound = matches.filter((match) => match.matchupPeriodId === finalWeek);
  const between = (match, ids) => ids.every(Number.isInteger) &&
    ids.includes(match.home?.teamId) && ids.includes(match.away?.teamId);
  const titleMatch = finalRound.find((match) => between(match, finalistIds)) ?? winnersGames(finalWeek)[0];
  const bronzeMatch = finalRound.find((match) => between(match, bronzeIds));
  const title = bracketGame(titleMatch, finalWeek, "Championship", 1);
  const bronze = bracketGame(bronzeMatch, finalWeek, "Third Place", 1);
  const finish = [title.winner, title.loser, bronze.winner];
  const placements = PLACE_PRIZES.map((prize, index) => {
    const place = index + 1;
    const officiallyRanked = espnTeams.find((team) => team.rankFinal === place);
    const team = teamsById.get(officiallyRanked?.id) || finish[index];
    return { place, team: team?.team ?? null, espnTeamId: team?.espnTeamId ?? null, prize };
  });
  return { games, placements };
}

function seasonIsComplete(espn, schedule, playoffs, regularWeeks, matchesPerWeek) {
  const finalPeriod = espn.status?.finalScoringPeriod;
  if (espn.seasonId !== 2026 || finalPeriod !== regularWeeks + 3 ||
      !Number.isInteger(espn.scoringPeriodId) || espn.scoringPeriodId < finalPeriod) return false;
  if (espn.scoringPeriodId === finalPeriod && espn.finalWeekStatsOfficial !== true) return false;
  if (schedule.length !== regularWeeks * matchesPerWeek ||
      schedule.some((game) => !game.tied && game.winnerTeamId === null)) return false;

  const ids = playoffs.placements.map((placement) => placement.espnTeamId);
  if (!ids.every(Number.isInteger) || new Set(ids).size !== 3) return false;
  const finalRanksPosted = [1, 2, 3].every((place) =>
    espn.teams.filter((team) => team.rankFinal === place).length === 1);
  const medalGames = playoffs.games.filter((game) => ["Championship", "Third Place"].includes(game.round));
  return finalRanksPosted || medalGames.every((game) => game.teamA && game.teamB && game.winner);
}

export function buildLeagueData(espn) {
  const teams = leagueTeams(espn);
  const teamsById = new Map(teams.map((team) => [team.espnTeamId, team]));
  const regularSeasonWeeks = espn.settings.scheduleSettings.matchupPeriodCount;
  const matches = [...espn.schedule].sort((a, b) => a.matchupPeriodId - b.matchupPeriodId || a.id - b.id);
  const regular = matches.filter((match) => match.matchupPeriodId <= regularSeasonWeeks);
  const totalPot = teams.length * ENTRY_FEE;
  const playoffPrizePool = PLACE_PRIZES.reduce((sum, prize) => sum + prize, 0);
  const regularSeasonPool = totalPot - playoffPrizePool;
  if (!regular.length) throw new Error("ESPN returned no regular-season schedule.");
  const matchesPerWeek = teams.length / 2;
  const exactPrizePerMatch = regularSeasonPool / (regularSeasonWeeks * matchesPerWeek);
  const schedule = regularSchedule(regular, teamsById, exactPrizePerMatch);
  const playoffs = playoffBracket(matches, teamsById, regularSeasonWeeks, espn.teams);
  const summary = teams.map((team) => {
    const played = schedule.filter((game) =>
      (game.winnerTeamId !== null || game.tied) && (game.awayTeamId === team.espnTeamId || game.homeTeamId === team.espnTeamId));
    const won = played.filter((game) => game.winnerTeamId === team.espnTeamId);
    const regularTies = played.filter((game) => game.tied).length;
    const regularSeasonEarnings = roundPoints(won.reduce((sum, game) => sum + game.cashPayout, 0));
    const placement = playoffs.placements.find((place) => place.espnTeamId === team.espnTeamId);
    const playoffPrize = placement?.prize ?? 0;
    const totalEarnings = roundPoints(regularSeasonEarnings + playoffPrize);
    return {
      ...team, gamesPlayed: played.length, regularWins: won.length, regularTies,
      regularLosses: played.length - won.length - regularTies,
      regularSeasonEarnings, finalPlace: placement?.place ?? null, playoffPrize, totalEarnings,
    };
  });
  return {
    meta: { leagueName: "FanterFootbah", syncMode: "live-espn", espnLive: true, schemaVersion: 7 },
    season: {
      label: String(espn.seasonId), regularSeasonWeeks, matchesPerWeek,
      complete: seasonIsComplete(espn, schedule, playoffs, regularSeasonWeeks, matchesPerWeek),
    },
    finances: { buyInPerTeam: ENTRY_FEE, teamCount: teams.length, totalPot, regularSeasonPool, playoffPrizePool, exactPrizePerMatch },
    teams, schedule, summary, playoffs,
    trades: espn.tradeLedger ?? unavailableTrades(),
    waivers: {
      source: "espn", available: Array.isArray(espn.transactions),
      totalClaims: teams.reduce((sum, team) => sum + team.waiverClaims, 0),
      totalFreeAgentAdds: teams.reduce((sum, team) => sum + team.freeAgentAdds, 0),
      totalAdds: teams.reduce((sum, team) => sum + team.wireAdds, 0),
      lastProcessedAt: espn.status?.waiverLastExecutionDate || null,
    },
    history: { wireAdds: { 2025: historicalWaivers(teamsById) } },
  };
}

export async function loadLeagueData() {
  const data = buildLeagueData(await loadEspnLeagueData());
  const signature = stableHash(JSON.stringify(data));
  data.meta.syncedAt = new Date().toISOString();
  return { data, signature };
}
