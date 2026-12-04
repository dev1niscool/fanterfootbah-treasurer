import { buildTradeLedger } from "./trade-ledger.js";

export function unavailableTrades() {
  return { available: false, teamTotals: [], deals: [] };
}

async function readEspn(url, filter) {
  const response = await fetch(url, {
    signal: AbortSignal.timeout(12_000),
    cache: "no-store",
    headers: filter ? { "x-fantasy-filter": JSON.stringify(filter) } : {},
  });
  if (!response.ok) throw new Error(`Trade data returned HTTP ${response.status}.`);
  return response.json();
}

function withView(base, view) {
  const url = new URL(base);
  url.search = new URLSearchParams({ view });
  return url;
}

async function loadTradeTopics(leagueUrl) {
  // 244 is a processed player movement. Acceptance notices (224), vetoes,
  // budget transfers and the collateral drops in a deal are different events.
  const all = [];
  const limit = 100;
  for (let offset = 0; ; offset += limit) {
    const result = await readEspn(withView(leagueUrl, "kona_league_communication"), {
      communication: {
        topics: {
          filterType: { value: ["ACTIVITY_TRANSACTIONS"] },
          filterIncludeMessageTypeIds: { value: [244] },
          sortMessageDate: { sortPriority: 1, sortAsc: false },
          limit,
          offset,
        },
      },
    });
    const topics = result.communication?.topics;
    if (!Array.isArray(topics)) throw new Error("Missing ESPN trade activity.");
    if (topics.some((topic) => !topic.targetId || !Array.isArray(topic.messages))) {
      throw new Error("Incomplete ESPN trade activity.");
    }
    if (topics.length && all.some((topic) => topic.id === topics[0].id)) {
      throw new Error("ESPN repeated a trade activity page.");
    }
    all.push(...topics);
    if (topics.length < limit) return all;
  }
}

async function loadPlayerCards(leagueUrl, ids, season) {
  const batches = [];
  // These are league-scored player cards. They include bench, free-agent and
  // former roster members, regardless of who currently owns the player.
  for (let start = 0; start < ids.length; start += 40) {
    batches.push(readEspn(withView(leagueUrl, "kona_playercard"), {
      players: {
        filterIds: { value: ids.slice(start, start + 40) },
        filterStatsForTopScoringPeriodIds: { value: 20, additionalValue: [`00${season}`] },
      },
    }));
  }
  return (await Promise.all(batches)).flatMap((batch) => {
    if (!Array.isArray(batch.players)) throw new Error("Missing ESPN player cards.");
    return batch.players;
  });
}

let scheduleCache;
async function loadKickoffs(leagueUrl) {
  const seasonUrl = new URL(leagueUrl);
  seasonUrl.pathname = seasonUrl.pathname.split("/segments/")[0];
  const url = withView(seasonUrl, "proTeamSchedules_wl");
  if (scheduleCache?.url === url.href && Date.now() < scheduleCache.expires) return scheduleCache.kickoffs;
  const result = await readEspn(url);
  const proTeams = result.settings?.proTeams;
  if (!Array.isArray(proTeams) || !proTeams.length) throw new Error("Missing NFL schedule.");
  const kickoffs = new Map();
  for (const team of proTeams) {
    for (const games of Object.values(team.proGamesByScoringPeriod ?? {})) {
      for (const game of games) {
        if (Number.isFinite(game.date)) kickoffs.set(String(game.id), game.date);
      }
    }
  }
  scheduleCache = { url: url.href, kickoffs, expires: Date.now() + 15 * 60_000 };
  return kickoffs;
}

function playerGames(card, league, kickoffs) {
  if (!Array.isArray(card.player?.stats)) return undefined;
  return card.player.stats
    .filter((stat) => stat.seasonId === league.seasonId && stat.statSourceId === 0 &&
      stat.statSplitTypeId === 1 && stat.scoringPeriodId > 0 &&
      stat.scoringPeriodId <= league.status.finalScoringPeriod)
    .map((stat) => ({
      kickoff: kickoffs.get(String(stat.externalId)) ?? null,
      points: Number.isFinite(stat.appliedTotal) ? stat.appliedTotal : null,
    }));
}

export async function loadTradeLedger(leagueUrl, league) {
  try {
    const teams = league.teams.map((team) => ({ espnTeamId: team.id, team: team.name }));
    const topics = await loadTradeTopics(leagueUrl);
    const gamesByPlayer = {};
    if (!topics.length) return buildTradeLedger({ teams, trades: [], gamesByPlayer, asOf: Date.now() });

    // Get the actual processing timestamp and full list of transfers from the
    // executed record. The general transaction feed also contains proposals,
    // vote records and accepted trades that are still awaiting processing.
    const ids = [...new Set(topics.flatMap((topic) => topic.messages
      .filter((message) => message.messageTypeId === 244)
      .map((message) => message.targetId)))];
    const [cards, kickoffs] = await Promise.all([
      loadPlayerCards(leagueUrl, ids, league.seasonId),
      loadKickoffs(leagueUrl),
    ]);
    const executions = new Map();
    for (const card of cards) {
      for (const tx of card.transactions || []) {
        if (tx.type === "TRADE_ACCEPT" && tx.status === "EXECUTED" && Number.isFinite(tx.processDate)) {
          executions.set(tx.id, tx);
        }
      }
    }
    const deals = [...new Set(topics.map((topic) => topic.targetId))].map((id) => {
      const tx = executions.get(id);
      if (!tx?.items?.some((item) => item.type === "TRADE")) throw new Error("Missing processed trade details.");
      return tx;
    });
    const cardById = new Map(cards.map((card) => [card.id, card]));
    const extraIds = [...new Set(deals.flatMap((deal) => deal.items
      .filter((item) => item.type === "TRADE" && !cardById.has(item.playerId))
      .map((item) => item.playerId)))];
    for (const card of await loadPlayerCards(leagueUrl, extraIds, league.seasonId)) cardById.set(card.id, card);
    for (const card of cardById.values()) gamesByPlayer[card.id] = playerGames(card, league, kickoffs);
    const trades = deals.map((deal) => ({
      id: deal.id,
      completedAt: deal.processDate,
      moves: deal.items.filter((item) => item.type === "TRADE").map((item) => ({
        playerId: item.playerId,
        playerName: cardById.get(item.playerId)?.player?.fullName || `Player ${item.playerId}`,
        fromTeamId: item.fromTeamId,
        toTeamId: item.toTeamId,
      })),
    }));
    return buildTradeLedger({ teams, trades, gamesByPlayer, asOf: Date.now() });
  } catch (error) {
    console.warn("Trade activity or scoring is unavailable.", error);
    return unavailableTrades();
  }
}
