require('dotenv').config();

const {
  Client,
  GatewayIntentBits,
  Partials,
  EmbedBuilder,
  ActivityType,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  StringSelectMenuBuilder
} = require('discord.js');

const express = require('express');
const { neon } = require('@neondatabase/serverless');

const PREFIX = '!';
const PORT = Number(process.env.PORT || 3000);

const { bracketOf, winMatch, undoLast } = require('./bracket');
const HEAD_OFFICER_ROLE_ID = process.env.HEAD_OFFICER_ROLE_ID || '1554986440302133268';
const STAFF_ROLE_ID = process.env.STAFF_ROLE_ID || '1554986440302133268';
const EDITOR_ROLE_ID = process.env.EDITOR_ROLE_ID || '1554994344560164865';

const LOG_CHANNEL_ID = process.env.LOG_CHANNEL_ID || '1556810171416576090';
// Optional separate channels. Each falls back to LOG_CHANNEL_ID.
const COMMAND_LOG_CHANNEL_ID = process.env.COMMAND_LOG_CHANNEL_ID || LOG_CHANNEL_ID;
const ERROR_LOG_CHANNEL_ID = process.env.ERROR_LOG_CHANNEL_ID || LOG_CHANNEL_ID;
const SERVER_LOG_CHANNEL_ID = process.env.SERVER_LOG_CHANNEL_ID || LOG_CHANNEL_ID;
const INVASION_CHANNEL_ID = process.env.INVASION_CHANNEL_ID || '';

// Where !announce posts. Can be changed in Render with ANNOUNCEMENT_CHANNEL_ID.
const ANNOUNCEMENT_CHANNEL_ID = process.env.ANNOUNCEMENT_CHANNEL_ID || '1554988026336120873';

const INVITE_LINK = process.env.INVITE_LINK || 'https://discord.gg/DdUT2FDCQh';

const DATABASE_URL = process.env.DATABASE_URL;
if (!DATABASE_URL) throw new Error('DATABASE_URL is missing.');

const sql = neon(DATABASE_URL);

const SUPABASE_URL = (process.env.SUPABASE_URL || '').replace(/\/+$/, '');
const SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || '';

// Bot and website maintenance are switched separately.
let maintenanceMode = process.env.MAINTENANCE_MODE === 'true';
let siteMaintenance = maintenanceMode;
let databaseReady = false;

const STATES = {
  'Polar Peak': [
    'Frosty Falls', 'Penguin Peak', 'Icy Isles', 'Snowdrift', 'Polar Pines'
  ],
  'Glacier Grove': [
    'Crystal Cove', 'Frostbite Bay', 'Winterwood', 'Glacier Grove', 'Arctic Breeze'
  ],
  'Frostmore': [
    'Snowcap', 'Frozen Fjord', 'Chill Valley', 'Icicle Isle', 'Blizzard Bay'
  ],
  'Winterwild': [
    'Frostfall', 'Penguin Pines', 'Snowy Summit', 'Arctic Harbor', 'Crystal Glacier'
  ],
  'Northreach': [
    'Winter Wave', 'Frosty Harbor', 'Icebound', 'Snowstorm', 'Polar Point'
  ]
};

const LAND_PIECES = Object.values(STATES).flat();

let map = Object.fromEntries(
  LAND_PIECES.map(piece => [piece, 'Freeland'])
);

let armies = {
  _system: {
    month: new Date().toISOString().slice(0, 7),
    history: {}
  }
};

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent,
    GatewayIntentBits.GuildMembers,
    GatewayIntentBits.GuildModeration,
    GatewayIntentBits.GuildVoiceStates,
    GatewayIntentBits.DirectMessages
  ],
  // Partials let deletes, edits and leaves be logged even when the bot
  // had not cached the message or member (for example after a restart).
  partials: [Partials.Channel, Partials.Message, Partials.GuildMember]
});

const app = express();

app.disable('x-powered-by');
app.use(express.json({ limit: '1mb' }));

app.use((req, res, next) => {
  // Extra websites can be added in Render with the ALLOWED_ORIGINS
  // environment variable (comma separated), e.g. https://mysite.com
  const allowedOrigins = [
    'https://marter34.github.io',
    (process.env.SITE_URL || '').trim().replace(/^(https?:\/\/[^/]+).*$/, '$1'),
    ...(process.env.ALLOWED_ORIGINS || '')
      .split(',')
      .map(item => item.trim().replace(/\/+$/, ''))
      .filter(Boolean)
  ];
  const origin = req.headers.origin;

  // Any Cloudflare Pages address (https://something.pages.dev) is allowed.
  const isCloudflarePages =
    typeof origin === 'string' &&
    /^https:\/\/([a-z0-9-]+\.)*pages\.dev$/i.test(origin);

  if (allowedOrigins.includes(origin) || isCloudflarePages) {
    res.setHeader('Access-Control-Allow-Origin', origin);
  }

  res.setHeader('Vary', 'Origin');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');

  if (req.method === 'OPTIONS') return res.sendStatus(204);

  next();
});

// Blocks the API during an !end lockdown (see lockdown.js).
app.use((req, res, next) => lockdown.gate(req, res, next));

/* =========================================
   GENERAL HELPERS
========================================= */

function monthKey() {
  return new Date().toISOString().slice(0, 7);
}

function normalizeArmy(army = {}) {
  const leaders = Array.isArray(army.leaders)
    ? army.leaders
    : [];

  return {
    points: Math.max(0, Number(army.points ?? 1000)),
    land: Array.isArray(army.land) ? army.land : [],
    capital: typeof army.capital === 'string' ? army.capital : '',
    capitalPoints: Math.max(0, Number(army.capitalPoints) || 0),
    color: typeof army.color === 'string' &&
      /^#[0-9a-fA-F]{6}$/.test(army.color)
      ? army.color
      : '#3498db',
    link: typeof army.link === 'string' ? army.link : '',
    leaders,
    leaderId: typeof army.leaderId === 'string'
      ? army.leaderId
      : leaders[0] || ''
  };
}

function normalizeArmies(saved = {}) {
  const result = {
    _system: {
      month: saved?._system?.month || monthKey(),
      history: saved?._system?.history || {}
    }
  };

  for (const [name, army] of Object.entries(saved)) {
    if (name !== '_system') {
      result[name] = normalizeArmy(army);
    }
  }

  return result;
}

function findArmy(name) {
  if (!name) return null;

  return Object.keys(armies).find(nameKey =>
    nameKey !== '_system' &&
    nameKey.toLowerCase() === String(name).trim().toLowerCase()
  ) || null;
}

// Commands that accept `--force` to use armies that are not registered.
// It skips that check only. Role checks still apply.
const FORCE_FLAG = /[ \t]+--force[ \t]*$/gim;
const FORCE_COMMANDS = new Set(['tournament', 'war', 'treaty']);

function findArmyOrForced(name, force) {
  const found = findArmy(name);
  if (found || !force) return found;

  const typed = String(name || '').trim();

  // No mentions, so a forced name can never ping anyone.
  return typed && typed.length <= 100 && !/[@<`]/.test(typed) ? typed : null;
}

function findLandPiece(name) {
  if (!name) return null;

  return LAND_PIECES.find(piece =>
    piece.toLowerCase() === String(name).trim().toLowerCase()
  ) || null;
}

function findArmyLand(name) {
  return LAND_PIECES.filter(piece =>
    (map[piece] || 'Freeland').toLowerCase() === name.toLowerCase()
  );
}

function armyEntries() {
  return Object.entries(armies).filter(([name, army]) =>
    name !== '_system' &&
    army &&
    typeof army === 'object'
  );
}

function isHeadOfficer(member) {
  return Boolean(member?.roles?.cache?.has(HEAD_OFFICER_ROLE_ID));
}

function isStaff(member) {
  return Boolean(
    member?.roles?.cache?.has(STAFF_ROLE_ID) ||
    isHeadOfficer(member)
  );
}

function isEditor(member) {
  return Boolean(
    member?.roles?.cache?.has(EDITOR_ROLE_ID) ||
    isHeadOfficer(member)
  );
}

function canUseBot(member) {
  return !maintenanceMode || isHeadOfficer(member);
}

function syncArmyLand() {
  for (const [name, army] of armyEntries()) {
    army.land = findArmyLand(name);

    // One piece of land is the capital automatically. A capital that is
    // lost is cleared, so it has to be set again.
    if (army.land.length === 1) army.capital = army.land[0];
    else if (!army.land.includes(army.capital)) army.capital = '';
  }
}

function getCapitals() {
  return Object.fromEntries(
    armyEntries()
      .filter(([, army]) => army.capital)
      .map(([name, army]) => [name, army.capital])
  );
}

function getStateOwnership() {
  return Object.entries(STATES).map(([name, pieces]) => {
    const owners = pieces.map(piece => map[piece] || 'Freeland');
    const firstOwner = owners[0];

    const controlled = firstOwner !== 'Freeland' &&
      owners.every(owner =>
        owner.toLowerCase() === firstOwner.toLowerCase()
      );

    return {
      name,
      owner: controlled ? firstOwner : null,
      claimed: controlled,
      totalPieces: pieces.length,
      claimedPieces: owners.filter(owner =>
        owner.toLowerCase() !== 'freeland'
      ).length,
      pieces: pieces.map(piece => ({
        name: piece,
        owner: map[piece] || 'Freeland'
      }))
    };
  });
}

function getMapResponse() {
  return {
    success: true,
    database: databaseReady ? 'connected' : 'loading',
    maintenance: siteMaintenance,
    states: getStateOwnership(),
    land: LAND_PIECES.map(name => ({
      name,
      owner: map[name] || 'Freeland',
      state: Object.keys(STATES).find(state =>
        STATES[state].includes(name)
      )
    })),
    servers: LAND_PIECES.map(name => ({
      name,
      owner: map[name] || 'Freeland',
      state: Object.keys(STATES).find(state =>
        STATES[state].includes(name)
      )
    })),
    map: { ...map },
    capitals: getCapitals()
  };
}

function parseArguments(text) {
  return String(text || '').match(/"[^"]*"|'[^']*'|\S+/g)?.map(
    part => part.replace(/^["']|["']$/g, '')
  ) || [];
}

function armyListText() {
  const entries = armyEntries().sort((a, b) =>
    b[1].points - a[1].points
  );

  if (!entries.length) return 'No armies are registered.';

  return entries.map(([name, army], index) =>
    `**${index + 1}. ${name}** — ${army.points} points, ${findArmyLand(name).length} land pieces${army.capital ? `, capital: ${army.capital}` : ''}`
  ).join('\n');
}

// One capital point for each win. What they buy will be decided later.
// Does nothing for armies that are not registered.
function addCapitalPoints(name, amount = 1) {
  const existing = findArmy(name);
  if (!existing) return null;

  armies[existing].capitalPoints = Math.max(
    0,
    Number(armies[existing].capitalPoints || 0) + amount
  );

  return existing;
}

function addArmyPoints(name, amount) {
  const existing = findArmy(name);
  if (!existing) return null;

  armies[existing].points = Math.max(
    0,
    Number(armies[existing].points || 0) + amount
  );

  return existing;
}

function isValidInvite(url) {
  try {
    const parsed = new URL(url);

    return (
      parsed.protocol === 'https:' &&
      (
        parsed.hostname === 'discord.gg' ||
        parsed.hostname === 'www.discord.gg' ||
        parsed.hostname === 'discord.com' ||
        parsed.hostname === 'www.discord.com'
      )
    );
  } catch {
    return false;
  }
}

function getRankings() {
  return armyEntries()
    .sort((a, b) => b[1].points - a[1].points)
    .map(([name, army], index) => ({
      rank: index + 1,
      name,
      points: army.points,
      color: army.color,
      link: army.link,
      leaderId: army.leaderId || '',
      land: findArmyLand(name),
      landCount: findArmyLand(name).length
    }));
}

async function logAction(guild, text) {
  try {
    if (!guild || !LOG_CHANNEL_ID) return;

    const channel = await guild.channels
      .fetch(LOG_CHANNEL_ID)
      .catch(() => null);

    if (!channel?.isTextBased()) return;

    await channel.send({
      embeds: [
        new EmbedBuilder()
          .setColor('#3498db')
          .setDescription(String(text).slice(0, 4000))
          .setTimestamp()
      ]
    });
  } catch (error) {
    console.error('Logging error:', error);
  }
}

const COMMANDS = new Set([
  'help', 'invite', 'rules', 'statusreport', 'maintenance', 'map', 'states',
  'armies', 'capital', 'capitalpoints', 'end', 'profile', 'trophy', 'toptenreport', 'shop', 'buy', 'balance', 'daily', 'coins', 'claim', 'halloffame', 'hof', 'top10', 'lastmonth', 'latestnews', 'news', 'army', 'land',
  'points', 'battle', 'tournament', 'invasion', 'war', 'treaty', 'add', 'promote', 'demote',
  'warn', 'kick', 'ban', 'announce', 'penguintimes', 'clock', 'stats', 'review', 'approve', 'deny', 'hour', 'hours', 'excuse', 'unexcuse', 'cpj', 'cpab'
]);

// Sign-up guides, the same steps as the CPJ and CPAB pages on the website.
const SITE_ADDRESS = (process.env.SITE_URL || 'https://club-penguin-wargrounds.pages.dev')
  .trim().replace(/\/+$/, '');

const GUIDES = {
  cpj: {
    title: 'Club Penguin Wargrounds CPJ Guide',
    image: 'cpj-guide.png',
    steps: [
      '**1. Go to the CPJ website.** Visit https://play.cpjourney.net/, click Play Now and create a penguin.',
      '**2. Make an account.** Add a username, choose a color, make a password, repeat your password, add an email and check the boxes. We will never ask for your password.',
      '**3. Send your username to a staff member.** When you first join, your username is normally a "P" followed by a bunch of numbers. Give us both usernames: the one you picked and the "P" one.'
    ]
  },
  cpab: {
    title: 'Club Penguin Wargrounds CPAB Guide',
    image: 'cpab-guide.png?v=2',
    steps: [
      '**1. Go to the CPAB sign-up page.** Visit https://play.cpabattleground.com/create',
      '**2. Make an account.** Add a username and a (fake) email, make a password, repeat it, then finish the captcha. We will never ask for your password.',
      '**3. Get your account activated.** Send your username to a staff member, then wait for it to be activated.',
      '**4. Put your name in #cpab-verify.** After your account is activated, put your name in the #cpab-verify channel and wait to be let in.'
    ]
  }
};

async function sendLog(channelId, color, text) {
  try {
    if (!channelId || !client.isReady()) return;

    const channel = await client.channels.fetch(channelId);

    if (!channel?.isTextBased()) return;

    await channel.send({
      embeds: [
        new EmbedBuilder()
          .setColor(color)
          .setDescription(text.slice(0, 4000))
          .setTimestamp()
      ]
    });
  } catch (error) {
    // Console only, so a broken log channel cannot cause a logging loop.
    console.error('Logging error:', error);
  }
}

// Keeps secrets out of anything posted to Discord.
function redact(text) {
  return [
    process.env.DISCORD_TOKEN?.trim(),
    DATABASE_URL,
    SUPABASE_SERVICE_ROLE_KEY
  ]
    .filter(Boolean)
    .reduce((result, secret) => result.split(secret).join('[hidden]'), text);
}

// Prints an error to the console and posts a short version to Discord.
function logError(context, error) {
  console.error(`${context}:`, error);

  return sendLog(
    ERROR_LOG_CHANNEL_ID,
    '#e74c3c',
    `**${context}**\n${redact(String(error?.message || error)).slice(0, 1500)}`
  );
}

/* =========================================
   DATABASE
========================================= */

async function saveMap() {
  await sql`
    INSERT INTO bot_state (id, map, armies)
    VALUES (
      'main',
      ${JSON.stringify(map)}::jsonb,
      ${JSON.stringify(armies)}::jsonb
    )
    ON CONFLICT (id)
    DO UPDATE SET
      map = EXCLUDED.map,
      armies = EXCLUDED.armies,
      updated_at = NOW()
  `;
}

async function saveArmies() {
  await saveMap();
}

// Accepts only a normal https image link. Returns the clean link, or null.
function cleanThumbnailUrl(value) {
  try {
    const text = String(value || '').trim();

    if (!text || text.length > 500) return null;

    const url = new URL(text);

    if (url.protocol !== 'https:') return null;
    if (url.username || url.password) return null;

    return url.href;
  } catch {
    return null;
  }
}

// Turns "War, Treaty, #update" into ["war", "treaty", "update"].
// Up to 5 tags, each up to 20 letters, numbers, spaces or hyphens.
function cleanTags(text) {
  const raw = String(text || '').trim();

  if (!raw || /^(none|clear|remove)$/i.test(raw)) {
    return { tags: [] };
  }

  const tags = [];

  for (const part of raw.split(',')) {
    const tag = part.trim().replace(/^#+/, '').replace(/\s+/g, ' ').toLowerCase();

    if (!tag) continue;

    if (!/^[\p{L}\p{N}][\p{L}\p{N} -]{0,19}$/u.test(tag)) {
      return {
        error: 'Tags can use letters, numbers, spaces and hyphens, up to 20 characters each.'
      };
    }

    if (!tags.includes(tag)) tags.push(tag);
  }

  if (tags.length > 5) {
    return { error: 'You can add up to 5 tags.' };
  }

  return { tags };
}

// Cleans a TL;DR: plain short text, up to 300 characters.
function cleanTldr(text) {
  const value = String(text || '').replace(/\s+/g, ' ').trim();

  if (!value || /^(none|clear|remove)$/i.test(value)) {
    return { tldr: null };
  }

  if (value.length > 300) {
    return { error: 'The TL;DR can be up to 300 characters. Yours is ' + value.length + '.' };
  }

  return { tldr: value };
}

// Builds the text shown in the Discord embed: the TL;DR (if any) on top,
// then the article, trimmed to fit Discord's limit.
function buildNewsDescription(content, tldr) {
  const top = tldr ? `> **TL;DR:** ${tldr}\n\n` : '';
  const room = 4000 - top.length;

  const body = content.length > room
    ? content.slice(0, room - 60).trimEnd() + '…\n\n*Read the full article on the website.*'
    : content;

  return top + body;
}

// Reads the optional `--thumbnail LINK`, `--tags a, b, c` and `--tldr short summary`
// at the very end of a news post (in any order) and returns the text without them.
function parseNewsFlags(content) {
  const flagStart = /(?:^|\s)--(?:thumbnail|tags|tldr)[ \t]/gi;
  let match;

  while ((match = flagStart.exec(content)) !== null) {
    const tail = content.slice(match.index).trim();
    const parts = tail.split(/\s+(?=--(?:thumbnail|tags|tldr)\s)/i);
    const parsed = parts.map(part => part.match(/^--(thumbnail|tags|tldr)\s+([\s\S]+)$/i));

    // Only counts if the whole ending is made of options.
    if (parsed.some(item => !item)) continue;

    let thumbnail = null;
    let tags = [];
    let tldr = null;
    const seen = new Set();

    for (const item of parsed) {
      const name = item[1].toLowerCase();
      const value = item[2].trim();

      if (seen.has(name)) {
        return { error: `Use \`--${name}\` only once.` };
      }

      seen.add(name);

      if (name === 'thumbnail') {
        thumbnail = cleanThumbnailUrl(value);

        if (!thumbnail || /\s/.test(value)) {
          return {
            error: 'The thumbnail must be a normal `https://` image link (500 characters or less).'
          };
        }
      } else if (name === 'tags') {
        const result = cleanTags(value);

        if (result.error) return { error: result.error };

        tags = result.tags;
      } else {
        const result = cleanTldr(value);

        if (result.error) return { error: result.error };

        tldr = result.tldr;
      }
    }

    return {
      content: content.slice(0, match.index).trim(),
      thumbnail,
      tags,
      tldr
    };
  }

  return { content: content.trim(), thumbnail: null, tags: [], tldr: null };
}

// Reads `!announce Title | message --ping everyone` (title and ping are optional).
function parseAnnouncement(rawArgs) {
  let text = String(rawArgs || '').trim();
  let ping = null;

  const pingMatch = text.match(/(?:^|\s)--ping\s+(everyone|here)\s*$/i);

  if (pingMatch) {
    ping = pingMatch[1].toLowerCase();
    text = text.slice(0, pingMatch.index).trim();
  }

  let title = '';

  // A single | splits the title from the message. A double || is a spoiler.
  const separator = text.search(/(?<!\|)\|(?!\|)/);

  if (separator > 0 && text.slice(separator + 1).trim()) {
    title = text.slice(0, separator).trim().replace(/^["']|["']$/g, '');
    text = text.slice(separator + 1).trim();
  }

  if (!text) {
    return {
      error:
        'Usage: `!announce Your message`\n' +
        'With a title: `!announce Title | Your message`\n' +
        'To ping: add `--ping everyone` or `--ping here` at the end (Head Officers only).'
    };
  }

  if (title.length > 200) return { error: 'The title can be up to 200 characters.' };
  if (text.length > 4000) return { error: 'The announcement can be up to 4,000 characters.' };

  return { title, body: text, ping };
}

async function saveNewsItem(item) {
  return sql`
    INSERT INTO news (title, content, author, author_id, thumbnail, tags, tldr)
    VALUES (
      ${item.title},
      ${item.content},
      ${item.author},
      ${item.authorId},
      ${item.thumbnail || null},
      ${JSON.stringify(item.tags || [])}::jsonb,
      ${item.tldr || null}
    )
    RETURNING id
  `.then(rows => rows[0]?.id ?? null);
}

async function loadDatabaseData() {
  await sql`
    CREATE TABLE IF NOT EXISTS bot_state (
      id TEXT PRIMARY KEY,
      map JSONB NOT NULL DEFAULT '{}'::jsonb,
      armies JSONB NOT NULL DEFAULT '{}'::jsonb,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `;

  await sql`
    CREATE TABLE IF NOT EXISTS news (
      id BIGSERIAL PRIMARY KEY,
      title TEXT NOT NULL,
      content TEXT NOT NULL,
      author TEXT,
      author_id TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `;

  // Optional thumbnail link for news articles (older articles stay without one).
  await sql`
    ALTER TABLE news ADD COLUMN IF NOT EXISTS thumbnail TEXT
  `;

  // Optional tags for news articles, stored as a list like ["war", "treaty"].
  await sql`
    ALTER TABLE news ADD COLUMN IF NOT EXISTS tags JSONB NOT NULL DEFAULT '[]'::jsonb
  `;

  // Optional short summary shown above each article.
  await sql`
    ALTER TABLE news ADD COLUMN IF NOT EXISTS tldr TEXT
  `;

  // Remember where the embed was posted so deleting an article can remove it too.
  await sql`
    ALTER TABLE news ADD COLUMN IF NOT EXISTS channel_id TEXT
  `;

  await sql`
    ALTER TABLE news ADD COLUMN IF NOT EXISTS message_id TEXT
  `;

  await sql`
    CREATE TABLE IF NOT EXISTS community_events (
      id BIGSERIAL PRIMARY KEY,
      name TEXT NOT NULL,
      description TEXT NOT NULL,
      event_date TEXT NOT NULL,
      event_time TEXT NOT NULL,
      location TEXT NOT NULL,
      created_by TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `;

  await sql`
    CREATE TABLE IF NOT EXISTS tournaments (
      id BIGSERIAL PRIMARY KEY,
      name TEXT NOT NULL UNIQUE,
      participants JSONB NOT NULL DEFAULT '[]'::jsonb,
      winner TEXT,
      runner_up TEXT,
      status TEXT NOT NULL DEFAULT 'open',
      created_by TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `;

  // Match-by-match results for the live bracket on the website.
  await sql`
    ALTER TABLE tournaments ADD COLUMN IF NOT EXISTS bracket JSONB
  `;

  await sql`
    CREATE TABLE IF NOT EXISTS invasions (
      id BIGSERIAL PRIMARY KEY,
      army TEXT NOT NULL,
      target TEXT NOT NULL,
      event_date TEXT NOT NULL,
      event_time TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending',
      result TEXT,
      requested_by TEXT,
      reviewed_by TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `;

  await sql`
    CREATE TABLE IF NOT EXISTS diplomacy (
      id BIGSERIAL PRIMARY KEY,
      kind TEXT NOT NULL,
      army_one TEXT NOT NULL,
      army_two TEXT NOT NULL,
      terms TEXT,
      active BOOLEAN NOT NULL DEFAULT TRUE,
      created_by TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      ended_at TIMESTAMPTZ
    )
  `;

  // Keeps maintenance mode on even if the bot restarts.
  await sql`
    ALTER TABLE bot_state ADD COLUMN IF NOT EXISTS maintenance BOOLEAN NOT NULL DEFAULT FALSE
  `;

  await sql`
    ALTER TABLE bot_state ADD COLUMN IF NOT EXISTS site_maintenance BOOLEAN NOT NULL DEFAULT FALSE
  `;

  const rows = await sql`
    SELECT map, armies, maintenance, site_maintenance
    FROM bot_state
    WHERE id = 'main'
    LIMIT 1
  `;

  const saved = rows[0];

  if (saved?.map && typeof saved.map === 'object') {
    for (const piece of LAND_PIECES) {
      if (typeof saved.map[piece] === 'string') {
        map[piece] = saved.map[piece];
      }
    }
  }

  armies = normalizeArmies(saved?.armies || armies);

  if (saved?.maintenance === true) maintenanceMode = true;
  if (saved?.site_maintenance === true) siteMaintenance = true;

  for (const piece of LAND_PIECES) {
    const owner = map[piece];

    if (
      owner.toLowerCase() !== 'freeland' &&
      !findArmy(owner)
    ) {
      map[piece] = 'Freeland';
    } else if (owner.toLowerCase() !== 'freeland') {
      map[piece] = findArmy(owner);
    } else {
      map[piece] = 'Freeland';
    }
  }

  syncArmyLand();

  await saveMap();

  databaseReady = true;

  console.log('Neon loaded: map, armies, and land ownership.');
}

/* =========================================
   SUPABASE: EXISTING SCHEDULED INVASIONS
========================================= */

async function getScheduledInvasions() {
  if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
    return [];
  }

  try {
    const response = await fetch(
      `${SUPABASE_URL}/rest/v1/events?select=id,event_type,title,attacking_army,defending_army,target_server,event_time,description,status&status=eq.approved&order=event_time.asc&limit=50`,
      {
        headers: {
          apikey: SUPABASE_SERVICE_ROLE_KEY,
          Authorization: `Bearer ${SUPABASE_SERVICE_ROLE_KEY}`
        }
      }
    );

    if (!response.ok) {
      throw new Error(`Supabase returned ${response.status}`);
    }

    return await response.json();
  } catch (error) {
    logError('Invasion loading error', error);
    return [];
  }
}

/* =========================================
   WARS AND TREATIES
========================================= */

async function getActiveDiplomacy() {
  return sql`
    SELECT
      id,
      kind,
      army_one AS "armyOne",
      army_two AS "armyTwo",
      terms,
      created_at AS "createdAt"
    FROM diplomacy
    WHERE active
    ORDER BY created_at DESC
  `;
}

// Ends the active war or treaty between two armies, in either order.
async function endDiplomacy(kind, first, second) {
  const rows = await sql`
    UPDATE diplomacy
    SET active = FALSE, ended_at = NOW()
    WHERE active
      AND kind = ${kind}
      AND (
        (LOWER(army_one) = LOWER(${first}) AND LOWER(army_two) = LOWER(${second})) OR
        (LOWER(army_one) = LOWER(${second}) AND LOWER(army_two) = LOWER(${first}))
      )
    RETURNING id
  `;

  return rows.length > 0;
}

/* =========================================
   PUBLIC WEBSITE API — READ ONLY
========================================= */

app.get('/', (_req, res) => {
  res.json({
    success: true,
    service: 'Club Penguin Wargrounds API',
    status: databaseReady ? 'online' : 'loading'
  });
});

app.get('/api/health', (_req, res) => {
  res.json({
    success: true,
    database: databaseReady ? 'connected' : 'loading',
    maintenance: siteMaintenance,
    botMaintenance: maintenanceMode,
    invite: INVITE_LINK,
    timestamp: new Date().toISOString()
  });
});

app.get('/api/map', async (_req, res) => {
  if (!databaseReady) {
    return res.status(503).json({
      success: false,
      error: 'Database is loading.'
    });
  }

  const response = {
    ...getMapResponse(),
    invasions: await getScheduledInvasions()
  };

  // If this lookup fails the map still loads, just without wars.
  try {
    const records = await getActiveDiplomacy();
    response.wars = records.filter(item => item.kind === 'war');
    response.treaties = records.filter(item => item.kind === 'treaty');
  } catch (error) {
    logError('Diplomacy API error', error);
  }

  res.json(response);
});

// Running tournaments plus the three most recent finished ones.
app.get('/api/tournaments', async (_req, res) => {
  if (!databaseReady) {
    return res.status(503).json({ success: false });
  }

  try {
    const rows = await sql`
      (SELECT id, name, participants, bracket, status, winner, runner_up
       FROM tournaments WHERE status = 'open' ORDER BY id DESC LIMIT 10)
      UNION ALL
      (SELECT id, name, participants, bracket, status, winner, runner_up
       FROM tournaments WHERE status = 'completed' ORDER BY id DESC LIMIT 3)
    `;

    res.json({
      success: true,
      tournaments: rows.map(row => ({
        name: row.name,
        status: row.status,
        winner: row.winner,
        runnerUp: row.runner_up,
        rounds: bracketOf(row).rounds
      }))
    });
  } catch (error) {
    logError('Tournament API error', error);
    res.status(500).json({ success: false });
  }
});

app.get('/api/states', (_req, res) => {
  if (!databaseReady) {
    return res.status(503).json({ success: false });
  }

  res.json({
    success: true,
    states: getStateOwnership()
  });
});

app.get('/api/armies', (_req, res) => {
  if (!databaseReady) {
    return res.status(503).json({ success: false });
  }

  res.json({
    success: true,
    armies: armyEntries().map(([name, army]) => ({
      name,
      points: army.points,
      land: findArmyLand(name),
      capital: army.capital || '',
      color: army.color,
      link: army.link,
      leaders: army.leaders,
      leaderId: army.leaderId || '',
      controlledStates: getStateOwnership()
        .filter(state =>
          state.owner?.toLowerCase() === name.toLowerCase()
        )
        .map(state => state.name)
    })).sort((a, b) => b.points - a.points)
  });
});

app.get('/api/rankings', (_req, res) => {
  if (!databaseReady) {
    return res.status(503).json({ success: false });
  }

  res.json({
    success: true,
    rankings: getRankings()
  });
});

app.get('/api/rankings/:army', (req, res) => {
  if (!databaseReady) {
    return res.status(503).json({ success: false });
  }

  const name = findArmy(decodeURIComponent(req.params.army));

  if (!name) {
    return res.status(404).json({
      success: false,
      error: 'Army not found.'
    });
  }

  const ranking = getRankings().find(item => item.name === name);

  res.json({
    success: true,
    army: ranking
  });
});

app.get('/api/events', async (_req, res) => {
  try {
    const events = await sql`
      SELECT
        id,
        name,
        description,
        event_date AS "date",
        event_time AS "time",
        location,
        created_by AS "createdBy",
        created_at AS "createdAt"
      FROM community_events
      ORDER BY created_at DESC
      LIMIT 100
    `;

    res.json({
      success: true,
      events
    });
  } catch (error) {
    logError('Events API error', error);

    res.status(500).json({
      success: false,
      error: 'Could not load events.'
    });
  }
});

app.get('/api/news', async (_req, res) => {
  try {
    const news = await sql`
      SELECT
        id,
        title,
        content,
        author,
        author_id AS "authorId",
        thumbnail,
        tags,
        tldr,
        created_at AS "createdAt"
      FROM news
      ORDER BY created_at DESC
      LIMIT 20
    `;

    res.json({
      success: true,
      news
    });
  } catch (error) {
    logError('News API error', error);

    res.status(500).json({
      success: false,
      error: 'Could not load news.'
    });
  }
});

/* =========================================
   HELP COMMAND
========================================= */

// Each section is one choice in the !help dropdown.
const HELP_SECTIONS = [
  {
    id: 'general',
    name: 'General',
    emoji: '📜',
    commands: [
      '`!help` — Show commands',
      '`!rules` — View rules',
      '`!invite` — Get invite link',
      '`!cpj` — CPJ sign-up guide',
      '`!cpab` — CPAB sign-up guide',
      '`!statusreport` — View status',
      '`!map` — View land ownership',
      '`!states` — View state ownership',
      '`!armies` — View armies',
      '`!capital` — View capitals',
      '`!daily` / `!balance` — Collect and check coins',
      '`!shop` / `!buy item` — Spend coins',
      '`!halloffame` — View the Hall of Fame',
      '`!capitalpoints` — View capital points',
      '`!profile "Army"` — Army profile link',
      '`!top10` — Army leaderboard',
      '`!lastmonth` — Previous leaderboard',
      '`!latestnews` — Recent news'
    ]
  },
  {
    id: 'leaders',
    name: 'Army Leaders',
    emoji: '⚔️',
    commands: [
      '`!capital "Army" "Land"` — Set your capital',
      '`!toptenreport` — Send your top ten report',
      '`!claim "Event" @members` — Event coins (attach proof)',
      '`!profile symbol "Army"` / `!profile flag "Army"` — Attach an image',
      '`!profile remove flag|symbol "Army"`',
      '`!invasion schedule "Army" "Target" "Date" "Time"`'
    ]
  },
  {
    id: 'officers',
    name: 'Head Officers',
    emoji: '👑',
    commands: [
      '`!army register "Name" #HEX LeaderID DiscordLink`',
      '`!army remove "Army Name"`',
      '`!land add "Land Name" "Army Name"`',
      '`!land remove "Land Name"`',
      '`!capitalpoints add|remove "Army" 1`',
      '`!war end "Army 1" "Army 2" "Winner"`',
      '`!coins add|remove @member 25 "Reason"`',
      '`!hof add` / `!hof list` / `!hof remove ID`',
      '`!trophy add "Army" "Trophy"` / `!trophy list "Army"` / `!trophy remove ID`',
      '`!points "Army Name" amount`',
      '`!battle "Army Name" win|loss|tie`',
      '`!tournament "Name" "Army 1" "Army 2"`',
      '`!tournament add Name` then one `Army A vs Army B` per line — Post a bracket',
      '`!tournament win "Name" "Army"` — Report a match winner (updates the live bracket)',
      '`!tournament undo "Name"` — Take back the last match result',
      '`!tournament delete "Name"` — Delete a tournament',
      '`!tournament record "Name" "Winner" "Runner-up"`',
      '`!invasion result "Army" "Target" won|lost`',
      '`!war declare|end "Army 1" "Army 2"`',
      '`!treaty sign "Army 1" "Army 2" "Terms"`',
      '`!treaty end "Army 1" "Army 2"`',
      '`!add event "Name" "Description" "Date" "Time" "Location"`',
      '`!maintenance on|off [bot|site|both]`',
      'Add `--force` to the end of a tournament, war or treaty command to use unregistered armies.'
    ]
  },
  {
    id: 'staff',
    name: 'Staff',
    emoji: '🛡️',
    commands: [
      '`!clock in` / `!clock out` — Track your shift',
      '`!stats [@user]` — View staff hours and points',
      '`!review` / `!approve #` / `!deny #` — Check extra hours (higher-ups)',
      '`!hour required` — Required hours this week',
      '`!hour required split 6` / `all 2` / `@user 2` — Set hours (higher-ups)',
      '`!excuse @user` / `!unexcuse @user` — Higher-ups',
      '`!warn @user reason`',
      '`!kick @user reason`',
      '`!ban @user reason`',
      '`!promote @user @role`',
      '`!demote @user @role`',
      '',
      '`!jail @user reason` — Send someone to jail',
      '`!unjail @user` — Release someone from jail',
      '`!jail list` — See who is in jail',
      '`!setupjail` — Set up jail (Head Officers, deletes itself)',
      '',
      '`!announce Title | message` — Post an announcement (Staff; add `--ping everyone` for Head Officers)'
    ]
  },
  {
    id: 'editors',
    name: 'Editors',
    emoji: '📰',
    commands: [
      '`!news Title | Content`',
      '`!news Title | Content --thumbnail https://image-link` — with a thumbnail',
      '`!news Title | Content --tldr short summary` — add a TL;DR (up to 300 characters)',
      '`!news tldr ID new summary` — change the TL;DR later (`none` removes it)',
      '`!news Title | Content --tags war, treaty` — add tags (up to 5)',
      '`!news tags ID war, treaty` — change tags later (`none` clears them)',
      '`!news list` — Show recent articles with ID numbers',
      '`!news delete ID` — Delete an article',
      '`!penguintimes Title | Written version` — new issue (attach an image)',
      '`!penguintimes list` / `!penguintimes delete ID`'
    ]
  }
];

function helpView(sectionId, ownerId) {
  const section = HELP_SECTIONS.find(item => item.id === sectionId) || HELP_SECTIONS[0];

  const embed = new EmbedBuilder()
    .setColor('#3498db')
    .setTitle(`${section.emoji} ${section.name} Commands`)
    .setDescription(section.commands.join('\n'))
    .setFooter({ text: 'Club Penguin Wargrounds • Pick a section below' });

  const menu = new StringSelectMenuBuilder()
    .setCustomId(`help_menu:${ownerId}`)
    .setPlaceholder('Choose a section')
    .addOptions(HELP_SECTIONS.map(item => ({
      label: item.name,
      value: item.id,
      emoji: item.emoji,
      default: item.id === section.id
    })));

  return { embeds: [embed], components: [new ActionRowBuilder().addComponents(menu)] };
}

async function sendHelp(message) {
  await message.reply(helpView('general', message.author.id));
}

client.on('interactionCreate', async interaction => {
  try {
    if (!interaction.isStringSelectMenu() || !interaction.customId.startsWith('help_menu:')) return;

    const ownerId = interaction.customId.split(':')[1];
    const view = helpView(interaction.values[0], ownerId);

    // Other people get their own private copy, so the menu is not changed under its owner.
    if (interaction.user.id !== ownerId) {
      return await interaction.reply({ embeds: view.embeds, ephemeral: true });
    }

    await interaction.update(view);
  } catch (error) {
    logError('Help menu error', error);
  }
});

/* =========================================
   SERVER LOGS
========================================= */

// Posts only events from the server that owns the log channel, so activity
// in other servers is never copied into it.
async function serverLog(guild, color, text) {
  try {
    if (!guild || !SERVER_LOG_CHANNEL_ID) return;

    const channel = guild.channels.cache.get(SERVER_LOG_CHANNEL_ID);

    if (!channel?.isTextBased()) return;

    await channel.send({
      embeds: [
        new EmbedBuilder()
          .setColor(color)
          .setDescription(text.slice(0, 4000))
          .setTimestamp()
      ]
    });
  } catch (error) {
    console.error('Logging error:', error);
  }
}

function userLabel(user) {
  return user ? `${user.tag} (<@${user.id}>)` : 'Unknown user';
}

function quote(message) {
  const text = message.content || '';
  const files = [...(message.attachments?.values() || [])].map(file => file.name);

  return [
    text ? text.slice(0, 1500) : '*(no text)*',
    files.length ? `Attachments: ${files.join(', ').slice(0, 200)}` : ''
  ].filter(Boolean).join('\n');
}

client.on('guildMemberAdd', member => serverLog(
  member.guild,
  '#2ecc71',
  `**Member joined:** ${userLabel(member.user)}\nAccount created <t:${Math.floor(member.user.createdTimestamp / 1000)}:R>`
));

client.on('guildMemberRemove', member => serverLog(
  member.guild,
  '#e67e22',
  `**Member left:** ${userLabel(member.user)}`
));

client.on('guildBanAdd', ban => serverLog(
  ban.guild,
  '#e74c3c',
  `**Member banned:** ${userLabel(ban.user)}`
));

client.on('guildBanRemove', ban => serverLog(
  ban.guild,
  '#2ecc71',
  `**Member unbanned:** ${userLabel(ban.user)}`
));

client.on('messageDelete', message => {
  if (message.author?.bot || /^!end\b/i.test(message.content || '')) return;

  return serverLog(
    message.guild,
    '#e74c3c',
    message.partial
      ? `**Message deleted** in <#${message.channelId}>\n*Sent before the bot last started, or no longer cached, so the author and text are unavailable.*`
      : `**Message deleted** in <#${message.channelId}>\nAuthor: ${userLabel(message.author)}\n${quote(message)}`
  );
});

client.on('messageDeleteBulk', (messages, channel) => serverLog(
  channel.guild,
  '#e74c3c',
  `**${messages.size} messages bulk deleted** in <#${channel.id}>`
));

client.on('messageUpdate', async (before, after) => {
  try {
    // Discord also sends this for link previews and pins; skip those.
    if (!after.editedTimestamp) return;
    if (!before.partial && before.content === after.content) return;

    const message = after.partial ? await after.fetch() : after;

    if (message.author?.bot) return;
    if ([before.content, message.content].some(text => /^!end\b/i.test(text || ''))) return;

    await serverLog(
      message.guild,
      '#f1c40f',
      `**Message edited** in <#${message.channelId}> ([jump](${message.url}))\nAuthor: ${userLabel(message.author)}\n**Before:** ${before.partial ? '*unavailable*' : quote(before)}\n**After:** ${quote(message)}`
    );
  } catch (error) {
    logError('Message edit logging error', error);
  }
});

client.on('guildMemberUpdate', (before, after) => {
  // Without the old member there is nothing to compare against.
  if (before.partial) return;

  const changes = [];

  if (before.nickname !== after.nickname) {
    changes.push(`Nickname: ${before.nickname || '*none*'} → ${after.nickname || '*none*'}`);
  }

  const added = after.roles.cache.filter(role => !before.roles.cache.has(role.id));
  const removed = before.roles.cache.filter(role => !after.roles.cache.has(role.id));

  if (added.size) changes.push(`Roles added: ${added.map(role => role.name).join(', ')}`);
  if (removed.size) changes.push(`Roles removed: ${removed.map(role => role.name).join(', ')}`);

  if (before.communicationDisabledUntilTimestamp !== after.communicationDisabledUntilTimestamp) {
    changes.push(after.isCommunicationDisabled()
      ? `Timed out until <t:${Math.floor(after.communicationDisabledUntilTimestamp / 1000)}:f>`
      : 'Timeout removed');
  }

  if (!changes.length) return;

  return serverLog(
    after.guild,
    '#9b59b6',
    `**Member updated:** ${userLabel(after.user)}\n${changes.join('\n')}`
  );
});

client.on('channelCreate', channel => serverLog(
  channel.guild, '#2ecc71', `**Channel created:** ${channel.name}`
));

client.on('channelDelete', channel => serverLog(
  channel.guild, '#e74c3c', `**Channel deleted:** ${channel.name}`
));

client.on('roleCreate', role => serverLog(
  role.guild, '#2ecc71', `**Role created:** ${role.name}`
));

client.on('roleDelete', role => serverLog(
  role.guild, '#e74c3c', `**Role deleted:** ${role.name}`
));

client.on('voiceStateUpdate', (before, after) => {
  // Ignore mute, deafen and streaming changes.
  if (before.channelId === after.channelId) return;

  const who = userLabel(after.member?.user);
  let text = `**Voice:** ${who} moved from <#${before.channelId}> to <#${after.channelId}>`;

  if (!before.channelId) text = `**Voice:** ${who} joined <#${after.channelId}>`;
  if (!after.channelId) text = `**Voice:** ${who} left <#${before.channelId}>`;

  return serverLog(after.guild, '#3498db', text);
});

/* =========================================
   INVASION APPROVAL BUTTONS
========================================= */

async function handleInvasionButton(interaction) {
  if (!interaction.isButton()) return;

  if (
    !interaction.customId.startsWith('invasion_approve_') &&
    !interaction.customId.startsWith('invasion_reject_')
  ) {
    return;
  }

  if (!isHeadOfficer(interaction.member)) {
    return interaction.reply({
      content: 'Only Head Officers can approve or reject invasions.',
      ephemeral: true
    });
  }

  const approved = interaction.customId.startsWith('invasion_approve_');
  const invasionId = Number(
    interaction.customId.replace(
      approved ? 'invasion_approve_' : 'invasion_reject_',
      ''
    )
  );

  if (!Number.isInteger(invasionId)) {
    return interaction.reply({
      content: 'Invalid invasion request.',
      ephemeral: true
    });
  }

  const rows = await sql`
    SELECT id, army, target, event_date, event_time, status
    FROM invasions
    WHERE id = ${invasionId}
    LIMIT 1
  `;

  const invasion = rows[0];

  if (!invasion || invasion.status !== 'pending') {
    return interaction.reply({
      content: 'This invasion request has already been reviewed or does not exist.',
      ephemeral: true
    });
  }

  const newStatus = approved ? 'approved' : 'rejected';

  await sql`
    UPDATE invasions
    SET
      status = ${newStatus},
      reviewed_by = ${interaction.user.id}
    WHERE id = ${invasionId}
  `;

  const updatedEmbed = EmbedBuilder.from(interaction.message.embeds[0])
    .setColor(approved ? '#2ecc71' : '#e74c3c')
    .addFields({
      name: 'Decision',
      value: `${approved ? 'Approved' : 'Rejected'} by ${interaction.user.tag}`
    });

  await interaction.update({
    embeds: [updatedEmbed],
    components: []
  });

  await logAction(
    interaction.guild,
    `${interaction.user.tag} ${newStatus} invasion #${invasionId}: ${invasion.army} → ${invasion.target}.`
  );
}

client.on('interactionCreate', async interaction => {
  try {
    await handleInvasionButton(interaction);
  } catch (error) {
    logError('Invasion button error', error);

    if (!interaction.replied && !interaction.deferred) {
      await interaction.reply({
        content: 'Something went wrong while processing that request.',
        ephemeral: true
      }).catch(() => {});
    }
  }
});

/* =========================================
   DISCORD COMMANDS
========================================= */

client.on('messageCreate', async message => {
  try {
    if (message.author.bot || !message.guild) return;
    if (!message.content.startsWith(PREFIX)) return;

    const content = message.content.slice(PREFIX.length).trim();
    const firstSpace = content.indexOf(' ');

    const command = (
      firstSpace === -1
        ? content
        : content.slice(0, firstSpace)
    ).toLowerCase();

    const rawArgs = firstSpace === -1
      ? ''
      : content.slice(firstSpace + 1);

    const force =
      FORCE_COMMANDS.has(command) && rawArgs.search(FORCE_FLAG) !== -1;

    const args = parseArguments(
      force ? rawArgs.replace(FORCE_FLAG, '') : rawArgs
    );

    // Logs every known command, including ones that are then refused.
    // Arguments are left out to keep the log short.
    if (COMMANDS.has(command)) {
      sendLog(
        COMMAND_LOG_CHANNEL_ID,
        '#95a5a6',
        `${message.author.tag} used \`!${command}\` in <#${message.channel.id}>.`
      );
    }

    // Emergency lockdown. Works during maintenance too.
    if (command === 'end') {
      return await lockdown.end(message, rawArgs);
    }

    if (!canUseBot(message.member)) {
      return message.reply(
        'Club Penguin Wargrounds is currently in maintenance mode.'
      );
    }

    if (
      !databaseReady &&
      !['help', 'rules', 'invite', 'statusreport'].includes(command)
    ) {
      return message.reply(
        'The database is loading. Try again shortly.'
      );
    }

    /* STAFF TIME CLOCK */

    if (['clock', 'stats', 'review', 'approve', 'deny'].includes(command)) {
      return await require('./timeclock').handleTimeClock({
        message, command, args, sql, isStaff, isHeadOfficer
      });
    }

    /* REQUIRED HOURS */

    if (['hour', 'hours', 'excuse', 'unexcuse'].includes(command)) {
      return await require('./quota').handleQuota({
        message, command, args, sql, isStaff, isHeadOfficer
      });
    }

    /* PENGUIN TIMES */

    if (command === 'penguintimes') {
      return await penguinTimes.handle(message, rawArgs);
    }

    /* HELP */

    if (command === 'help') {
      return sendHelp(message);
    }

    /* INVITE */

    if (command === 'cpj' || command === 'cpab') {
      const guide = GUIDES[command];

      return message.reply({
        embeds: [
          new EmbedBuilder()
            .setColor('#ffd21e')
            .setTitle(guide.title)
            .setURL(`${SITE_ADDRESS}/${command}.html`)
            .setDescription(guide.steps.join('\n\n'))
            .setImage(`${SITE_ADDRESS}/${guide.image}`)
        ]
      });
    }

    if (command === 'invite') {
      return message.reply(`Join Club Penguin Wargrounds: ${INVITE_LINK}`);
    }

    /* RULES */

    if (command === 'rules') {
      return message.reply({
        embeds: [
          new EmbedBuilder()
            .setColor('#3498db')
            .setTitle('Club Penguin Wargrounds Rules')
            .setDescription([
              '1. Treat everyone respectfully.',
              '2. No harassment or threats.',
              '3. Do not spam or disrupt events.',
              '4. Keep battles and invasions honest.',
              '5. Do not fake attendance or results.',
              '6. Follow staff instructions.',
              '7. Do not exploit bots, APIs, or websites.',
              '8. Contact leadership about unfair decisions.'
            ].join('\n'))
        ]
      });
    }

    /* STATUS */

    if (command === 'statusreport') {
      return message.reply({
        embeds: [
          new EmbedBuilder()
            .setColor(databaseReady ? '#2ecc71' : '#e67e22')
            .setTitle('Club Penguin Wargrounds Status')
            .addFields(
              {
                name: 'Bot',
                value: client.isReady() ? 'Online' : 'Starting',
                inline: true
              },
              {
                name: 'Database',
                value: databaseReady ? 'Connected' : 'Loading',
                inline: true
              },
              {
                name: 'Mode',
                value: maintenanceMode ? 'Maintenance' : 'Operational',
                inline: true
              }
            )
            .setTimestamp()
        ]
      });
    }

    /* MAINTENANCE */

    if (command === 'maintenance') {
      if (!isHeadOfficer(message.member)) {
        return message.reply(
          'Only Head Officers can change maintenance mode.'
        );
      }

      const words = args.map(word => word.toLowerCase());
      const setting = words.find(word => ['on', 'off'].includes(word));
      const target =
        words.find(word => ['bot', 'site', 'both'].includes(word)) || 'both';

      if (!setting || words.length > 2 || (words.length === 2 &&
          !words.some(word => ['bot', 'site', 'both'].includes(word)))) {
        return message.reply(
          'Use `!maintenance on` or `!maintenance off`, then `bot`, `site` or `both`. ' +
          'Example: `!maintenance on site`.'
        );
      }

      if (target !== 'site') maintenanceMode = setting === 'on';
      if (target !== 'bot') siteMaintenance = setting === 'on';

      await sql`
        UPDATE bot_state
        SET maintenance = ${maintenanceMode}, site_maintenance = ${siteMaintenance}
        WHERE id = 'main'
      `;

      await logAction(
        message.guild,
        `${message.author.tag} changed maintenance mode to ${setting} (${target}).`
      );

      updateBotPresence();

      return message.reply(
        `Maintenance mode — Bot: **${maintenanceMode ? 'ON' : 'OFF'}**, ` +
        `Website: **${siteMaintenance ? 'ON' : 'OFF'}**.`
      );
    }

    /* MAP */

    if (command === 'map') {
      return message.reply({
        embeds: [
          new EmbedBuilder()
            .setColor('#3498db')
            .setTitle('Club Penguin Wargrounds — Land Ownership')
            .setDescription(
              LAND_PIECES.map(piece =>
                `**${piece}** — ${map[piece] || 'Freeland'}${armies[map[piece]]?.capital === piece ? ' 👑' : ''}`
              ).join('\n').slice(0, 4000)
            )
        ]
      });
    }

    /* STATES */

    if (command === 'states') {
      return message.reply({
        embeds: [
          new EmbedBuilder()
            .setColor('#3498db')
            .setTitle('State Control')
            .setDescription(
              getStateOwnership().map(state =>
                `**${state.name}** — ${state.owner || 'Contested / Unclaimed'} (${state.claimedPieces}/${state.totalPieces} pieces claimed)`
              ).join('\n')
            )
        ]
      });
    }

    /* ARMIES */

    if (command === 'armies') {
      return message.reply({
        embeds: [
          new EmbedBuilder()
            .setColor('#3498db')
            .setTitle('Registered Armies')
            .setDescription(armyListText().slice(0, 4000))
        ]
      });
    }

    /* SHOP AND COINS (see shop.js) */

    if (['shop', 'buy', 'balance', 'daily', 'coins', 'claim', 'halloffame', 'hof'].includes(command)) {
      return await shop.handle(command, message, args);
    }

    /* TOP TEN REPORTS */

    if (command === 'toptenreport') {
      return await topTenReport.handle(message, args);
    }

    /* ARMY PROFILES */

    if (command === 'profile') {
      return await profiles.profileCommand(message, args);
    }

    if (command === 'trophy') {
      return await profiles.trophyCommand(message, args);
    }

    /* CAPITAL POINTS */

    if (command === 'capitalpoints') {
      const action = (args[0] || '').toLowerCase();

      if (!action) {
        const list = armyEntries()
          .filter(([, army]) => army.capitalPoints)
          .sort((a, b) => b[1].capitalPoints - a[1].capitalPoints)
          .map(([name, army]) => `👑 **${name}** — ${army.capitalPoints}`)
          .join('\n');

        return message.reply((list || 'No army has capital points yet.').slice(0, 1900));
      }

      if (!isHeadOfficer(message.member)) {
        return message.reply('Only Head Officers can change capital points.');
      }

      const name = findArmy(args[1]);
      const amount = Number(args[2] || 1);

      if (!['add', 'remove'].includes(action) || !name ||
          !Number.isInteger(amount) || amount < 1 || amount > 1000) {
        return message.reply('Use `!capitalpoints add "Army" 1` or `!capitalpoints remove "Army" 1`.');
      }

      addCapitalPoints(name, action === 'add' ? amount : -amount);
      await saveArmies();
      await logAction(message.guild, `${message.author.tag} used capitalpoints ${action} ${amount} on ${name}.`);

      return message.reply(`👑 **${name}** now has ${armies[name].capitalPoints} capital points.`);
    }

    /* CAPITALS */

    if (command === 'capital') {
      if (!args.length) {
        const list = Object.entries(getCapitals())
          .map(([name, land]) => `👑 **${name}** — ${land}`)
          .join('\n');

        return message.reply(
          (list || 'No capitals yet.').slice(0, 1800) +
          '\n\nSet one with `!capital "Army Name" "Land Name"`.'
        );
      }

      const name = findArmy(args[0]);
      const piece = findLandPiece(args.slice(1).join(' '));

      if (!name || !piece) {
        return message.reply('Use `!capital "Army Name" "Land Name"`.');
      }

      const army = armies[name];
      const isLeader = army.leaderId === message.author.id ||
        army.leaders.includes(message.author.id);

      if (!isLeader && !isHeadOfficer(message.member)) {
        return message.reply('Only that army\'s leader or a Head Officer can set its capital.');
      }

      if (!findArmyLand(name).includes(piece)) {
        return message.reply(`**${name}** does not own **${piece}**.`);
      }

      // A capital under invasion is locked until the result is recorded.
      if (army.capital && army.capital !== piece) {
        const underAttack = await sql`
          SELECT id FROM invasions
          WHERE LOWER(target) = LOWER(${army.capital})
            AND status = 'approved'
            AND result IS NULL
          LIMIT 1
        `;

        if (underAttack.length) {
          return message.reply(
            `**${army.capital}** is under invasion, so **${name}** cannot change its capital until the result is recorded.`
          );
        }
      }

      army.capital = piece;
      await saveArmies();
      await logAction(message.guild, `${message.author.tag} set ${name}'s capital to ${piece}.`);

      return message.reply(`👑 **${piece}** is now the capital of **${name}**.`);
    }

    /* TOP 10 */

    if (command === 'top10') {
      const top = armyEntries()
        .sort((a, b) => b[1].points - a[1].points)
        .slice(0, 10);

      return message.reply({
        embeds: [
          new EmbedBuilder()
            .setColor('#f1c40f')
            .setTitle('Army Top 10')
            .setDescription(
              top.length
                ? top.map(([name, army], index) =>
                    `**${index + 1}. ${name}** — ${army.points} points`
                  ).join('\n')
                : 'No armies are registered.'
            )
        ]
      });
    }

    /* LAST MONTH */

    if (command === 'lastmonth') {
      const previous = new Date();

      previous.setUTCDate(1);
      previous.setUTCMonth(previous.getUTCMonth() - 1);

      const key = previous.toISOString().slice(0, 7);
      const history = armies._system?.history?.[key];

      if (!history || !Object.keys(history).length) {
        return message.reply(`No leaderboard saved for ${key}.`);
      }

      return message.reply({
        embeds: [
          new EmbedBuilder()
            .setColor('#9b59b6')
            .setTitle(`Previous Month — ${key}`)
            .setDescription(
              Object.entries(history)
                .sort((a, b) => Number(b[1]) - Number(a[1]))
                .slice(0, 10)
                .map(([name, points], index) =>
                  `**${index + 1}. ${name}** — ${points} points`
                )
                .join('\n')
            )
        ]
      });
    }

    /* LATEST NEWS */

    if (command === 'latestnews') {
      const items = await sql`
        SELECT title, content, thumbnail
        FROM news
        ORDER BY created_at DESC
        LIMIT 5
      `;

      if (!items.length) {
        return message.reply('There are no news reports yet.');
      }

      const latestNewsEmbed = new EmbedBuilder()
        .setColor('#3498db')
        .setTitle('Latest Club Penguin Wargrounds News')
        .setDescription(
          items.map(item =>
            `**${String(item.title || 'Untitled').slice(0, 200)}**\n${String(item.content || '').slice(0, 700)}`
          ).join('\n\n').slice(0, 4000)
        );

      // Shows the newest article's thumbnail, if it has one.
      const newestThumbnail = cleanThumbnailUrl(items[0].thumbnail);

      if (newestThumbnail) latestNewsEmbed.setThumbnail(newestThumbnail);

      return message.reply({ embeds: [latestNewsEmbed] });
    }

    /* ANNOUNCEMENTS */

    if (command === 'announce') {
      if (!isStaff(message.member)) {
        return message.reply('Only staff can make announcements.');
      }

      const parsed = parseAnnouncement(rawArgs);

      if (parsed.error) {
        return message.reply(parsed.error);
      }

      if (parsed.ping && !isHeadOfficer(message.member)) {
        return message.reply('Only Head Officers can ping everyone or here.');
      }

      const channel = await client.channels
        .fetch(ANNOUNCEMENT_CHANNEL_ID)
        .catch(() => null);

      if (!channel?.isTextBased()) {
        return message.reply(
          'I cannot find the announcement channel. Check that I can see it.'
        );
      }

      const announcement = new EmbedBuilder()
        .setColor('#ffda48')
        .setAuthor({
          name: message.member?.displayName || message.author.username,
          iconURL: message.author.displayAvatarURL()
        })
        .setTitle(`📢 ${parsed.title || 'Announcement'}`)
        .setDescription(parsed.body)
        .setFooter({ text: 'Club Penguin Wargrounds • Announcement' })
        .setTimestamp();

      try {
        await channel.send({
          content: parsed.ping ? `@${parsed.ping}` : undefined,
          embeds: [announcement],
          allowedMentions: parsed.ping ? { parse: ['everyone'] } : { parse: [] }
        });
      } catch (error) {
        console.error('Could not post the announcement:', error);

        return message.reply(
          'I could not post in the announcement channel. Check that I can view it, send messages and embed links there.'
        );
      }

      await logAction(
        message.guild,
        `${message.author.tag} posted an announcement in <#${channel.id}>` +
        (parsed.title ? `: ${parsed.title}` : '.')
      );

      // Remove the command message (needs Manage Messages), then confirm briefly.
      const removed = await message.delete().then(() => true).catch(() => false);

      const confirmation = await message.channel.send(
        `Announcement posted in <#${channel.id}>.`
      ).catch(() => null);

      if (confirmation && removed) {
        setTimeout(() => confirmation.delete().catch(() => {}), 8000);
      }

      return;
    }

    /* NEWS PUBLISHING */

    if (command === 'news') {
      if (!isEditor(message.member)) {
        return message.reply(
          'You need the Editor or Head Officer role.'
        );
      }

      /* LIST NEWS (shows the ID numbers) */

      if (/^list\s*$/i.test(rawArgs.trim())) {
        const recent = await sql`
          SELECT id, title, author, tags
          FROM news
          ORDER BY created_at DESC
          LIMIT 10
        `;

        if (!recent.length) {
          return message.reply('There are no news articles yet.');
        }

        return message.reply({
          embeds: [
            new EmbedBuilder()
              .setColor('#ffda48')
              .setTitle('Recent news articles')
              .setDescription(
                recent.map(item =>
                  `**#${item.id}** — ${String(item.title).slice(0, 100)} *(by ${item.author || 'unknown'})*` +
                  (Array.isArray(item.tags) && item.tags.length ? ` — ${item.tags.map(tag => `\`${tag}\``).join(' ')}` : '')
                ).join('\n')
              )
              .setFooter({ text: 'Delete: !news delete ID  •  Change tags: !news tags ID war, treaty' })
          ]
        });
      }

      /* CHANGE THE TL;DR OF AN EXISTING ARTICLE */

      const tldrMatch = !rawArgs.includes('|') &&
        rawArgs.trim().match(/^tldr\s+#?(\d+)\s*([\s\S]*)$/i);

      if (tldrMatch) {
        const newsId = tldrMatch[1];
        const result = cleanTldr(tldrMatch[2]);

        if (result.error) {
          return message.reply(result.error);
        }

        const found = await sql`
          SELECT id, title, content, channel_id, message_id
          FROM news
          WHERE id = ${newsId}
        `;

        if (!found.length) {
          return message.reply(
            `I could not find news article #${newsId}. Use \`!news list\` to see the ID numbers.`
          );
        }

        const article = found[0];

        await sql`
          UPDATE news
          SET tldr = ${result.tldr}
          WHERE id = ${newsId}
        `;

        // Also update the embed in Discord, if it still exists.
        let embedUpdated = false;

        if (article.channel_id && article.message_id) {
          try {
            const channel = await client.channels.fetch(article.channel_id);
            const posted = await channel.messages.fetch(article.message_id);
            const updated = EmbedBuilder.from(posted.embeds[0]);

            updated.setDescription(buildNewsDescription(String(article.content), result.tldr));

            await posted.edit({ embeds: [updated] });
            embedUpdated = true;
          } catch (error) {
            console.error('Could not update the news embed:', error.message);
          }
        }

        await logAction(
          message.guild,
          `${message.author.tag} changed the TL;DR on news #${article.id}: ${result.tldr || 'none'}`
        );

        return message.reply(
          `TL;DR for #${article.id} **${String(article.title).slice(0, 150)}**: ` +
          (result.tldr ? result.tldr : 'removed') +
          (embedUpdated ? '' : '\n(The Discord embed could not be updated, but the website is.)')
        );
      }

      /* CHANGE TAGS ON AN EXISTING ARTICLE */

      const tagsMatch = !rawArgs.includes('|') &&
        rawArgs.trim().match(/^tags\s+#?(\d+)\s*([\s\S]*)$/i);

      if (tagsMatch) {
        const newsId = tagsMatch[1];
        const result = cleanTags(tagsMatch[2]);

        if (result.error) {
          return message.reply(result.error);
        }

        const found = await sql`
          SELECT id, title, channel_id, message_id
          FROM news
          WHERE id = ${newsId}
        `;

        if (!found.length) {
          return message.reply(
            `I could not find news article #${newsId}. Use \`!news list\` to see the ID numbers.`
          );
        }

        const article = found[0];

        await sql`
          UPDATE news
          SET tags = ${JSON.stringify(result.tags)}::jsonb
          WHERE id = ${newsId}
        `;

        // Also update the embed in Discord, if it still exists.
        let embedUpdated = false;

        if (article.channel_id && article.message_id) {
          try {
            const channel = await client.channels.fetch(article.channel_id);
            const posted = await channel.messages.fetch(article.message_id);
            const updated = EmbedBuilder.from(posted.embeds[0]);
            const otherFields = (posted.embeds[0].fields || []).filter(field => field.name !== 'Tags');

            updated.setFields(otherFields);

            if (result.tags.length) {
              updated.addFields({
                name: 'Tags',
                value: result.tags.map(tag => `\`${tag}\``).join('  ')
              });
            }

            await posted.edit({ embeds: [updated] });
            embedUpdated = true;
          } catch (error) {
            console.error('Could not update the news embed:', error.message);
          }
        }

        await logAction(
          message.guild,
          `${message.author.tag} changed tags on news #${article.id}: ${result.tags.join(', ') || 'none'}`
        );

        return message.reply(
          `Tags for #${article.id} **${String(article.title).slice(0, 150)}**: ` +
          (result.tags.length ? result.tags.map(tag => `\`${tag}\``).join(' ') : 'none') +
          (embedUpdated ? '' : '\n(The Discord embed could not be updated, but the website is.)')
        );
      }

      /* DELETE NEWS */

      const deleteMatch = rawArgs.trim().match(/^(?:delete|remove)\s+#?(\d+)$/i);

      if (/^(?:delete|remove)\b/i.test(rawArgs.trim()) && !deleteMatch && !rawArgs.includes('|')) {
        return message.reply(
          'Usage: `!news delete ID` (use `!news list` to see the ID numbers)'
        );
      }

      if (deleteMatch) {
        const newsId = deleteMatch[1];

        const found = await sql`
          SELECT id, title, channel_id, message_id
          FROM news
          WHERE id = ${newsId}
        `;

        if (!found.length) {
          return message.reply(
            `I could not find news article #${newsId}. Use \`!news list\` to see the ID numbers.`
          );
        }

        const article = found[0];

        await sql`
          DELETE FROM news
          WHERE id = ${newsId}
        `;

        // Also remove the embed that was posted in Discord, if it still exists.
        let embedRemoved = false;

        if (article.channel_id && article.message_id) {
          try {
            const channel = await client.channels.fetch(article.channel_id);
            const posted = await channel.messages.fetch(article.message_id);
            await posted.delete();
            embedRemoved = true;
          } catch (error) {
            console.error('Could not delete the news embed:', error.message);
          }
        }

        await logAction(
          message.guild,
          `${message.author.tag} deleted news #${article.id}: ${article.title}`
        );

        return message.reply(
          `Deleted news #${article.id}: **${String(article.title).slice(0, 150)}**\n` +
          (embedRemoved
            ? 'It was removed from the website and the Discord embed was deleted.'
            : 'It was removed from the website. The Discord embed could not be deleted, so delete it by hand if it is still there.')
        );
      }

      const separator = rawArgs.indexOf('|');

      if (
        separator < 1 ||
        !rawArgs.slice(separator + 1).trim()
      ) {
        return message.reply(
          'Usage: `!news Title | News content`\n' +
          'Optional extras at the very end: `--tldr short summary`, `--thumbnail https://image-link` and `--tags war, treaty`'
        );
      }

      const title = rawArgs
        .slice(0, separator)
        .trim()
        .replace(/^["']|["']$/g, '');

      let content = rawArgs.slice(separator + 1).trim();

      // Optional `--thumbnail LINK`, `--tags a, b, c` and `--tldr summary` at the very end.
      const flags = parseNewsFlags(content);

      if (flags.error) {
        return message.reply(flags.error);
      }

      content = flags.content;
      const thumbnail = flags.thumbnail;
      const tags = flags.tags;
      const tldr = flags.tldr;

      if (!content) {
        return message.reply(
          'Usage: `!news Title | News content`'
        );
      }

      if (title.length > 200 || content.length > 5000) {
        return message.reply(
          'Title limit: 200 characters. Content limit: 5,000.'
        );
      }

      const newsId = await saveNewsItem({
        title,
        content,
        author: message.author.tag,
        authorId: message.author.id,
        thumbnail,
        tags,
        tldr
      });

      await logAction(
        message.guild,
        `${message.author.tag} published news: ${title}`
      );

      // Posts the article as a clean embed, then removes the command message.
      const newsEmbed = new EmbedBuilder()
        .setColor('#ffda48')
        .setAuthor({
          name: message.member?.displayName || message.author.username,
          iconURL: message.author.displayAvatarURL()
        })
        .setTitle(`📰 ${title}`)
        .setDescription(buildNewsDescription(content, tldr))
        .setFooter({
          text: 'Club Penguin Wargrounds • Official Newsroom' +
            (newsId ? ` • News #${newsId}` : '')
        })
        .setTimestamp();

      if (thumbnail) newsEmbed.setThumbnail(thumbnail);

      if (tags.length) {
        newsEmbed.addFields({
          name: 'Tags',
          value: tags.map(tag => `\`${tag}\``).join('  ')
        });
      }

      try {
        const postedNews = await message.channel.send({ embeds: [newsEmbed] });

        // Remember the embed so `!news delete` can remove it later.
        if (newsId) {
          await sql`
            UPDATE news
            SET channel_id = ${postedNews.channelId},
                message_id = ${postedNews.id}
            WHERE id = ${newsId}
          `;
        }
      } catch (error) {
        console.error('Could not post the news embed:', error);

        return message.reply(
          `News was saved: **${title}**\nBut I could not post the embed here. Check that I can send messages and embed links in this channel.`
        );
      }

      // Needs the "Manage Messages" permission. If the bot does not have it,
      // the news is still published and the command message simply stays.
      try {
        await message.delete();
      } catch (error) {
        console.error('Could not delete the !news command message:', error.message);
      }

      return;
    }

    /* =====================================
       ARMY MANAGEMENT
    ===================================== */

    if (command === 'army') {
      if (!isHeadOfficer(message.member)) {
        return message.reply(
          'Only Head Officers can manage armies.'
        );
      }

      const action = (args[0] || '').toLowerCase();

      if (action === 'register') {
        const name = args[1];
        const color = args[2];
        const leaderId = args[3];
        const link = args[4];

        if (!name || !color || !leaderId || !link) {
          return message.reply(
            'Usage: `!army register "Army Name" #HEX_COLOR LEADER_ID DISCORD_SERVER_LINK`'
          );
        }

        if (name.length > 60 || name.toLowerCase() === '_system') {
          return message.reply(
            'Army names must be 1–60 characters.'
          );
        }

        if (findArmy(name)) {
          return message.reply('That army already exists.');
        }

        if (!/^#[0-9a-fA-F]{6}$/.test(color)) {
          return message.reply(
            'Invalid color. Use a hex color such as `#00BFFF`.'
          );
        }

        if (!/^\d{17,20}$/.test(leaderId)) {
          return message.reply(
            'Invalid Discord ID. Provide the leader ID, not a mention.'
          );
        }

        if (!isValidInvite(link)) {
          return message.reply(
            'Please provide a valid Discord invite link.'
          );
        }

        armies[name] = normalizeArmy({
          points: 1000,
          color,
          leaderId,
          leaders: [leaderId],
          link
        });

        await saveArmies();

        await logAction(
          message.guild,
          `${message.author.tag} registered army ${name}.`
        );

        return message.reply({
          embeds: [
            new EmbedBuilder()
              .setColor(color)
              .setTitle('Army Registered')
              .addFields(
                { name: 'Army', value: name, inline: true },
                { name: 'Points', value: '1,000', inline: true },
                { name: 'Leader ID', value: leaderId },
                { name: 'Server', value: link }
              )
          ]
        });
      }

      if (action === 'remove') {
        const name = args.slice(1).join(' ');
        const existing = findArmy(name);

        if (!existing) {
          return message.reply('Army not found.');
        }

        for (const piece of LAND_PIECES) {
          if (
            map[piece].toLowerCase() === existing.toLowerCase()
          ) {
            map[piece] = 'Freeland';
          }
        }

        delete armies[existing];

        syncArmyLand();

        await saveMap();
        await saveArmies();

        await logAction(
          message.guild,
          `${message.author.tag} removed ${existing}.`
        );

        return message.reply(
          `**${existing}** removed. Its land is now Freeland.`
        );
      }

      return message.reply(
        'Use `!army register "Army Name" #HEX_COLOR LEADER_ID DISCORD_SERVER_LINK` or `!army remove "Army Name"`.'
      );
    }

    /* =====================================
       LAND MANAGEMENT
    ===================================== */

    if (command === 'land') {
      if (!isHeadOfficer(message.member)) {
        return message.reply(
          'Only Head Officers can manage land.'
        );
      }

      const action = (args[0] || '').toLowerCase();
      const piece = findLandPiece(args[1]);

      if (!piece) {
        return message.reply(
          'Land not found. Use the exact name shown in `!map`.'
        );
      }

      if (action === 'add') {
        const owner = findArmy(args.slice(2).join(' '));

        if (!owner) {
          return message.reply('That army is not registered.');
        }

        const previous = map[piece];

        map[piece] = owner;

        syncArmyLand();

        await saveMap();
        await saveArmies();

        await logAction(
          message.guild,
          `${message.author.tag} assigned ${piece} to ${owner}. Previous owner: ${previous}.`
        );

        const state = getStateOwnership().find(item =>
          item.pieces.some(land => land.name === piece)
        );

        return message.reply(
          `**${piece}** is now owned by **${owner}**.\n` +
          `State: **${state.name}** — ${state.owner || 'not yet fully controlled'}.\n` +
          `State control requires all ${state.totalPieces} pieces.`
        );
      }

      if (action === 'remove') {
        map[piece] = 'Freeland';

        syncArmyLand();

        await saveMap();
        await saveArmies();

        await logAction(
          message.guild,
          `${message.author.tag} made ${piece} Freeland.`
        );

        return message.reply(`**${piece}** is now Freeland.`);
      }

      return message.reply(
        'Use `!land add "Land Name" "Army Name"` or `!land remove "Land Name"`.'
      );
    }

    /* =====================================
       POINTS
    ===================================== */

    if (command === 'points') {
      if (!isHeadOfficer(message.member)) {
        return message.reply(
          'Only Head Officers can edit points.'
        );
      }

      const amount = Number(args[args.length - 1]);
      const name = findArmy(args.slice(0, -1).join(' '));

      if (
        !name ||
        !Number.isFinite(amount) ||
        amount < 0
      ) {
        return message.reply(
          'Usage: `!points "Army Name" amount`'
        );
      }

      armies[name].points = amount;

      await saveArmies();

      await logAction(
        message.guild,
        `${message.author.tag} set ${name} to ${amount} points.`
      );

      return message.reply(
        `**${name}** now has **${amount}** points.`
      );
    }

    /* =====================================
       BATTLE RESULTS
    ===================================== */

    if (command === 'battle') {
      if (!isHeadOfficer(message.member)) {
        return message.reply(
          'Only Head Officers can record battle results.'
        );
      }

      const result = (args[args.length - 1] || '').toLowerCase();
      const name = findArmy(args.slice(0, -1).join(' '));

      if (!name) {
        return message.reply('Army not found.');
      }

      const points = {
        win: 10,
        loss: -5,
        tie: 3
      };

      const amount = points[result];

      if (amount === undefined) {
        return message.reply(
          'Use `win`, `loss`, or `tie`.'
        );
      }

      addArmyPoints(name, amount);

      await saveArmies();

      await logAction(
        message.guild,
        `${message.author.tag} recorded battle ${result} for ${name}: ${amount >= 0 ? '+' : ''}${amount}.`
      );

      return message.reply(
        `Recorded **${result}** for **${name}**. Change: ${amount >= 0 ? '+' : ''}${amount} points.`
      );
    }

    /* =====================================
       TOURNAMENT PARTICIPATION
    ===================================== */

    if (command === 'tournament') {
      if (!isHeadOfficer(message.member)) {
        return message.reply(
          'Only Head Officers can manage tournaments.'
        );
      }

      const action = (args[0] || '').toLowerCase();

      /*
        Record tournament results.
        !tournament record "Tournament Name" "Winner" "Runner-up"
      */

      if (action === 'record') {
        const tournamentName = args[1];
        const winnerName = findArmyOrForced(args[2], force);
        const runnerUpName = findArmyOrForced(args[3], force);

        if (
          !tournamentName ||
          !winnerName ||
          !runnerUpName
        ) {
          return message.reply(
            'Usage: `!tournament record "Tournament Name" "Winner Army" "Runner-up Army"`'
          );
        }

        if (winnerName === runnerUpName) {
          return message.reply(
            'The winner and runner-up must be different armies.'
          );
        }

        const rows = await sql`
          SELECT id, name, participants, status
          FROM tournaments
          WHERE LOWER(name) = LOWER(${tournamentName})
          LIMIT 1
        `;

        const tournament = rows[0];

        if (!tournament) {
          return message.reply(
            'That tournament does not exist.'
          );
        }

        if (tournament.status !== 'open') {
          return message.reply(
            'That tournament already has a recorded result.'
          );
        }

        const participants = Array.isArray(tournament.participants)
          ? tournament.participants
          : [];

        if (
          !participants.some(name =>
            name.toLowerCase() === winnerName.toLowerCase()
          ) ||
          !participants.some(name =>
            name.toLowerCase() === runnerUpName.toLowerCase()
          )
        ) {
          return message.reply(
            'The winner and runner-up must both be registered participants in this tournament.'
          );
        }

        await sql`
          UPDATE tournaments
          SET
            winner = ${winnerName},
            runner_up = ${runnerUpName},
            status = 'completed'
          WHERE id = ${tournament.id}
        `;

        addArmyPoints(winnerName, 30);
        addCapitalPoints(winnerName);
        addArmyPoints(runnerUpName, 15);

        await saveArmies();

        await logAction(
          message.guild,
          `${message.author.tag} recorded tournament "${tournamentName}". Winner: ${winnerName}. Runner-up: ${runnerUpName}.`
        );

        return message.reply({
          embeds: [
            new EmbedBuilder()
              .setColor('#f1c40f')
              .setTitle(`Tournament Results: ${tournamentName}`)
              .addFields(
                {
                  name: 'Winner',
                  value: `${winnerName} (+30 points)`,
                  inline: true
                },
                {
                  name: 'Runner-up',
                  value: `${runnerUpName} (+15 points)`,
                  inline: true
                }
              )
          ]
        });
      }

      /*
        Report one match, or take back the last report.
        !tournament win "Name" "Army"   |   !tournament undo "Name"
      */

      if (action === 'delete') {
        const tournamentName = args[1];

        if (!tournamentName) {
          return message.reply('Usage: `!tournament delete "Tournament Name"`');
        }

        const deleted = await sql`
          DELETE FROM tournaments
          WHERE LOWER(name) = LOWER(${tournamentName})
          RETURNING name, status
        `;

        if (!deleted.length) return message.reply('That tournament does not exist.');

        await logAction(
          message.guild,
          `${message.author.tag} deleted tournament "${deleted[0].name}".`
        );

        return message.reply(
          `🗑️ Deleted **${deleted[0].name}**.` +
          (deleted[0].status === 'completed'
            ? ' The points it awarded stay with the armies.'
            : '')
        );
      }

      if (action === 'win' || action === 'undo') {
        const tournamentName = args[1];

        if (!tournamentName || (action === 'win' && !args[2])) {
          return message.reply(
            action === 'win'
              ? 'Usage: `!tournament win "Tournament Name" "Winning Army"`'
              : 'Usage: `!tournament undo "Tournament Name"`'
          );
        }

        const rows = await sql`
          SELECT id, name, participants, bracket, status
          FROM tournaments
          WHERE LOWER(name) = LOWER(${tournamentName})
          LIMIT 1
        `;

        const tournament = rows[0];

        if (!tournament) return message.reply('That tournament does not exist.');

        if (tournament.status !== 'open') {
          return message.reply('That tournament is already finished.');
        }

        const bracket = bracketOf(tournament);

        if (action === 'undo') {
          const undone = undoLast(bracket);

          if (!undone) return message.reply('There is no match result to undo.');

          await sql`
            UPDATE tournaments SET bracket = ${JSON.stringify(bracket)}::jsonb
            WHERE id = ${tournament.id}
          `;

          return message.reply(`Took back the win for **${undone}** in ${tournament.name}.`);
        }

        const result =
          winMatch(bracket, args[2]) ||
          winMatch(bracket, findArmy(args[2]) || args[2]);

        if (!result) {
          return message.reply('That army has no match waiting in this tournament.');
        }

        if (!result.final) {
          await sql`
            UPDATE tournaments SET bracket = ${JSON.stringify(bracket)}::jsonb
            WHERE id = ${tournament.id}
          `;

          return message.reply(
            `⚔️ **${result.winner}** beat ${result.loser} in ${tournament.name} and moves on.`
          );
        }

        // Winning the final finishes the tournament and awards the points once.
        const finished = await sql`
          UPDATE tournaments
          SET bracket = ${JSON.stringify(bracket)}::jsonb,
              winner = ${result.winner},
              runner_up = ${result.loser},
              status = 'completed'
          WHERE id = ${tournament.id} AND status = 'open'
          RETURNING id
        `;

        if (!finished.length) return message.reply('That tournament is already finished.');

        addArmyPoints(result.winner, 30);
        addCapitalPoints(result.winner);
        addArmyPoints(result.loser, 15);
        await saveArmies();

        await logAction(
          message.guild,
          `${message.author.tag} finished tournament "${tournament.name}". Winner: ${result.winner}.`
        );

        return message.reply(
          `🏆 **${result.winner}** wins ${tournament.name}! (+30 points) ` +
          `Runner-up: ${result.loser} (+15 points).`
        );
      }

      /*
        Create a bracket, one match per line.
        !tournament add Winter 2027
        Army A vs Army B
        Army C vs Army D
      */

      if (action === 'add') {
        const usage =
          'Usage (one match per line):\n' +
          '```\n!tournament add Winter 2027\nArmy A vs Army B\nArmy C vs Army D\n```';

        const lines = message.content
          .replace(force ? FORCE_FLAG : '', '')
          .split('\n')
          .map(line => line.trim())
          .filter(Boolean);

        const tournamentName = lines[0]
          .replace(/^!\s*tournament\s+add\s*/i, '')
          .replace(/^["“”]|["“”]$/g, '')
          .trim();

        const matchLines = lines.slice(1);

        if (!tournamentName || !matchLines.length) {
          return message.reply(usage);
        }

        if (tournamentName.length > 100) {
          return message.reply('Tournament names cannot exceed 100 characters.');
        }

        if (matchLines.length > 16) {
          return message.reply('A bracket can have up to 16 matches.');
        }

        const matches = [];

        for (const line of matchLines) {
          const sides = line.split(/\s+vs\.?\s+/i);
          const pair = sides.map(side =>
            findArmyOrForced(side.replace(/["“”]/g, '').trim(), force)
          );

          if (sides.length !== 2 || pair.some(name => !name)) {
            return message.reply(
              `I could not read this match: \`${line.slice(0, 100).replace(/`/g, "'")}\`\n` +
              'Write it as `Army A vs Army B` using registered army names.'
            );
          }

          matches.push(pair);
        }

        const participants = matches.flat();

        if (new Set(participants.map(name => name.toLowerCase())).size !== participants.length) {
          return message.reply('An army cannot be listed more than once.');
        }

        const existing = await sql`
          SELECT id
          FROM tournaments
          WHERE LOWER(name) = LOWER(${tournamentName})
          LIMIT 1
        `;

        if (existing.length) {
          return message.reply('A tournament with that name already exists.');
        }

        await sql`
          INSERT INTO tournaments (name, participants, created_by)
          VALUES (
            ${tournamentName},
            ${JSON.stringify(participants)}::jsonb,
            ${message.author.id}
          )
        `;

        await logAction(
          message.guild,
          `${message.author.tag} created tournament "${tournamentName}" with ${matches.length} match(es).`
        );

        return message.reply({
          embeds: [
            new EmbedBuilder()
              .setColor('#f1c40f')
              .setTitle(`🏆 ${tournamentName}`)
              .setDescription(
                matches.map(([first, second], index) =>
                  `**Match ${index + 1}**\n⚔️ ${first}  vs  ${second}`
                ).join('\n\n')
              )
              .setFooter({
                text: 'Use !tournament record to record the final results.'
              })
          ]
        });
      }

      /*
        Create tournament participation list.
        !tournament "Tournament Name" "Army 1" "Army 2"
      */

      const tournamentName = args[0];
      const participants = args.slice(1);

      if (!tournamentName || participants.length < 2) {
        return message.reply(
          'Usage: `!tournament "Tournament Name" "Army 1" "Army 2" "Army 3"`'
        );
      }

      if (tournamentName.length > 100) {
        return message.reply(
          'Tournament names cannot exceed 100 characters.'
        );
      }

      const registered = participants.map(name => findArmyOrForced(name, force));

      if (registered.some(name => !name)) {
        return message.reply(
          'One or more participating armies are not registered.'
        );
      }

      const unique = new Set(
        registered.map(name => name.toLowerCase())
      );

      if (unique.size !== registered.length) {
        return message.reply(
          'An army cannot be listed more than once.'
        );
      }

      const existing = await sql`
        SELECT id
        FROM tournaments
        WHERE LOWER(name) = LOWER(${tournamentName})
        LIMIT 1
      `;

      if (existing.length) {
        return message.reply(
          'A tournament with that name already exists.'
        );
      }

      await sql`
        INSERT INTO tournaments (name, participants, created_by)
        VALUES (
          ${tournamentName},
          ${JSON.stringify(registered)}::jsonb,
          ${message.author.id}
        )
      `;

      await logAction(
        message.guild,
        `${message.author.tag} created tournament "${tournamentName}" with participants: ${registered.join(', ')}.`
      );

      return message.reply({
        embeds: [
          new EmbedBuilder()
            .setColor('#3498db')
            .setTitle(`Tournament Created: ${tournamentName}`)
            .setDescription(
              registered.map((name, index) =>
                `${index + 1}. **${name}**`
              ).join('\n')
            )
            .setFooter({
              text: 'Use !tournament record to record the final results.'
            })
        ]
      });
    }

    /* =====================================
       INVASION SCHEDULING
    ===================================== */

    if (command === 'invasion') {
      const action = (args[0] || '').toLowerCase();

      /*
        Leader schedules an invasion.
        !invasion schedule "Army" "Target" "Date" "Time"
      */

      if (action === 'schedule') {
        const armyName = findArmy(args[1]);
        const target = findLandPiece(args[2]);
        const eventDate = args[3];
        const eventTime = args[4];

        if (!armyName || !target || !eventDate || !eventTime) {
          return message.reply(
            'Usage: `!invasion schedule "Army Name" "Target Territory" "Date" "Time"`'
          );
        }

        const army = armies[armyName];

        if (army.leaderId !== message.author.id) {
          return message.reply(
            'Only the registered leader of that army can schedule its invasions.'
          );
        }

        if (!INVASION_CHANNEL_ID) {
          return message.reply(
            'The invasion approval channel has not been configured.'
          );
        }

        const channel = await message.guild.channels
          .fetch(INVASION_CHANNEL_ID)
          .catch(() => null);

        if (!channel?.isTextBased()) {
          return message.reply(
            'The configured invasion channel could not be found.'
          );
        }

        const inserted = await sql`
          INSERT INTO invasions (
            army,
            target,
            event_date,
            event_time,
            requested_by
          )
          VALUES (
            ${armyName},
            ${target},
            ${eventDate},
            ${eventTime},
            ${message.author.id}
          )
          RETURNING id
        `;

        const invasionId = inserted[0].id;

        const embed = new EmbedBuilder()
          .setColor('#e67e22')
          .setTitle('Invasion Request')
          .setDescription(
            `An invasion has been submitted for approval.`
          )
          .addFields(
            { name: 'Request ID', value: String(invasionId), inline: true },
            { name: 'Army', value: armyName, inline: true },
            { name: 'Target', value: target, inline: true },
            { name: 'Date', value: eventDate, inline: true },
            { name: 'Time', value: eventTime, inline: true },
            { name: 'Requested By', value: message.author.tag }
          )
          .setTimestamp();

        const buttons = new ActionRowBuilder()
          .addComponents(
            new ButtonBuilder()
              .setCustomId(`invasion_approve_${invasionId}`)
              .setLabel('Approve')
              .setStyle(ButtonStyle.Success),
            new ButtonBuilder()
              .setCustomId(`invasion_reject_${invasionId}`)
              .setLabel('Reject')
              .setStyle(ButtonStyle.Danger)
          );

        await channel.send({
          embeds: [embed],
          components: [buttons]
        });

        await logAction(
          message.guild,
          `${message.author.tag} submitted invasion request #${invasionId} for ${armyName}.`
        );

        return message.reply(
          `Your invasion request for **${armyName}** targeting **${target}** has been submitted for approval.`
        );
      }

      /*
        Admin records result.
        !invasion result "Army" "Target" won|lost
      */

      if (action === 'result') {
        if (!isHeadOfficer(message.member)) {
          return message.reply(
            'Only Head Officers can record invasion results.'
          );
        }

        const armyName = findArmy(args[1]);
        const target = findLandPiece(args[2]);
        const result = (args[3] || '').toLowerCase();

        if (
          !armyName ||
          !target ||
          !['won', 'lost'].includes(result)
        ) {
          return message.reply(
            'Usage: `!invasion result "Army Name" "Target Territory" won|lost`'
          );
        }

        const rows = await sql`
          SELECT id, army, target, status
          FROM invasions
          WHERE LOWER(army) = LOWER(${armyName})
            AND LOWER(target) = LOWER(${target})
            AND status = 'approved'
            AND result IS NULL
          ORDER BY created_at DESC
          LIMIT 1
        `;

        const invasion = rows[0];

        if (!invasion) {
          return message.reply(
            'No approved, unfinished invasion was found for that army and territory.'
          );
        }

        // Capturing a capital takes that piece and one other from the defender.
        const defender = findArmy(map[target]);
        const attacker = findArmy(armyName);
        const capture = result === 'won' && defender && defender !== attacker &&
          armies[defender].capital === target;
        let taken = [];

        if (capture) {
          const others = findArmyLand(defender).filter(piece => piece !== target);
          let extra = others[Math.floor(Math.random() * others.length)];

          if (args[4]) {
            extra = findLandPiece(args[4]);
            if (!others.includes(extra)) {
              return message.reply(`**${defender}** does not have that second piece of land.`);
            }
          }

          taken = extra ? [target, extra] : [target];
        }

        const finished = await sql`
          UPDATE invasions
          SET result = ${result},
              status = 'completed'
          WHERE id = ${invasion.id} AND result IS NULL
          RETURNING id
        `;

        if (!finished.length) return message.reply('That invasion already has a result.');

        // The winner of the fight earns a capital point, attacker or defender.
        const winner = addCapitalPoints(result === 'won' ? attacker : defender);

        if (taken.length) {
          for (const piece of taken) map[piece] = attacker;
          syncArmyLand();
        }

        const amount = result === 'won' ? 15 : 0;

        if (amount) addArmyPoints(armyName, amount);
        if (winner || amount) await saveArmies();

        await logAction(
          message.guild,
          `${message.author.tag} recorded invasion #${invasion.id} as ${result} for ${armyName}.`
        );

        return message.reply(
          `Invasion result recorded: **${armyName}** ${result} against **${target}**. ${amount ? `+${amount} points.` : 'No points awarded.'}` +
          (winner ? `\n👑 **${winner}** earned 1 capital point.` : '') +
          (taken.length ? `\n🏰 Capital captured! **${attacker}** takes **${taken.join('** and **')}**.` : '')
        );
      }

      return message.reply(
        'Use `!invasion schedule "Army" "Target" "Date" "Time"` or `!invasion result "Army" "Target" won|lost`.'
      );
    }

    /* =====================================
       WARS AND TREATIES
    ===================================== */

    if (command === 'war' || command === 'treaty') {
      if (!isHeadOfficer(message.member)) {
        return message.reply(
          'Only Head Officers can manage wars and treaties.'
        );
      }

      const action = (args[0] || '').toLowerCase();
      const startAction = command === 'war' ? 'declare' : 'sign';
      const first = findArmyOrForced(args[1], force);
      const second = findArmyOrForced(args[2], force);
      const terms = args[3] || '';

      const usage = command === 'war'
        ? 'Use `!war declare "Army 1" "Army 2"` or `!war end "Army 1" "Army 2" "Winner"`.'
        : 'Use `!treaty sign "Army 1" "Army 2" "Terms"` or `!treaty end "Army 1" "Army 2"`.';

      if (![startAction, 'end'].includes(action)) {
        return message.reply(usage);
      }

      // Ending uses the typed names, so a removed army can still be cleared.
      if (action === 'end') {
        if (!args[1] || !args[2]) return message.reply(usage);

        const typedWinner = command === 'war' ? String(args[3] || '').trim() : '';
        const warWinner = [args[1], args[2]].find(
          name => name.toLowerCase() === typedWinner.toLowerCase()
        );

        if (typedWinner && !warWinner) {
          return message.reply('The winner must be one of the two armies in the war.');
        }

        if (!await endDiplomacy(command, args[1], args[2])) {
          return message.reply(`No active ${command} between those armies.`);
        }

        await logAction(
          message.guild,
          `${message.author.tag} ended the ${command} between ${args[1]} and ${args[2]}.`
        );

        const awarded = warWinner ? addCapitalPoints(warWinner) : null;
        if (awarded) await saveArmies();

        return message.reply(
          `The ${command} between **${args[1]}** and **${args[2]}** has ended.` +
          (awarded ? ` 👑 **${awarded}** won and earned 1 capital point.` : '')
        );
      }

      if (!first || !second || first.toLowerCase() === second.toLowerCase()) {
        return message.reply(
          `Both armies must be registered and different. ${usage}`
        );
      }

      if (terms.length > 500) {
        return message.reply('Treaty terms are limited to 500 characters.');
      }

      const existing = (await getActiveDiplomacy()).find(item =>
        item.kind === command &&
        [item.armyOne, item.armyTwo].includes(first) &&
        [item.armyOne, item.armyTwo].includes(second)
      );

      if (existing) {
        return message.reply(`Those armies already have an active ${command}.`);
      }

      // Signing a treaty ends a war; declaring war breaks a treaty.
      const other = command === 'war' ? 'treaty' : 'war';
      const ended = await endDiplomacy(other, first, second);

      await sql`
        INSERT INTO diplomacy (kind, army_one, army_two, terms, created_by)
        VALUES (
          ${command},
          ${first},
          ${second},
          ${command === 'treaty' ? terms : ''},
          ${message.author.id}
        )
      `;

      const summary = command === 'war'
        ? `**${first}** is now at war with **${second}**.`
        : `**${first}** and **${second}** signed a treaty.`;

      await logAction(
        message.guild,
        `${message.author.tag}: ${summary}`
      );

      return message.reply(
        ended ? `${summary} Their ${other} has ended.` : summary
      );
    }

    /* =====================================
       COMMUNITY EVENTS
    ===================================== */

    if (command === 'add') {
      if ((args[0] || '').toLowerCase() !== 'event') {
        return message.reply(
          'Use `!add event "Name" "Description" "Date" "Time" "Location"`.'
        );
      }

      if (!isHeadOfficer(message.member)) {
        return message.reply(
          'Only Head Officers can add community events.'
        );
      }

      const name = args[1];
      const description = args[2];
      const eventDate = args[3];
      const eventTime = args[4];
      const location = args[5];

      if (
        !name ||
        !description ||
        !eventDate ||
        !eventTime ||
        !location
      ) {
        return message.reply(
          'Usage: `!add event "Event Name" "Description" "Date" "Time" "Location"`'
        );
      }

      if (
        name.length > 150 ||
        description.length > 2000 ||
        location.length > 200
      ) {
        return message.reply(
          'Event name, description, or location is too long.'
        );
      }

      await sql`
        INSERT INTO community_events (
          name,
          description,
          event_date,
          event_time,
          location,
          created_by
        )
        VALUES (
          ${name},
          ${description},
          ${eventDate},
          ${eventTime},
          ${location},
          ${message.author.id}
        )
      `;

      await logAction(
        message.guild,
        `${message.author.tag} added community event: ${name}.`
      );

      return message.reply({
        embeds: [
          new EmbedBuilder()
            .setColor('#2ecc71')
            .setTitle('Community Event Added')
            .setDescription(description)
            .addFields(
              { name: 'Event', value: name },
              { name: 'Date', value: eventDate, inline: true },
              { name: 'Time', value: eventTime, inline: true },
              { name: 'Location', value: location }
            )
        ]
      });
    }

    /* =====================================
       PROMOTE / DEMOTE
    ===================================== */

    if (command === 'promote' || command === 'demote') {
      if (!isHeadOfficer(message.member)) {
        return message.reply(
          'Only Head Officers can manage roles.'
        );
      }

      const target = message.mentions.members.first();
      const role = message.mentions.roles.first();

      if (!target || !role) {
        return message.reply(
          `Usage: !${command} @user @role`
        );
      }

      const botMember = message.guild.members.me;

      if (
        !botMember.permissions.has('ManageRoles') ||
        role.position >= botMember.roles.highest.position
      ) {
        return message.reply(
          'I cannot manage that role. Check role hierarchy and permissions.'
        );
      }

      if (command === 'promote') {
        await target.roles.add(role);
      } else {
        await target.roles.remove(role);
      }

      await logAction(
        message.guild,
        `${message.author.tag} ${command}d ${target.user.tag}: ${role.name}.`
      );

      return message.reply(
        `${command === 'promote' ? 'Added' : 'Removed'} **${role.name}** ${command === 'promote' ? 'to' : 'from'} ${target}.`
      );
    }

    /* =====================================
       MODERATION
    ===================================== */

    if (['warn', 'kick', 'ban'].includes(command)) {
      if (!isStaff(message.member)) {
        return message.reply(
          'You need the staff role to use this command.'
        );
      }

      const target = message.mentions.members.first();

      if (!target) {
        return message.reply(
          `Usage: !${command} @user reason`
        );
      }

      if (target.id === message.author.id) {
        return message.reply(
          'You cannot use this command on yourself.'
        );
      }

      const reason = rawArgs
        .replace(/<@!?\d+>/, '')
        .trim() || 'No reason provided.';

      if (command === 'warn') {
        await target.send(
          `You have received a warning in **${message.guild.name}**.\nReason: ${reason}`
        ).catch(() => {});

        await logAction(
          message.guild,
          `WARNING: ${target.user.tag} warned by ${message.author.tag}. Reason: ${reason}`
        );

        return message.reply(
          `Warning recorded for ${target}. Reason: ${reason}`
        );
      }

      if (!isHeadOfficer(message.member)) {
        return message.reply(
          'Only Head Officers can kick or ban members.'
        );
      }

      if (command === 'kick') {
        if (!target.kickable) {
          return message.reply(
            'I cannot kick that member.'
          );
        }

        await target.kick(reason);
      } else {
        if (!target.bannable) {
          return message.reply(
            'I cannot ban that member.'
          );
        }

        await target.ban({ reason });
      }

      await logAction(
        message.guild,
        `${command.toUpperCase()}: ${target.user.tag} by ${message.author.tag}. Reason: ${reason}`
      );

      return message.reply(
        `${target.user.tag} was ${command === 'kick' ? 'kicked' : 'banned'}.`
      );
    }

  } catch (error) {
    logError('Discord command error', error);

    if (message.channel?.isTextBased()) {
      await message.reply(
        'Something went wrong. Check the application logs for details.'
      ).catch(() => {});
    }
  }
});

/* =========================================
   MONTHLY SCORE RESET
========================================= */

async function checkMonthlyReset() {
  if (!databaseReady) return;

  const current = monthKey();
  const previous = armies._system.month || current;

  if (previous === current) return;

  if (!armies._system.history) {
    armies._system.history = {};
  }

  armies._system.history[previous] = {};

  for (const [name, army] of armyEntries()) {
    armies._system.history[previous][name] = army.points;
    army.points = 1000;
  }

  const months = Object.keys(armies._system.history).sort();

  while (months.length > 12) {
    delete armies._system.history[months.shift()];
  }

  armies._system.month = current;

  await saveArmies();

  console.log(
    `Monthly reset completed. Archived ${previous}.`
  );
}

/* =========================================
   BOT PRESENCE
========================================= */

const PRESENCE_MESSAGES = [
  'Club Penguin Wargrounds',
  'Use !help for commands',
  'Building the Wargrounds'
];

let presenceIndex = 0;

function updateBotPresence() {
  if (!client.user) return;

  client.user.setPresence({
    activities: [{
      name: maintenanceMode
        ? 'Club Penguin Wargrounds maintenance'
        : PRESENCE_MESSAGES[
            presenceIndex % PRESENCE_MESSAGES.length
          ],
      type: ActivityType.Playing
    }],
    status: maintenanceMode ? 'idle' : 'online'
  });

  presenceIndex++;
}

/* =========================================
   STARTUP
========================================= */

async function startBot() {
  console.log('[STARTUP] Starting Club Penguin Wargrounds...');
  console.log('[STARTUP] Node.js:', process.version);

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`[API] Listening on port ${PORT}.`);
  });

  try {
    console.log('[DATABASE] Connecting to Neon...');

    await loadDatabaseData();
    await lockdown.load();

    console.log('[DATABASE] Neon connected and data loaded.');
  } catch (error) {
    console.error('[DATABASE] Startup error:', error);
    process.exit(1);
  }

  const token = process.env.DISCORD_TOKEN?.trim();

  if (!token) {
    throw new Error('DISCORD_TOKEN is missing.');
  }

  await client.login(token);
}

client.once('ready', async () => {
  console.log(`[DISCORD] Logged in as ${client.user.tag}.`);

  updateBotPresence();

  setInterval(updateBotPresence, 60 * 1000);

  try {
    await checkMonthlyReset();
  } catch (error) {
    logError('Monthly reset error', error);
  }

  setInterval(async () => {
    try {
      await checkMonthlyReset();
    } catch (error) {
      logError('Monthly reset error', error);
    }
  }, 60 * 60 * 1000);
});

client.on('error', error =>
  logError('Discord client error', error)
);

client.on('shardError', error =>
  logError('Discord shard error', error)
);

process.on('unhandledRejection', error => {
  logError('Unhandled promise rejection', error);
});

process.on('uncaughtException', error => {
  logError('Uncaught exception', error);
});

// Bad word filter, spam jail and suspicious account jail (see safety.js).
require('./safety').setupSafety({
  client,
  sql,
  isStaff,
  isHeadOfficer,
  isEditor,
  logAction,
  logError,
  staffRoleId: STAFF_ROLE_ID,
  headOfficerRoleId: HEAD_OFFICER_ROLE_ID
});

// Website chatroom with Discord sign-in (see chat.js).
require('./chat').setupChat({
  app,
  sql,
  client,
  isStaff,
  staffRoleId: STAFF_ROLE_ID,
  logError
});

// The New Penguin Times issues (see penguintimes.js).
const penguinTimes = require('./penguintimes').setupPenguinTimes({
  app,
  sql,
  isEditor,
  logAction,
  logError
});

// Army profile pages and trophies (see profiles.js).
const profiles = require('./profiles').setupProfiles({
  app,
  sql,
  getArmies: () => armies,
  findArmy,
  findArmyLand,
  isHeadOfficer,
  getScheduledInvasions,
  getActiveDiplomacy,
  siteAddress: SITE_ADDRESS,
  logAction,
  logError,
  isReady: () => databaseReady
});

// Army leaders' top ten reports (see toptenreport.js).
const topTenReport = require('./toptenreport').setupTopTenReport({
  client,
  sql,
  isStaff,
  addScore: async (army, points) => {
    if (!addArmyPoints(army, points)) return false;
    await saveArmies();
    return true;
  },
  reviewChannelId: process.env.TOP_TEN_REVIEW_CHANNEL_ID,
  getArmies: () => armies,
  findArmy,
  isHeadOfficer,
  logAction,
  logError
});

// Coins and the shop (see shop.js).
const shop = require('./shop').setupShop({
  app,
  client,
  sql,
  isStaff,
  isHeadOfficer,
  getArmies: () => armies,
  reviewChannelId: process.env.SHOP_REVIEW_CHANNEL_ID,
  logAction,
  logError
});

// !end emergency lockdown (see lockdown.js).
const lockdown = require('./lockdown').setupLockdown({ app, client, sql, logError });
client.once('ready', () => lockdown.onReady());

startBot().catch(error => {
  console.error('[STARTUP] Fatal startup error:', error);
  process.exit(1);
});
