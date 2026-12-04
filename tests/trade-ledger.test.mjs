import assert from "node:assert/strict";
import test from "node:test";
import { buildTradeLedger } from "../site/trade-ledger.js";

const teams = [1, 2, 3, 4].map((espnTeamId) => ({ espnTeamId }));
const move = (playerId, fromTeamId, toTeamId) => ({
  playerId, playerName: `Player ${playerId}`, fromTeamId, toTeamId,
});
const game = (kickoff, points) => ({ kickoff, points });
const swap = { id: "a", completedAt: 20, moves: [move(101, 1, 2), move(102, 2, 1)] };

function score(trades, gamesByPlayer) {
  return buildTradeLedger({ teams, trades, gamesByPlayer, asOf: 90 });
}

test("50 received minus 20 sent is +30, with the opposite impact on the other team", () => {
  const ledger = score([swap], {
    101: [game(10, 50), game(20, 7), game(50, 20), game(91, 11)],
    102: [game(30, 12.34), game(45, 37.66)],
  });
  assert.equal(ledger.available, true);
  assert.deepEqual(ledger.teamTotals.map((team) => [team.teamId, team.net, team.tradeCount]), [
    [1, 30, 1], [3, 0, 0], [4, 0, 0], [2, -30, 1],
  ]);
  assert.deepEqual(ledger.deals[0].sides.find((side) => side.teamId === 1), {
    teamId: 1, received: 50, sent: 20, net: 30,
  });
});

test("a three-team package and a later trade of the same player reconcile independently", () => {
  const packageDeal = { id: "p", completedAt: 5, moves: [
    move(1, 1, 2), move(2, 2, 1), move(3, 3, 1), move(4, 2, 3),
  ] };
  const resale = { id: "q", completedAt: 40, moves: [move(1, 2, 3), move(5, 3, 2)] };
  const ledger = score([packageDeal, resale], {
    1: [game(10, 2), game(50, -1)], 2: [game(20, 0)], 3: [game(30, 5)],
    4: [game(30, 8)], 5: [game(50, 5)],
  });
  assert.deepEqual(ledger.deals.map((deal) => deal.id), ["q", "p"]);
  assert.deepEqual(ledger.teamTotals.map((team) => [team.teamId, team.net, team.tradeCount]), [
    [1, 4, 1], [4, 0, 0], [2, -1, 2], [3, -3, 2],
  ]);
});

test("no games yet is zero, while missing stats stay unknown only for affected totals", () => {
  for (const unknown of [undefined, [game(25, null)], [game(null, 8)]]) {
    const ledger = score([swap], { 101: [], 102: unknown });
    assert.deepEqual(ledger.deals[0].moves.map(({ points }) => points), [0, null]);
    const team = ledger.teamTotals.find((row) => row.teamId === 1);
    assert.deepEqual([team.received, team.sent, team.net], [null, 0, null]);
    assert.equal(ledger.teamTotals.find((row) => row.teamId === 4).net, 0);
  }
});

test("pending, future, and duplicate deals do not increase the count", () => {
  const pending = { ...swap, status: "PENDING", id: "b" };
  const future = { ...swap, completedAt: 95, id: "c" };
  const ledger = score([pending, future, swap, swap], { 101: [], 102: [] });
  assert.equal(ledger.deals.length, 1);
  assert.equal(ledger.teamTotals[0].tradeCount, 1);
  assert.deepEqual(score([], {}).deals, []);
});
