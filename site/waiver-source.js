// mTransactions2 defaults to one scoring period. Keep finished weeks in memory
// and let the regular league request supply the current period on every refresh.
const completedPeriods = new Map();

export async function loadSeasonWireTransactions(league, { url, filter }) {
  const current = league.scoringPeriodId;
  if (!Number.isInteger(current) || current < 1) return league.transactions || [];
  const first = league.status?.firstScoringPeriod || 1;
  const history = await Promise.all(Array.from({ length: Math.max(0, current - first) }, async (_, index) => {
    const period = first + index;
    const endpoint = new URL(url);
    endpoint.search = new URLSearchParams({ view: "mTransactions2", scoringPeriodId: period });
    const key = endpoint.href;
    if (!completedPeriods.has(key)) {
      const request = fetch(endpoint, {
        headers: { "x-fantasy-filter": filter },
        signal: AbortSignal.timeout(15000),
      }).then(async (response) => {
        if (!response.ok) throw new Error(`Transaction history returned ${response.status}.`);
        const { transactions } = await response.json();
        if (!Array.isArray(transactions)) throw new Error(`Transaction history missing for week ${period}.`);
        return transactions;
      }).catch((error) => {
        completedPeriods.delete(key);
        throw error;
      });
      completedPeriods.set(key, request);
    }
    return completedPeriods.get(key);
  }));
  return [...new Map([...history.flat(), ...league.transactions].map((row) => [row.id, row])).values()];
}
