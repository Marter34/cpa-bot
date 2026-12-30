// Card rules for blackjack and poker. No Discord or database code.
const { randomInt } = require('crypto');

function newDeck() {
  const deck = [];
  for (let r = 2; r <= 14; r++) for (const s of '♠♥♦♣') deck.push([r, s]);
  for (let i = deck.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  return deck;
}

const face = ([r, s]) => `${({ 11: 'J', 12: 'Q', 13: 'K', 14: 'A' })[r] || r}${s}`;
const show = cards => cards.map(c => `\`${face(c)}\``).join(' ');

function total(hand) {
  let value = hand.reduce((sum, [r]) => sum + (r === 14 ? 11 : Math.min(r, 10)), 0);
  let aces = hand.filter(([r]) => r === 14).length;
  while (value > 21 && aces--) value -= 10;
  return value;
}

function blackjackPayout(player, dealer, bet) {
  const p = total(player), d = total(dealer);
  const pNat = p === 21 && player.length === 2, dNat = d === 21 && dealer.length === 2;
  if (p > 21 || (dNat && !pNat)) return 0;
  if (pNat && !dNat) return Math.floor(bet * 5 / 2);
  if (d > 21 || p > d) return bet * 2;
  return p === d ? bet : 0;
}

const NAMES = ['High card', 'Pair', 'Two pair', 'Three of a kind', 'Straight', 'Flush',
  'Full house', 'Four of a kind', 'Straight flush'];

function score(hand) {
  const count = {};
  for (const [r] of hand) count[r] = (count[r] || 0) + 1;
  const groups = Object.entries(count).map(([r, n]) => [n, Number(r)])
    .sort((a, b) => b[0] - a[0] || b[1] - a[1]);
  let ranks = groups.map(g => g[1]);
  const wheel = ranks.join() === '14,5,4,3,2';
  const straight = ranks.length === 5 && (ranks[0] - ranks[4] === 4 || wheel);
  const flush = new Set(hand.map(c => c[1])).size === 1;
  if (wheel) ranks = [5, 4, 3, 2, 1];
  const [a, b] = [groups[0][0], groups[1]?.[0]];
  const cat = straight && flush ? 8 : a === 4 ? 7 : a === 3 && b === 2 ? 6 : flush ? 5
    : straight ? 4 : a === 3 ? 3 : a === 2 && b === 2 ? 2 : a === 2 ? 1 : 0;
  return [cat, ...ranks];
}

function compare(x, y) {
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) - (y[i] || 0);
  }
  return 0;
}

module.exports = { newDeck, face, show, total, blackjackPayout, score, compare, NAMES };
