
require('dotenv').config();

const {
  Client,
  GatewayIntentBits,
  Partials,
  EmbedBuilder,
  ActivityType
} = require('discord.js');

const express = require('express');
const { MongoClient } = require('mongodb');

/* =====================================================
   1. CONFIGURATION
===================================================== */

const PREFIX = '!';
const PORT = Number(process.env.PORT || 3000);

const HEAD_OFFICER_ROLE_ID =
  process.env.HEAD_OFFICER_ROLE_ID || '1554986440302133268';

const STAFF_ROLE_ID =
  process.env.STAFF_ROLE_ID || '1554986440302133268';

const EDITOR_ROLE_ID =
  process.env.EDITOR_ROLE_ID || '1554994344560164865';

const LOG_CHANNEL_ID = process.env.LOG_CHANNEL_ID || '';
const INVITE_LINK = 'https://discord.gg/dy26j5aqvA';

let maintenanceMode = process.env.MAINTENANCE_MODE !== 'false';

const SUPABASE_URL = (process.env.SUPABASE_URL || '').replace(/\/+$/, '');
const SUPABASE_SERVICE_ROLE_KEY =
  process.env.SUPABASE_SERVICE_ROLE_KEY || '';

/* =====================================================
   2. WORLD MAP
===================================================== */

// Each state has five individually claimable land pieces.
// A state is controlled only when one army owns every piece.

const STATES = {
  'Polar Peak': [
    'Frosty Falls',
    'Penguin Peak',
    'Icy Isles',
    'Snowdrift',
    'Polar Pines'
  ],
  'Glacier Grove': [
    'Crystal Cove',
    'Frostbite Bay',
    'Winterwood',
    'Glacier Grove',
    'Arctic Breeze'
  ],
  'Frostmore': [
    'Snowcap',
    'Frozen Fjord',
    'Chill Valley',
    'Icicle Isle',
    'Blizzard Bay'
  ],
  'Winterwild': [
    'Frostfall',
    'Penguin Pines',
    'Snowy Summit',
    'Arctic Harbor',
    'Crystal Glacier'
  ],
  'Northreach': [
    'Winter Wave',
    'Frosty Harbor',
    'Icebound',
    'Snowstorm',
    'Polar Point'
  ]
};

const LAND_PIECES = Object.values(STATES).flat();
const SERVERS = LAND_PIECES;

let map = Object.fromEntries(
  LAND_PIECES.map(piece => [piece, 'Freeland'])
);

let armies = {
  _system: {
    month: new Date().toISOString().slice(0, 7),
    history: {}
  }
};

/* =====================================================
   3. DISCORD CLIENT
===================================================== */

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent,
    GatewayIntentBits.GuildMembers,
    GatewayIntentBits.DirectMessages
  ],
  partials: [Partials.Channel]
});

/* =====================================================
   4. EXPRESS API AND CORS
===================================================== */

const app = express();
app.disable('x-powered-by');

app.use((req, res, next) => {
  const allowedOrigins = [
    'https://marter34.github.io'
  ];

  const origin = req.headers.origin;

  if (allowedOrigins.includes(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
  }

  res.setHeader('Vary', 'Origin');
  res.setHeader(
    'Access-Control-Allow-Methods',
    'GET, POST, PATCH, PUT, DELETE, OPTIONS'
  );
  res.setHeader(
    'Access-Control-Allow-Headers',
    'Content-Type, Authorization'
  );

  if (req.method === 'OPTIONS') {
    return res.sendStatus(204);
  }

  next();
});

app.use(express.json({ limit: '1mb' }));

app.get('/', (_req, res) => {
  res.json({
    success: true,
    service: 'Club Penguin 24/7 API',
    status: databaseReady ? 'online' : 'loading'
  });
});

/* =====================================================
   5. MONGODB
===================================================== */

if (!process.env.MONGODB_URI) {
  console.error('ERROR: MONGODB_URI is missing.');
  process.exit(1);
}

const mongoClient = new MongoClient(
  process.env.MONGODB_URI,
  { serverSelectionTimeoutMS: 15000 }
);

let database = null;
let stateCollection = null;
let newsCollection = null;
let databaseReady = false;

/* =====================================================
   6. GENERAL HELPERS
===================================================== */

function monthKey() {
  return new Date().toISOString().slice(0, 7);
}

function normalizeArmy(army = {}) {
  return {
    points: Math.max(0, Number(army.points ?? 1000)),
    land: Array.isArray(army.land) ? army.land : [],
    color: typeof army.color === 'string'
      && /^#[0-9a-fA-F]{6}$/.test(army.color)
      ? army.color
      : '#3498db',
    link: typeof army.link === 'string' ? army.link : '',
    leaders: Array.isArray(army.leaders) ? army.leaders : []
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
    if (name === '_system') continue;
    result[name] = normalizeArmy(army);
  }

  return result;
}

function findArmy(name) {
  if (!name) return null;

  return Object.keys(armies).find(
    existing =>
      existing !== '_system' &&
      existing.toLowerCase() === String(name).trim().toLowerCase()
  ) || null;
}

function findLandPiece(name) {
  if (!name) return null;

  return LAND_PIECES.find(
    piece => piece.toLowerCase() === String(name).trim().toLowerCase()
  ) || null;
}

function findState(name) {
  if (!name) return null;

  return Object.keys(STATES).find(
    state => state.toLowerCase() === String(name).trim().toLowerCase()
  ) || null;
}

function armyEntries() {
  return Object.entries(armies).filter(
    ([name, army]) =>
      name !== '_system' && army && typeof army === 'object'
  );
}

function isHeadOfficer(member) {
  return Boolean(member?.roles?.cache?.has(HEAD_OFFICER_ROLE_ID));
}

function isStaff(member) {
  return Boolean(
    member?.roles?.cache?.has(STAFF_ROLE_ID) || isHeadOfficer(member)
  );
}

function isEditor(member) {
  return Boolean(
    member?.roles?.cache?.has(EDITOR_ROLE_ID) || isHeadOfficer(member)
  );
}

function canUseBot(member) {
  return !maintenanceMode || isHeadOfficer(member);
}

function getArmyLand(armyName) {
  return LAND_PIECES.filter(
    piece => (map[piece] || 'Freeland').toLowerCase() ===
      armyName.toLowerCase()
  );
}

function getStateOwnership() {
  return Object.entries(STATES).map(([name, pieces]) => {
    const owners = pieces.map(piece => map[piece] || 'Freeland');
    const firstOwner = owners[0];

    const controlled = firstOwner !== 'Freeland' &&
      owners.every(
        owner => owner.toLowerCase() === firstOwner.toLowerCase()
      );

    const claimedPieces = owners.filter(
      owner => owner.toLowerCase() !== 'freeland'
    ).length;

    return {
      name,
      owner: controlled ? firstOwner : null,
      claimed: controlled,
      totalPieces: pieces.length,
      claimedPieces,
      pieces: pieces.map(piece => ({
        name: piece,
        owner: map[piece] || 'Freeland'
      }))
    };
  });
}

function syncArmyLand() {
  for (const [name, army] of armyEntries()) {
    army.land = getArmyLand(name);
  }
}

function getMapResponse() {
  return {
    success: true,
    database: databaseReady ? 'connected' : 'loading',
    maintenance: maintenanceMode,
    states: getStateOwnership(),
    land: LAND_PIECES.map(name => {
      const state = Object.keys(STATES).find(
        stateName => STATES[stateName].includes(name)
      );

      return {
        name,
        owner: map[name] || 'Freeland',
        state
      };
    }),
    // Backwards compatibility with your old website.
    servers: LAND_PIECES.map(name => ({
      name,
      owner: map[name] || 'Freeland',
      state: Object.keys(STATES).find(
        stateName => STATES[stateName].includes(name)
      )
    })),
    map: { ...map }
  };
}

function parseArguments(text) {
  return String(text || '').match(/"[^"]*"|'[^']*'|\S+/g)?.map(
    part => part.replace(/^["']|["']$/g, '')
  ) || [];
}

function armyListText() {
  const entries = armyEntries().sort(
    (a, b) => b[1].points - a[1].points
  );

  if (!entries.length) return 'No armies are registered.';

  return entries.map(([name, army], index) =>
    `**${index + 1}. ${name}** — ${army.points} points, ${getArmyLand(name).length} pieces of land`
  ).join('\n');
}

async function logAction(guild, text) {
  try {
    if (!guild || !LOG_CHANNEL_ID) return;

    const channel = await guild.channels.fetch(LOG_CHANNEL_ID).catch(() => null);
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
    console.error('Logging error:', error.message);
  }
}

/* =====================================================
   7. DATABASE PERSISTENCE
===================================================== */

async function saveMap() {
  if (!stateCollection) throw new Error('MongoDB is not ready.');

  await stateCollection.updateOne(
    { _id: 'main' },
    { $set: { map } },
    { upsert: true }
  );
}

async function saveArmies() {
  if (!stateCollection) throw new Error('MongoDB is not ready.');

  await stateCollection.updateOne(
    { _id: 'main' },
    { $set: { armies } },
    { upsert: true }
  );
}

async function saveNewsItem(item) {
  if (!newsCollection) throw new Error('News database is not ready.');

  await newsCollection.insertOne({
    ...item,
    createdAt: new Date()
  });
}

async function loadDatabaseData() {
  const saved = await stateCollection.findOne({ _id: 'main' });

  // Load existing map data without losing matching legacy entries.
  if (saved?.map && typeof saved.map === 'object') {
    for (const piece of LAND_PIECES) {
      const oldOwner = saved.map[piece];

      if (typeof oldOwner === 'string') {
        map[piece] = oldOwner;
      }
    }
  }

  armies = normalizeArmies(saved?.armies || armies);

  // Unknown/deleted armies must not remain as land owners.
  for (const piece of LAND_PIECES) {
    const owner = map[piece];

    if (
      owner.toLowerCase() !== 'freeland' &&
      !findArmy(owner)
    ) {
      map[piece] = 'Freeland';
    } else if (owner.toLowerCase() === 'freeland') {
      map[piece] = 'Freeland';
    } else {
      map[piece] = findArmy(owner);
    }
  }

  syncArmyLand();

  await saveMap();
  await saveArmies();

  databaseReady = true;
  console.log('MongoDB loaded: armies, map, and land ownership.');
}

/* =====================================================
   8. SUPABASE STAFF AUTHENTICATION
===================================================== */

function supabaseReady() {
  return Boolean(SUPABASE_URL && SUPABASE_SERVICE_ROLE_KEY);
}

async function supabaseRequest(path, options = {}) {
  if (!supabaseReady()) {
    throw new Error('Supabase is not configured.');
  }

  const response = await fetch(`${SUPABASE_URL}${path}`, {
    ...options,
    headers: {
      apikey: SUPABASE_SERVICE_ROLE_KEY,
      Authorization: `Bearer ${SUPABASE_SERVICE_ROLE_KEY}`,
      'Content-Type': 'application/json',
      ...(options.headers || {})
    }
  });

  const body = await response.text();

  if (!response.ok) {
    throw new Error(`Supabase ${response.status}: ${body.slice(0, 300)}`);
  }

  return body ? JSON.parse(body) : null;
}

async function verifyWebsiteManager(req) {
  if (!supabaseReady()) {
    return {
      ok: false,
      status: 503,
      error: 'Website staff authentication is not configured.'
    };
  }

  const match = (req.headers.authorization || '')
    .match(/^Bearer\s+(.+)$/i);

  if (!match) {
    return { ok: false, status: 401, error: 'Please sign in first.' };
  }

  try {
    const response = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
      headers: {
        apikey: SUPABASE_SERVICE_ROLE_KEY,
        Authorization: `Bearer ${match[1]}`
      }
    });

    if (!response.ok) {
      return {
        ok: false,
        status: 401,
        error: 'Your session is invalid or expired.'
      };
    }

    const user = await response.json();

    const rows = await supabaseRequest(
      '/rest/v1/staff_members' +
      '?select=user_id,display_name,role,active' +
      `&user_id=eq.${encodeURIComponent(user.id)}` +
      '&active=eq.true&limit=1'
    );

    const staff = Array.isArray(rows) ? rows[0] : null;

    if (!staff) {
      return {
        ok: false,
        status: 403,
        error: 'You are not an active website staff member.'
      };
    }

    const allowed = [
      'head officer',
      'chief executive producer'
    ];

    if (!allowed.includes(String(staff.role || '').toLowerCase().trim())) {
      return {
        ok: false,
        status: 403,
        error: 'You cannot manage the website.'
      };
    }

    return { ok: true, user, staff };
  } catch (error) {
    console.error('Staff verification error:', error.message);

    return {
      ok: false,
      status: 503,
      error: 'Staff verification is temporarily unavailable.'
    };
  }
}

async function requireWebsiteManager(req, res, next) {
  const result = await verifyWebsiteManager(req);

  if (!result.ok) {
    return res.status(result.status).json({
      success: false,
      error: result.error
    });
  }

  req.websiteStaff = result.staff;
  req.websiteUser = result.user;
  next();
}

async function getScheduledInvasions() {
  if (!supabaseReady()) return [];

  try {
    const rows = await supabaseRequest(
      '/rest/v1/events' +
      '?select=id,event_type,title,attacking_army,defending_army,' +
      'target_server,event_time,description,status' +
      '&status=eq.approved&order=event_time.asc&limit=50'
    );

    return Array.isArray(rows) ? rows : [];
  } catch (error) {
    console.error('Invasion loading error:', error.message);
    return [];
  }
}

/* =====================================================
   9. PUBLIC WEBSITE API
===================================================== */

app.get('/api/health', (_req, res) => {
  res.json({
    success: true,
    database: databaseReady ? 'connected' : 'loading',
    maintenance: maintenanceMode,
    timestamp: new Date().toISOString()
  });
});

app.get('/api/map', async (_req, res) => {
  if (!databaseReady) {
    return res.status(503).json({
      success: false,
      error: 'Map database is still loading.'
    });
  }

  res.json({
    ...getMapResponse(),
    invasions: await getScheduledInvasions()
  });
});

app.get('/api/states', (_req, res) => {
  if (!databaseReady) {
    return res.status(503).json({
      success: false,
      error: 'Database is loading.'
    });
  }

  res.json({
    success: true,
    states: getStateOwnership()
  });
});

app.get('/api/armies', (_req, res) => {
  if (!databaseReady) {
    return res.status(503).json({
      success: false,
      error: 'Database is loading.'
    });
  }

  res.json({
    success: true,
    armies: armyEntries()
      .map(([name, army]) => ({
        name,
        points: army.points,
        land: getArmyLand(name),
        color: army.color,
        link: army.link,
        leaders: army.leaders,
        controlledStates: getStateOwnership()
          .filter(state => state.owner?.toLowerCase() === name.toLowerCase())
          .map(state => state.name)
      }))
      .sort((a, b) => b.points - a.points)
  });
});

app.get('/api/news', async (_req, res) => {
  try {
    if (!newsCollection) {
      return res.status(503).json({
        success: false,
        error: 'News is loading.'
      });
    }

    const news = await newsCollection.find({})
      .sort({ createdAt: -1 })
      .limit(20)
      .toArray();

    res.json({ success: true, news });
  } catch (error) {
    console.error('News API error:', error.message);

    res.status(500).json({
      success: false,
      error: 'Could not load news.'
    });
  }
});

/* =====================================================
   10. STAFF API: CLAIM INDIVIDUAL LAND
===================================================== */

// A website manager may assign individual pieces of land.
// State control is recalculated from all pieces automatically.

app.patch('/api/map/:server', requireWebsiteManager, async (req, res) => {
  try {
    if (!databaseReady) {
      return res.status(503).json({
        success: false,
        error: 'Database is loading.'
      });
    }

    const piece = findLandPiece(req.params.server);
    const input = req.body?.owner;

    if (!piece) {
      return res.status(404).json({
        success: false,
        error: 'Land piece not found.'
      });
    }

    if (typeof input !== 'string' || !input.trim()) {
      return res.status(400).json({
        success: false,
        error: 'Provide an army name or Freeland.'
      });
    }

    let owner = 'Freeland';

    if (input.trim().toLowerCase() !== 'freeland') {
      owner = findArmy(input);

      if (!owner) {
        return res.status(400).json({
          success: false,
          error: 'That army is not registered.'
        });
      }
    }

    const previousOwner = map[piece];
    map[piece] = owner;

    syncArmyLand();

    await saveMap();
    await saveArmies();

    res.json({
      success: true,
      piece,
      previousOwner,
      owner,
      states: getStateOwnership()
    });
  } catch (error) {
    console.error('Land update error:', error.message);

    res.status(500).json({
      success: false,
      error: 'Could not update land.'
    });
  }
});

/* =====================================================
   11. STAFF API: REGISTER / UPDATE ARMY
===================================================== */

app.put('/api/armies/:name', requireWebsiteManager, async (req, res) => {
  try {
    if (!databaseReady) {
      return res.status(503).json({
        success: false,
        error: 'Database is loading.'
      });
    }

    const name = String(req.params.name || '').trim();

    if (!name || name.length > 60 || name === '_system') {
      return res.status(400).json({
        success: false,
        error: 'Army names must be 1–60 characters.'
      });
    }

    const existing = findArmy(name);
    const finalName = existing || name;
    const current = armies[finalName] || normalizeArmy({});
    const body = req.body || {};

    if (
      body.points !== undefined &&
      (!Number.isFinite(Number(body.points)) || Number(body.points) < 0)
    ) {
      return res.status(400).json({
        success: false,
        error: 'Points must be a non-negative number.'
      });
    }

    if (
      body.color !== undefined &&
      (typeof body.color !== 'string' ||
        !/^#[0-9a-fA-F]{6}$/.test(body.color))
    ) {
      return res.status(400).json({
        success: false,
        error: 'Invalid army color.'
      });
    }

    if (body.leaders !== undefined && !Array.isArray(body.leaders)) {
      return res.status(400).json({
        success: false,
        error: 'Leaders must be an array.'
      });
    }

    if (body.link !== undefined && typeof body.link !== 'string') {
      return res.status(400).json({
        success: false,
        error: 'Link must be text.'
      });
    }

    armies[finalName] = {
      ...current,
      points: body.points === undefined
        ? current.points
        : Number(body.points),
      color: body.color === undefined ? current.color : body.color,
      link: body.link === undefined ? current.link : body.link,
      leaders: body.leaders === undefined
        ? current.leaders
        : body.leaders.map(value => String(value).slice(0, 100))
    };

    syncArmyLand();

    await saveArmies();

    res.json({
      success: true,
      army: {
        name: finalName,
        ...armies[finalName]
      }
    });
  } catch (error) {
    console.error('Army update error:', error.message);

    res.status(500).json({
      success: false,
      error: 'Could not save army.'
    });
  }
});

/* =====================================================
   12. STAFF API: REMOVE ARMY
===================================================== */

app.delete('/api/armies/:name', requireWebsiteManager, async (req, res) => {
  try {
    if (!databaseReady) {
      return res.status(503).json({
        success: false,
        error: 'Database is loading.'
      });
    }

    const name = findArmy(req.params.name);

    if (!name) {
      return res.status(404).json({
        success: false,
        error: 'Army not found.'
      });
    }

    for (const piece of LAND_PIECES) {
      if (map[piece].toLowerCase() === name.toLowerCase()) {
        map[piece] = 'Freeland';
      }
    }

    delete armies[name];

    syncArmyLand();

    await saveMap();
    await saveArmies();

    res.json({
      success: true,
      message: `${name} removed. Its land is now Freeland.`,
      states: getStateOwnership()
    });
  } catch (error) {
    console.error('Army deletion error:', error.message);

    res.status(500).json({
      success: false,
      error: 'Could not remove army.'
    });
  }
});

/* =====================================================
   13. MAINTENANCE ANNOUNCEMENT
===================================================== */

const MAINTENANCE_ANNOUNCEMENT = [
  '**Club Penguin 24/7 — Temporary Leave of Absence**',
  'Club Penguin 24/7 is temporarily on leave while leadership issues are addressed.',
  'Operations may be paused until further notice.',
  'Questions: contact.cp247@proton.me',
  'Thank you for your patience.',
  '— Club Penguin 24/7 Leadership'
].join('\n\n');

/* =====================================================
   14. DISCORD COMMAND HELPERS
===================================================== */

async function sendHelp(message) {
  const embed = new EmbedBuilder()
    .setColor('#3498db')
    .setTitle('Club Penguin 24/7 Commands')
    .setDescription([
      '**General**',
      '`!help` — Show commands',
      '`!rules` — View rules',
      '`!invite` — Get invite link',
      '`!statusreport` — View status',
      '`!map` — View land ownership',
      '`!states` — View state ownership',
      '`!armies` — View armies',
      '`!top10` — Army leaderboard',
      '`!lastmonth` — Previous leaderboard',
      '`!latestnews` — Recent news',
      '',
      '**Head Officers**',
      '`!army register "Army Name"`',
      '`!army remove "Army Name"`',
      '`!land add "Land Name" "Army Name"`',
      '`!land remove "Land Name"`',
      '`!points "Army Name" amount`',
      '`!battle "Army Name" win|loss|tie`',
      '`!tournament "Army Name" participation|win|runner-up`',
      '`!invasion "Army Name" success|defend`',
      '`!promote @user @role`',
      '`!demote @user @role`',
      '`!maintenance on|off`',
      '',
      '**Staff**',
      '`!warn @user reason`',
      '`!kick @user reason`',
      '`!ban @user reason`',
      '',
      '**Editors**',
      '`!news Title | Content`'
    ].join('\n'));

  await message.reply({ embeds: [embed] });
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

/* =====================================================
   15. DISCORD COMMAND HANDLER
===================================================== */

client.on('messageCreate', async message => {
  try {
    if (message.author.bot || !message.guild) return;
    if (!message.content.startsWith(PREFIX)) return;

    const content = message.content.slice(PREFIX.length).trim();
    const firstSpace = content.indexOf(' ');

    const command = (
      firstSpace === -1 ? content : content.slice(0, firstSpace)
    ).toLowerCase();

    const rawArgs = firstSpace === -1 ? '' : content.slice(firstSpace + 1);
    const args = parseArguments(rawArgs);

    if (!canUseBot(message.member)) {
      await message.reply(MAINTENANCE_ANNOUNCEMENT);
      return;
    }

    if (
      !databaseReady &&
      !['help', 'rules', 'invite', 'statusreport'].includes(command)
    ) {
      await message.reply('The database is loading. Try again shortly.');
      return;
    }

    if (command === 'help') return sendHelp(message);

    if (command === 'invite') {
      return message.reply(`Join Club Penguin 24/7: ${INVITE_LINK}`);
    }

    if (command === 'rules') {
      return message.reply({
        embeds: [
          new EmbedBuilder()
            .setColor('#3498db')
            .setTitle('Club Penguin 24/7 Rules')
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

    if (command === 'statusreport') {
      return message.reply({
        embeds: [
          new EmbedBuilder()
            .setColor(databaseReady ? '#2ecc71' : '#e67e22')
            .setTitle('Club Penguin 24/7 Status')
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

    if (command === 'maintenance') {
      if (!isHeadOfficer(message.member)) {
        return message.reply('Only Head Officers can change maintenance mode.');
      }

      const setting = (args[0] || '').toLowerCase();

      if (!['on', 'off'].includes(setting)) {
        return message.reply('Use `!maintenance on` or `!maintenance off`.');
      }

      maintenanceMode = setting === 'on';

      await logAction(
        message.guild,
        `${message.author.tag} changed maintenance mode to ${setting}.`
      );

      if (maintenanceMode) {
        await message.channel.send(MAINTENANCE_ANNOUNCEMENT);
      }

      updateBotPresence();

      return message.reply(`Maintenance mode: **${setting.toUpperCase()}**.`);
    }

    if (command === 'map') {
      const description = LAND_PIECES.map(piece =>
        `**${piece}** — ${map[piece] || 'Freeland'}`
      ).join('\n');

      return message.reply({
        embeds: [
          new EmbedBuilder()
            .setColor('#3498db')
            .setTitle('Club Penguin 24/7 — Land Ownership')
            .setDescription(description.slice(0, 4000))
            .setFooter({ text: 'Open the website for the interactive map.' })
        ]
      });
    }

    if (command === 'states') {
      const description = getStateOwnership().map(state =>
        `**${state.name}** — ${state.owner || 'Contested / Unclaimed'} ` +
        `(${state.claimedPieces}/${state.totalPieces} pieces claimed)`
      ).join('\n');

      return message.reply({
        embeds: [
          new EmbedBuilder()
            .setColor('#3498db')
            .setTitle('State Control')
            .setDescription(description)
        ]
      });
    }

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

    if (command === 'top10') {
      const top = armyEntries()
        .sort((a, b) => b[1].points - a[1].points)
        .slice(0, 10);

      return message.reply({
        embeds: [
          new EmbedBuilder()
            .setColor('#f1c40f')
            .setTitle('Army Top 10')
            .setDescription(top.length
              ? top.map(([name, army], index) =>
                  `**${index + 1}. ${name}** — ${army.points} points`
                ).join('\n')
              : 'No armies are registered.')
        ]
      });
    }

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
                ).join('\n')
            )
        ]
      });
    }

    if (command === 'latestnews') {
      const items = await newsCollection.find({})
        .sort({ createdAt: -1 })
        .limit(5)
        .toArray();

      if (!items.length) {
        return message.reply('There are no news reports yet.');
      }

      return message.reply({
        embeds: [
          new EmbedBuilder()
            .setColor('#3498db')
            .setTitle('Latest Club Penguin 24/7 News')
            .setDescription(
              items.map(item =>
                `**${String(item.title || 'Untitled').slice(0, 200)}**\n` +
                `${String(item.content || '').slice(0, 700)}`
              ).join('\n\n').slice(0, 4000)
            )
        ]
      });
    }

    if (command === 'news') {
      if (!isEditor(message.member)) {
        return message.reply('You need the Editor or Head Officer role.');
      }

      const separator = rawArgs.indexOf('|');

      if (separator < 1 || !rawArgs.slice(separator + 1).trim()) {
        return message.reply('Usage: `!news Title | News content`');
      }

      const title = rawArgs.slice(0, separator).trim().replace(/^["']|["']$/g, '');
      const content = rawArgs.slice(separator + 1).trim();

      if (title.length > 200 || content.length > 5000) {
        return message.reply('Title limit: 200 characters. Content limit: 5,000.');
      }

      await saveNewsItem({
        title,
        content,
        author: message.author.tag,
        authorId: message.author.id
      });

      await logAction(message.guild, `${message.author.tag} published news: ${title}`);

      return message.reply(`News published: **${title}**`);
    }

    if (command === 'army') {
      if (!isHeadOfficer(message.member)) {
        return message.reply('Only Head Officers can manage armies.');
      }

      const action = (args[0] || '').toLowerCase();
      const name = args.slice(1).join(' ').trim();

      if (!name) {
        return message.reply(
          'Use `!army register "Army Name"` or `!army remove "Army Name"`.'
        );
      }

      if (action === 'register') {
        if (name.length > 60 || name.toLowerCase() === '_system') {
          return message.reply('Army names must be 1–60 characters.');
        }

        if (findArmy(name)) {
          return message.reply('That army already exists.');
        }

        armies[name] = normalizeArmy({});
        await saveArmies();

        await logAction(message.guild, `${message.author.tag} registered ${name}.`);

        return message.reply(`**${name}** registered with 1,000 points.`);
      }

      if (action === 'remove') {
        const existing = findArmy(name);

        if (!existing) return message.reply('Army not found.');

        for (const piece of LAND_PIECES) {
          if (map[piece].toLowerCase() === existing.toLowerCase()) {
            map[piece] = 'Freeland';
          }
        }

        delete armies[existing];
        syncArmyLand();

        await saveMap();
        await saveArmies();

        await logAction(message.guild, `${message.author.tag} removed ${existing}.`);

        return message.reply(
          `**${existing}** removed. Its land is now Freeland.`
        );
      }

      return message.reply('Use `!army register "Army Name"` or `!army remove "Army Name"`.');
    }

    if (command === 'land') {
      if (!isHeadOfficer(message.member)) {
        return message.reply('Only Head Officers can manage land.');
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

        if (!owner) return message.reply('That army is not registered.');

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

        await logAction(message.guild, `${message.author.tag} made ${piece} Freeland.`);

        return message.reply(`**${piece}** is now Freeland.`);
      }

      return message.reply(
        'Use `!land add "Land Name" "Army Name"` or `!land remove "Land Name"`.'
      );
    }

    if (command === 'points') {
      if (!isHeadOfficer(message.member)) {
        return message.reply('Only Head Officers can edit points.');
      }

      const amount = Number(args[args.length - 1]);
      const name = findArmy(args.slice(0, -1).join(' '));

      if (!name || !Number.isFinite(amount) || amount < 0) {
        return message.reply('Usage: `!points "Army Name" amount`');
      }

      armies[name].points = amount;
      await saveArmies();

      await logAction(message.guild, `${message.author.tag} set ${name} to ${amount} points.`);

      return message.reply(`**${name}** now has **${amount}** points.`);
    }

    if (command === 'battle' || command === 'tournament' || command === 'invasion') {
      if (!isHeadOfficer(message.member)) {
        return message.reply('Only Head Officers can record results.');
      }

      const result = (args[args.length - 1] || '').toLowerCase();
      const name = findArmy(args.slice(0, -1).join(' '));

      if (!name) return message.reply('Army not found.');

      const tables = {
        battle: { win: 10, loss: -5, tie: 3 },
        tournament: { participation: 10, win: 30, 'runner-up': 15 },
        invasion: { success: 15, defend: 10 }
      };

      const amount = tables[command][result];

      if (amount === undefined) {
        return message.reply(
          command === 'battle'
            ? 'Use win, loss, or tie.'
            : command === 'tournament'
              ? 'Use participation, win, or runner-up.'
              : 'Use success or defend.'
        );
      }

      addArmyPoints(name, amount);
      await saveArmies();

      await logAction(
        message.guild,
        `${message.author.tag} recorded ${command} ${result} for ${name}: ${amount >= 0 ? '+' : ''}${amount}.`
      );

      return message.reply(
        `Recorded **${command}: ${result}** for **${name}**. ` +
        `Change: ${amount >= 0 ? '+' : ''}${amount} points.`
      );
    }

    if (command === 'promote' || command === 'demote') {
      if (!isHeadOfficer(message.member)) {
        return message.reply('Only Head Officers can manage roles.');
      }

      const target = message.mentions.members.first();
      const role = message.mentions.roles.first();

      if (!target || !role) {
        return message.reply(`Usage: !${command} @user @role`);
      }

      const botMember = message.guild.members.me;

      if (
        !botMember.permissions.has('ManageRoles') ||
        role.position >= botMember.roles.highest.position
      ) {
        return message.reply('I cannot manage that role. Check role hierarchy and permissions.');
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

    if (['warn', 'kick', 'ban'].includes(command)) {
      if (!isStaff(message.member)) {
        return message.reply('You need the staff role to use this command.');
      }

      const target = message.mentions.members.first();

      if (!target) {
        return message.reply(`Usage: !${command} @user reason`);
      }

      if (target.id === message.author.id) {
        return message.reply('You cannot use this command on yourself.');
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

        return message.reply(`Warning recorded for ${target}. Reason: ${reason}`);
      }

      if (!isHeadOfficer(message.member)) {
        return message.reply('Only Head Officers can kick or ban members.');
      }

      if (command === 'kick') {
        if (!target.kickable) return message.reply('I cannot kick that member.');
        await target.kick(reason);
      } else {
        if (!target.bannable) return message.reply('I cannot ban that member.');
        await target.ban({ reason });
      }

      await logAction(
        message.guild,
        `${command.toUpperCase()}: ${target.user.tag} by ${message.author.tag}. Reason: ${reason}`
      );

      return message.reply(`${target.user.tag} was ${command === 'kick' ? 'kicked' : 'banned'}.`);
    }
  } catch (error) {
    console.error('Discord command error:', error);

    if (message.channel?.isTextBased()) {
      await message.reply(
        'Something went wrong. Check the Render logs for details.'
      ).catch(() => {});
    }
  }
});

/* =====================================================
   16. MONTHLY SCORE RESET
===================================================== */

async function checkMonthlyReset() {
  if (!databaseReady) return;

  const current = monthKey();
  const previous = armies._system.month || current;

  if (previous === current) return;

  if (!armies._system.history) armies._system.history = {};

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

  console.log(`Monthly reset completed. Archived ${previous}.`);
}

/* =====================================================
   17. BOT PRESENCE
===================================================== */

const PRESENCE_MESSAGES = [
  'Club Penguin 24/7 is on leave',
  'Temporary leave of absence',
  'Leadership issues are being addressed',
  'Use !help for available commands'
];

let presenceIndex = 0;

function updateBotPresence() {
  if (!client.user) return;

  client.user.setPresence({
    activities: [{
      name: maintenanceMode
        ? PRESENCE_MESSAGES[presenceIndex % PRESENCE_MESSAGES.length]
        : 'Club Penguin 24/7',
      type: ActivityType.Playing
    }],
    status: maintenanceMode ? 'idle' : 'online'
  });

  presenceIndex++;
}


/* =====================================================
   18. STARTUP — DIAGNOSTIC VERSION
===================================================== */

async function startBot() {
  console.log('[STARTUP] Starting Club Penguin 24/7...');
  console.log('[STARTUP] Node.js:', process.version);
  console.log('[STARTUP] Discord token configured:', Boolean(
    process.env.DISCORD_TOKEN &&
    process.env.DISCORD_TOKEN.trim()
  ));

  // Start the API independently so it remains available
  // even if Discord login encounters a problem.
  const server = app.listen(PORT, '0.0.0.0', () => {
    console.log(`[API] Listening on port ${PORT}.`);
  });

  server.on('error', error => {
    console.error('[API] Server error:', error);
  });

  // Connect to MongoDB.
  try {
    console.log('[DATABASE] Connecting to MongoDB...');

    await mongoClient.connect();

    database = mongoClient.db();
    stateCollection = database.collection('botState');
    newsCollection = database.collection('news');

    await loadDatabaseData();

    console.log('[DATABASE] MongoDB connected and data loaded.');
  } catch (error) {
    console.error('[DATABASE] Startup error:', error);
    console.error(
      '[DATABASE] The API will stay running, but database features may not work.'
    );
  }

  // Validate the Discord token configuration.
  const token = process.env.DISCORD_TOKEN?.trim();

  if (!token) {
    console.error(
      '[DISCORD] ERROR: DISCORD_TOKEN is missing or empty in Render Environment.'
    );
    return;
  }

  // Connect the Discord bot and diagnose a stalled login.
  try {
    console.log('[DISCORD] Attempting Discord login...');

    const loginTimeout = setTimeout(() => {
      console.error(
        '[DISCORD] Login is still pending after 30 seconds.'
      );
      console.error(
        '[DISCORD] Check the Discord Gateway connection and Render network logs.'
      );
    }, 30000);

    loginTimeout.unref();

    await client.login(token);

    clearTimeout(loginTimeout);
    console.log('[DISCORD] Login request completed.');
  } catch (error) {
    console.error('[DISCORD] LOGIN FAILED:', error);
  }


client.once('ready', async () => {
  console.log(`[DISCORD] Successfully logged in as ${client.user.tag}.`);
  console.log(`[DISCORD] Bot user ID: ${client.user.id}`);
  console.log(
    `[DISCORD] Maintenance mode: ${maintenanceMode ? 'ON' : 'OFF'}`
  );

  updateBotPresence();
  setInterval(updateBotPresence, 60 * 1000);

  try {
    await checkMonthlyReset();
  } catch (error) {
    console.error('[SCORES] Monthly reset error:', error);
  }

  setInterval(async () => {
    try {
      await checkMonthlyReset();
    } catch (error) {
      console.error('[SCORES] Monthly reset error:', error);
    }
  }, 60 * 60 * 1000);
});

client.on('error', error => {
  console.error('[DISCORD] Client error:', error);
});

client.on('shardError', error => {
  console.error('[DISCORD] Gateway shard error:', error);
});

client.on('shardDisconnect', (event, shardId) => {
  console.warn(
    `[DISCORD] Shard ${shardId} disconnected. Code: ${event.code}`
  );
});

client.on('shardReconnecting', shardId => {
  console.log(`[DISCORD] Shard ${shardId} reconnecting...`);
});

client.on('shardResume', (shardId, replayedEvents) => {
  console.log(
    `[DISCORD] Shard ${shardId} resumed. Replayed events: ${replayedEvents}`
  );
});

process.on('unhandledRejection', error => {
  console.error('[PROCESS] Unhandled promise rejection:', error);
});

process.on('uncaughtException', error => {
  console.error('[PROCESS] Uncaught exception:', error);
});

  } catch (error) {
    console.error('[DISCORD] LOGIN FAILED:', error);
  }
} // Closes startBot()
});
