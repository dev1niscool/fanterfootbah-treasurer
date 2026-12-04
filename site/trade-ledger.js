// ESPN supplies league-scored points. A game belongs to the comparison only if
// it kicked off after the transaction processed, including in the trade week.
function postTradePoints(games, completedAt, asOf) {
  if (!Array.isArray(games)) return null;
  let total = 0;
  for (const { kickoff, points } of games) {
    if (!Number.isFinite(kickoff)) return null;
    if (kickoff <= completedAt || kickoff > asOf) continue;
    if (!Number.isFinite(points)) return null;
    total += points;
  }
  return roundPoints(total);
}

function roundPoints(points) {
  return Math.round((points + Number.EPSILON) * 100) / 100 || 0;
}

function addPoints(left, right) {
  return left === null || right === null ? null : roundPoints(left + right);
}

function netPoints({ received, sent }) {
  return received === null || sent === null ? null : roundPoints(received - sent);
}

function emptySide(teamId) {
  return { teamId, received: 0, sent: 0, net: 0 };
}

// Inputs contain the current season only. Each transaction is evaluated from its
// own effective time, even when one of its players is traded again later.
export function buildTradeLedger({ teams, trades, gamesByPlayer, asOf }) {
  if (!Number.isFinite(asOf)) throw new Error("Trade ledger needs an observation time.");
  const totals = new Map(teams.map(({ espnTeamId }) => {
    const teamId = Number(espnTeamId);
    return [teamId, { ...emptySide(teamId), tradeCount: 0 }];
  }));
  const seenDeals = new Set();
  const deals = [];
  for (const { id, completedAt, status, moves } of trades) {
    if (status && !["COMPLETED", "EXECUTED"].includes(status)) continue;
    if (id == null || !Number.isFinite(completedAt)) {
      throw new Error("Trade is missing its ID or processing time.");
    }
    if (completedAt > asOf || seenDeals.has(String(id))) continue;
    if (!Array.isArray(moves) || !moves.length) throw new Error("Trade has no player movements.");
    seenDeals.add(String(id));

    const sides = new Map();
    const scoredMoves = moves.map(({ playerId, playerName, fromTeamId, toTeamId }) => {
      const from = Number(fromTeamId);
      const to = Number(toTeamId);
      if (playerId == null || !totals.has(from) || !totals.has(to) || from === to) {
        throw new Error("Trade has an unidentified player or team.");
      }
      if (!sides.has(from)) sides.set(from, emptySide(from));
      if (!sides.has(to)) sides.set(to, emptySide(to));
      const points = postTradePoints(gamesByPlayer[playerId], completedAt, asOf);
      const sender = sides.get(from);
      const receiver = sides.get(to);
      sender.sent = addPoints(sender.sent, points);
      receiver.received = addPoints(receiver.received, points);
      return { playerId, playerName, fromTeamId: from, toTeamId: to, points };
    });

    for (const side of sides.values()) {
      side.net = netPoints(side);
      const team = totals.get(side.teamId);
      team.tradeCount += 1;
      team.received = addPoints(team.received, side.received);
      team.sent = addPoints(team.sent, side.sent);
      team.net = netPoints(team);
    }
    deals.push({ id, completedAt, moves: scoredMoves, sides: [...sides.values()] });
  }

  const teamTotals = [...totals.values()].sort((a, b) => {
    if ((a.net === null) !== (b.net === null)) return a.net === null ? 1 : -1;
    return b.net - a.net || a.teamId - b.teamId;
  });
  deals.sort((a, b) => b.completedAt - a.completedAt);
  return { available: true, teamTotals, deals };
}
