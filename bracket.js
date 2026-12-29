// Tournament brackets. A bracket is { rounds: [[{ a, b, winner, bye }]], history: [[round, match]] }.

const same = (x, y) => String(x || '').toLowerCase() === String(y || '').toLowerCase();

// Puts a match winner into the next round (name = null takes it back out).
function advance(rounds, r, i, name) {
  const next = rounds[r + 1]?.[Math.floor(i / 2)];
  if (!next) return;
  next[i % 2 ? 'b' : 'a'] = name;
  if (next.bye) {
    next.winner = name;
    advance(rounds, r + 1, Math.floor(i / 2), name);
  }
}

// Armies play in the order listed: 1 v 2, 3 v 4 and so on. A leftover army gets a bye.
function buildBracket(participants) {
  const first = [];
  for (let i = 0; i < participants.length; i += 2) {
    const a = participants[i];
    const b = participants[i + 1] || null;
    first.push({ a, b, winner: b ? null : a, bye: !b });
  }
  const rounds = [first];
  for (let n = first.length; n > 1; n = Math.ceil(n / 2)) {
    rounds.push(Array.from({ length: Math.ceil(n / 2) }, (_, j) =>
      ({ a: null, b: null, winner: null, bye: j * 2 + 1 >= n })));
  }
  first.forEach((match, i) => { if (match.bye) advance(rounds, 0, i, match.a); });
  return { rounds, history: [] };
}

// Older tournaments have no saved bracket, so build one from their armies.
const bracketOf = tournament =>
  tournament.bracket || buildBracket(Array.isArray(tournament.participants) ? tournament.participants : []);

// Records that an army won its current match. Returns null if it has no match waiting.
function winMatch(bracket, army) {
  for (let r = 0; r < bracket.rounds.length; r++) {
    for (let i = 0; i < bracket.rounds[r].length; i++) {
      const match = bracket.rounds[r][i];
      if (!match.a || !match.b || match.winner) continue;
      const winner = [match.a, match.b].find(name => same(name, army));
      if (!winner) continue;
      match.winner = winner;
      bracket.history.push([r, i]);
      advance(bracket.rounds, r, i, winner);
      return {
        winner,
        loser: winner === match.a ? match.b : match.a,
        final: r === bracket.rounds.length - 1
      };
    }
  }
  return null;
}

function undoLast(bracket) {
  const last = bracket.history.pop();
  if (!last) return null;
  const [r, i] = last;
  const match = bracket.rounds[r][i];
  const winner = match.winner;
  match.winner = null;
  advance(bracket.rounds, r, i, null);
  return winner;
}

module.exports = { buildBracket, bracketOf, winMatch, undoLast };
