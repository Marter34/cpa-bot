// Pure rules for the safety system (no Discord code in here, so they are easy to test).

/* =========================================
   BAD WORD LIST
   Add or remove words here. Use lowercase, no spaces.
========================================= */

const BAD_WORDS = [
  'damn', 'dammit', 'hell', 'crap', 'piss', 'pissed',
  'shit', 'shitty', 'bullshit', 'horseshit', 'batshit', 'dipshit',
  'shithead', 'shitface',
  'fuck', 'fucked', 'fucker', 'fucking', 'fuckin', 'motherfucker',
  'fuckface', 'fuckhead', 'fuckwit', 'fuckup', 'fucks', 'fucksake',
  'clusterfuck',
  'ass', 'asses', 'asshole', 'assholes', 'dumbass', 'jackass', 'smartass',
  'badass', 'fatass', 'lazyass', 'kissass', 'painintheass',
  'arse', 'arsehole',
  'bastard',
  'bitch', 'bitches', 'bitchy', 'sonofabitch', 'bitchass',
  'dick', 'dicks', 'dickhead', 'dickface', 'dickwad', 'dickweed', 'dickless',
  'prick', 'twat', 'cunt', 'wanker', 'tosser', 'bollocks', 'bugger',
  'pussy', 'cock', 'cocksucker', 'cockhead', 'cocky',
  'douche', 'douchebag', 'douchecanoe', 'scumbag', 'dipstick',
  'asshat', 'asswipe', 'dumbfuck', 'shitbag', 'shitstain', 'jackshit',
  'goddamn', 'goddammit', 'damnit',
  'frig', 'frick', 'freaking', 'effing', 'motherloving',
  'craphead', 'dirtbag', 'sleazebag',
  'pervert', 'creep', 'freak', 'loser', 'moron', 'idiot', 'imbecile',
  'retard', 'retarded'
];

// Words that are always checked inside a message with the spaces removed,
// so "son of a bitch" is caught too. Only long words go here.
const COMPOUND_WORDS = [
  'sonofabitch', 'painintheass', 'motherfucker', 'clusterfuck',
  'douchecanoe', 'cocksucker'
];

// Words that are allowed even if they look like a listed word.
const ALLOWED_WORDS = new Set([]);

const WORD_SET = new Set(BAD_WORDS);
const SUFFIXES = ['s', 'es', 'ed', 'ing'];

// Common symbol and number swaps: sh!t, d@mn, $hit, 5hit
const LEET = { '@': 'a', '$': 's', '0': 'o', '1': 'i', '3': 'e', '4': 'a', '5': 's', '7': 't', '!': 'i', '+': 't' };

function matchWord(word) {
  if (!word || word.length < 3) return null;

  // "fuuuuck" -> "fuck", "assssss" -> "ass"
  const variants = new Set([
    word,
    word.replace(/(.)\1{2,}/g, '$1'),
    word.replace(/(.)\1{2,}/g, '$1$1')
  ]);

  for (const variant of variants) {
    if (ALLOWED_WORDS.has(variant)) continue;

    if (WORD_SET.has(variant)) return variant;

    for (const suffix of SUFFIXES) {
      if (variant.length - suffix.length >= 3 && variant.endsWith(suffix)) {
        const base = variant.slice(0, -suffix.length);

        if (WORD_SET.has(base) && !ALLOWED_WORDS.has(base)) return base;
      }
    }
  }

  return null;
}

// "d**n" style censoring: stars match any single letter.
function matchMasked(core) {
  const letters = core.replace(/[@$!+0-9]/g, c => LEET[c] ?? c);
  const real = letters.replace(/\*/g, '').length;

  if (letters.length < 3 || real < 2) return null;

  for (const word of BAD_WORDS) {
    if (word.length !== letters.length) continue;

    let ok = true;

    for (let i = 0; i < word.length; i++) {
      if (letters[i] !== '*' && letters[i] !== word[i]) {
        ok = false;
        break;
      }
    }

    if (ok) return word;
  }

  return null;
}

// Returns the bad word that was found, or null if the text is clean.
// Whole words only, so "class", "hello" and "assassin" are fine.
function findBadWord(input) {
  let text = String(input || '').toLowerCase();

  text = text
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[\u200b-\u200f\u2060\ufeff]/g, '')
    .replace(/https?:\/\/\S+/g, ' ')
    .replace(/<a?:\w+:\d+>/g, ' ')
    .replace(/<[@#&!]+\d+>/g, ' ');

  const tokens = text.split(/[^a-z0-9@$!+*]+/).filter(Boolean);

  for (const token of tokens) {
    const plain = token.replace(/[^a-z0-9]/g, '');
    const swapped = token
      .replace(/[@$!+0-9]/g, c => LEET[c] ?? c)
      .replace(/[^a-z0-9]/g, '');

    const hit = matchWord(plain) || matchWord(swapped);

    if (hit) return hit;

    const core = token.replace(/^\*+|\*+$/g, '');

    if (core.includes('*')) {
      const masked = matchMasked(core);

      if (masked) return masked;
    }
  }

  // Letters spread out like "f u c k" or "f.u.c.k"
  let run = '';

  for (const token of [...tokens, '']) {
    if (/^[a-z]$/.test(token)) {
      run += token;
      continue;
    }

    if (run.length >= 3) {
      const hit = matchWord(run);

      if (hit) return hit;
    }

    run = '';
  }

  // Long phrases written with spaces, like "son of a bitch"
  const squashed = text.replace(/[^a-z]/g, '');

  for (const word of COMPOUND_WORDS) {
    if (squashed.includes(word)) return word;
  }

  return null;
}

/* =========================================
   SPAM TRACKING
========================================= */

// Remembers each person's recent messages. Returns triggered: true when they
// posted in `channelLimit` different channels within `windowMs`.
function trackSpam(store, key, entry, now, channelLimit, windowMs) {
  const list = (store.get(key) || []).filter(item => now - item.t <= windowMs);

  list.push({ ...entry, t: now });
  store.set(key, list);

  const channels = new Set(list.map(item => item.channelId));

  return {
    triggered: channels.size >= channelLimit,
    entries: list,
    channelCount: channels.size
  };
}

function sweepSpam(store, now, windowMs) {
  for (const [key, list] of store) {
    const fresh = list.filter(item => now - item.t <= windowMs);

    if (fresh.length) store.set(key, fresh);
    else store.delete(key);
  }
}

/* =========================================
   SUSPICIOUS ACCOUNT SCORE
   A score at or above the limit sends the account to jail.
========================================= */

const DAY = 24 * 60 * 60 * 1000;
const LINK_PATTERN = /https?:\/\/|discord\.gg\/|discord(?:app)?\.com\/invite\/|discord\.gift\//i;
const SCAM_PATTERN = /free\s+nitro|nitro\s+(?:gift|giveaway|for\s+free)|claim\s+your\s+(?:gift|nft|prize|reward)|steam\s+gift|airdrop|gift\s+from\s+steam|you(?:'|’)?ve\s+(?:been\s+)?(?:gifted|selected)/i;

function hasFlagBit(bitfield, bit) {
  return Math.floor(Number(bitfield || 0) / (2 ** bit)) % 2 === 1;
}

function scoreSuspicion(input) {
  const now = input.now || Date.now();
  const content = String(input.content || '');
  const reasons = [];
  let score = 0;

  const hasLink = LINK_PATTERN.test(content);
  const accountAge = now - input.userCreatedAt;
  const joinedAgo = input.joinedAt ? now - input.joinedAt : Infinity;

  // Discord's own "likely spammer" mark on the account.
  if (hasFlagBit(input.userFlags, 20)) {
    score += 3;
    reasons.push('Discord marks this account as a likely spammer');
  }

  if (accountAge < 7 * DAY) {
    score += 1;
    reasons.push('Account is less than 7 days old');
  }

  if (!input.hasCustomAvatar) {
    score += 1;
    reasons.push('Account has no profile picture');
  }

  if (hasLink && joinedAgo < 10 * 60 * 1000) {
    score += 2;
    reasons.push('Posted a link within 10 minutes of joining');
  }

  if (/@everyone|@here/i.test(content) && hasLink) {
    score += 3;
    reasons.push('Pinged everyone with a link');
  }

  if (SCAM_PATTERN.test(content) && hasLink) {
    score += 3;
    reasons.push('Message looks like a scam or fake gift');
  }

  if ((input.mentionCount || 0) >= 5) {
    score += 2;
    reasons.push('Mentioned 5 or more people in one message');
  }

  return { score, reasons };
}

module.exports = {
  BAD_WORDS,
  findBadWord,
  trackSpam,
  sweepSpam,
  scoreSuspicion,
  hasFlagBit
};
