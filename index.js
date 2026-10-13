
require('dotenv').config();

const {
  Client,
  GatewayIntentBits,
  Partials,
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ActivityType
} = require('discord.js');

const express = require('express');
const { MongoClient } = require('mongodb');

/* =========================
   CONFIGURATION
========================= */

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

const MAINTENANCE_MODE =
  process.env.MAINTENANCE_MODE !== 'false';

/* =========================
   CLUB PENGUIN SERVERS
========================= */

const SERVERS = [
  'Frosty Falls',
  'Penguin Peak',
  'Icy Isles',
  'Snowdrift',
  'Polar Pines',
  'Crystal Cove',
  'Frostbite Bay',
  'Winterwood',
  'Glacier Grove',
  'Arctic Breeze',
  'Snowcap',
  'Frozen Fjord',
  'Chill Valley',
  'Icicle Isle',
  'Blizzard Bay',
  'Frostfall',
  'Penguin Pines',
  'Snowy Summit',
  'Arctic Harbor',
  'Crystal Glacier',
  'Winter Wave',
  'Frosty Harbor',
  'Icebound',
  'Snowstorm',
  'Polar Point'
];

/* =========================
   DISCORD CLIENT
========================= */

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

/* =========================
   EXPRESS WEB SERVER
========================= */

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
    'GET, POST, PATCH, DELETE, OPTIONS'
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
    service: 'Club Penguin 24/7 Bot API',
    status: 'online'
  });
});

/* =========================
   MONGODB CONNECTION
========================= */

if (!process.env.MONGODB_URI) {
  console.error(
    'ERROR: MONGODB_URI is missing from Render environment variables.'
  );
  process.exit(1);
}

const mongoClient = new MongoClient(
  process.env.MONGODB_URI,
  {
    serverSelectionTimeoutMS: 15000
  }
);

let database = null;
let stateCollection = null;
let newsCollection = null;
let databaseReady = false;

/* =========================
   INITIAL DATA
========================= */

let map = Object.fromEntries(
  SERVERS.map(server => [server, 'Freeland'])
);

let armies = {
  _system: {
    month: new Date().toISOString().slice(0, 7),
    history: {}
  }
};

let maintenanceMode = MAINTENANCE_MODE;

/* =========================
   MAINTENANCE ANNOUNCEMENT
========================= */

const MAINTENANCE_ANNOUNCEMENT = [
  '**Club Penguin 24/7 — Temporary Leave of Absence**',
  'Club Penguin 24/7 is temporarily on leave while leadership issues are addressed.',
  'Operations may be paused until further notice. This is a temporary leave, not a permanent closure.',
  'Questions or concerns? Contact contact.cp247@proton.me',
  'Thank you for your patience.',
  '— Club Penguin 24/7 Leadership'
].join('\n\n');

/* =========================
   SECTION 1 COMPLETE
   More functions and routes
   will be added in Sections 2–5.
========================= */


/* =========================
   SECTION 2 — DATABASE & HELPERS
========================= */

function monthKey() {
  return new Date().toISOString().slice(0, 7);
}

function normalizeArmy(army) {
  return {
    points: Number(army?.points ?? 1000),
    land: Array.isArray(army?.land) ? army.land : [],
    color: typeof army?.color === 'string' ? army.color : '#3498db',
    link: typeof army?.link === 'string' ? army.link : '',
    leaders: Array.isArray(army?.leaders) ? army.leaders : []
  };
}

function normalizeArmies(saved) {
  const result = {
    _system: {
      month: saved?._system?.month || monthKey(),
      history: saved?._system?.history || {}
    }
  };

  if (saved && typeof saved === 'object') {
    for (const [name, data] of Object.entries(saved)) {
      if (name === '_system') continue;
      result[name] = normalizeArmy(data);
    }
  }

  return result;
}

async function saveMap() {
  if (!stateCollection) return;

  await stateCollection.updateOne(
    { _id: 'main' },
    { $set: { map } },
    { upsert: true }
  );
}

async function saveArmies() {
  if (!stateCollection) return;

  await stateCollection.updateOne(
    { _id: 'main' },
    { $set: { armies } },
    { upsert: true }
  );
}

async function saveNewsItem(item) {
  if (!newsCollection) {
    throw new Error('News database is not ready.');
  }

  await newsCollection.insertOne({
    ...item,
    createdAt: new Date()
  });
}

async function loadDatabaseData() {
  const saved = await stateCollection.findOne({ _id: 'main' });

  if (saved?.map && typeof saved.map === 'object') {
    map = { ...map, ...saved.map };
  }

  // Make sure every configured server has an owner.
  for (const server of SERVERS) {
    if (typeof map[server] !== 'string') {
      map[server] = 'Freeland';
    }
  }

  if (saved?.armies && typeof saved.armies === 'object') {
    armies = normalizeArmies(saved.armies);
  } else {
    armies = normalizeArmies(armies);
  }

  // Keep saved server ownership and army land lists consistent.
  for (const [armyName, army] of Object.entries(armies)) {
    if (armyName === '_system') continue;

    army.land = SERVERS.filter(
      server => map[server].toLowerCase() === armyName.toLowerCase()
    );
  }

  await saveMap();
  await saveArmies();

  databaseReady = true;
  console.log('MongoDB data loaded: map and armies.');
}

function findServer(name) {
  if (!name) return null;

  return SERVERS.find(
    server => server.toLowerCase() === name.trim().toLowerCase()
  ) || null;
}

function findArmy(name) {
  if (!name) return null;

  return Object.keys(armies).find(
    armyName =>
      armyName !== '_system' &&
      armyName.toLowerCase() === name.trim().toLowerCase()
  ) || null;
}

function armyEntries() {
  return Object.entries(armies)
    .filter(([name, data]) =>
      name !== '_system' &&
      data &&
      typeof data === 'object'
    );
}

function isHeadOfficer(member) {
  return Boolean(
    member?.roles?.cache?.has(HEAD_OFFICER_ROLE_ID)
  );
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
  // During maintenance, only Head Officers can use commands.
  if (maintenanceMode) {
    return isHeadOfficer(member);
  }

  return true;
}

async function logAction(guild, message) {
  try {
    if (!guild || !LOG_CHANNEL_ID) return;

    const channel = await guild.channels
      .fetch(LOG_CHANNEL_ID)
      .catch(() => null);

    if (!channel || !channel.isTextBased()) return;

    await channel.send({
      embeds: [
        new EmbedBuilder()
          .setColor('#3498db')
          .setDescription(String(message).slice(0, 4000))
          .setTimestamp()
      ]
    });
  } catch (error) {
    console.error('Logging error:', error.message);
  }
}

function formatArmyList() {
  const entries = armyEntries();

  if (!entries.length) {
    return 'No armies are registered yet.';
  }

  return entries
    .sort((a, b) => b[1].points - a[1].points)
    .map(([name, army], index) =>
      `**${index + 1}. ${name}** — ${army.points} points | ${army.land.length} servers`
    )
    .join('\n');
}

function formatServerMap() {
  return SERVERS.map(server => {
    const owner = map[server] || 'Freeland';
    return `**${server}** — ${owner}`;
  }).join('\n');
}

/* =========================
   SECTION 2 COMPLETE
========================= */


/* =========================
   SECTION 3 — WEBSITE API
========================= */

const SUPABASE_URL = (
  process.env.SUPABASE_URL || ''
).replace(/\/+$/, '');

const SUPABASE_SERVICE_ROLE_KEY =
  process.env.SUPABASE_SERVICE_ROLE_KEY || '';

function supabaseReady() {
  return Boolean(
    SUPABASE_URL && SUPABASE_SERVICE_ROLE_KEY
  );
}

async function supabaseRequest(path, options = {}) {
  if (!supabaseReady()) {
    throw new Error('Supabase environment variables are missing.');
  }

  const response = await fetch(
    `${SUPABASE_URL}${path}`,
    {
      ...options,
      headers: {
        apikey: SUPABASE_SERVICE_ROLE_KEY,
        Authorization:
          `Bearer ${SUPABASE_SERVICE_ROLE_KEY}`,
        'Content-Type': 'application/json',
        ...(options.headers || {})
      }
    }
  );

  const body = await response.text();

  if (!response.ok) {
    throw new Error(
      `Supabase returned ${response.status}: ${body.slice(0, 300)}`
    );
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

  const authorization = req.headers.authorization || '';
  const match = authorization.match(/^Bearer\s+(.+)$/i);

  if (!match) {
    return {
      ok: false,
      status: 401,
      error: 'Please sign in first.'
    };
  }

  const accessToken = match[1];

  try {
    // Validate the user's access token with Supabase Auth.
    const userResponse = await fetch(
      `${SUPABASE_URL}/auth/v1/user`,
      {
        headers: {
          apikey: SUPABASE_SERVICE_ROLE_KEY,
          Authorization: `Bearer ${accessToken}`
        }
      }
    );

    if (!userResponse.ok) {
      return {
        ok: false,
        status: 401,
        error: 'Your session is invalid or expired.'
      };
    }

    const user = await userResponse.json();

    if (!user?.id) {
      return {
        ok: false,
        status: 401,
        error: 'Could not verify your account.'
      };
    }

    const staffRows = await supabaseRequest(
      '/rest/v1/staff_members' +
      '?select=user_id,display_name,role,active' +
      `&user_id=eq.${encodeURIComponent(user.id)}` +
      '&active=eq.true&limit=1'
    );

    const staff = Array.isArray(staffRows)
      ? staffRows[0]
      : null;

    if (!staff) {
      return {
        ok: false,
        status: 403,
        error: 'Your account is not an active staff member.'
      };
    }

    const role = String(staff.role || '')
      .trim()
      .toLowerCase();

    const allowedRoles = [
      'head officer',
      'chief executive producer'
    ];

    if (!allowedRoles.includes(role)) {
      return {
        ok: false,
        status: 403,
        error: 'You do not have permission to manage the website.'
      };
    }

    return {
      ok: true,
      user,
      staff
    };
  } catch (error) {
    console.error('Website staff verification failed:', error.message);

    return {
      ok: false,
      status: 503,
      error: 'Staff verification is temporarily unavailable.'
    };
  }
}

function requireWebsiteManager(req, res, next) {
  verifyWebsiteManager(req)
    .then(result => {
      if (!result.ok) {
        return res.status(result.status).json({
          success: false,
          error: result.error
        });
      }

      req.websiteStaff = result.staff;
      req.websiteUser = result.user;
      next();
    })
    .catch(error => {
      console.error('Website authorization error:', error.message);

      if (!res.headersSent) {
        res.status(500).json({
          success: false,
          error: 'Website authorization failed.'
        });
      }
    });
}

async function getScheduledInvasions() {
  if (!supabaseReady()) return [];

  try {
    const rows = await supabaseRequest(
      '/rest/v1/events' +
      '?select=id,event_type,title,attacking_army,defending_army,' +
      'target_server,event_time,description,status' +
      '&status=eq.approved' +
      '&order=event_time.asc&limit=50'
    );

    return Array.isArray(rows) ? rows : [];
  } catch (error) {
    console.error('Could not load scheduled invasions:', error.message);
    return [];
  }
}

/* ---------- PUBLIC API: HEALTH ---------- */

app.get('/api/health', (_req, res) => {
  res.json({
    success: true,
    database: databaseReady ? 'connected' : 'loading',
    maintenance: maintenanceMode,
    timestamp: new Date().toISOString()
  });
});

/* ---------- PUBLIC API: MAP ---------- */

app.get('/api/map', async (_req, res) => {
  try {
    res.json({
      success: true,
      servers: SERVERS.map(name => ({
        name,
        owner: map[name] || 'Freeland'
      })),
      map,
      invasions: await getScheduledInvasions()
    });
  } catch (error) {
    console.error('Map API error:', error.message);

    res.status(500).json({
      success: false,
      error: 'Could not load the map.'
    });
  }
});

/* ---------- PUBLIC API: ARMIES ---------- */

app.get('/api/armies', (_req, res) => {
  try {
    const result = armyEntries()
      .map(([name, army]) => ({
        name,
        points: army.points,
        land: army.land,
        color: army.color,
        link: army.link,
        leaders: army.leaders
      }))
      .sort((a, b) => b.points - a.points);

    res.json({
      success: true,
      armies: result
    });
  } catch (error) {
    console.error('Armies API error:', error.message);

    res.status(500).json({
      success: false,
      error: 'Could not load armies.'
    });
  }
});

/* ---------- PUBLIC API: NEWS ---------- */

app.get('/api/news', async (_req, res) => {
  try {
    if (!newsCollection) {
      return res.status(503).json({
        success: false,
        error: 'News is still loading.'
      });
    }

    const news = await newsCollection
      .find({})
      .sort({ createdAt: -1 })
      .limit(20)
      .toArray();

    res.json({
      success: true,
      news
    });
  } catch (error) {
    console.error('News API error:', error.message);

    res.status(500).json({
      success: false,
      error: 'Could not load news.'
    });
  }
});

/* ---------- MANAGER API: UPDATE SERVER OWNER ---------- */

app.patch(
  '/api/map/:server',
  requireWebsiteManager,
  async (req, res) => {
    try {
      if (!databaseReady) {
        return res.status(503).json({
          success: false,
          error: 'Database is still loading.'
        });
      }

      const server = findServer(req.params.server);
      const ownerInput = req.body?.owner;

      if (!server) {
        return res.status(404).json({
          success: false,
          error: 'Server not found.'
        });
      }

      if (typeof ownerInput !== 'string' || !ownerInput.trim()) {
        return res.status(400).json({
          success: false,
          error: 'Provide an army name or Freeland as the owner.'
        });
      }

      const owner = ownerInput.trim();

      if (
        owner.toLowerCase() !== 'freeland' &&
        !findArmy(owner)
      ) {
        return res.status(400).json({
          success: false,
          error: 'That army is not registered.'
        });
      }

      map[server] = owner.toLowerCase() === 'freeland'
        ? 'Freeland'
        : findArmy(owner);

      for (const [armyName, army] of armyEntries()) {
        army.land = SERVERS.filter(
          name =>
            map[name].toLowerCase() === armyName.toLowerCase()
        );
      }

      await saveMap();
      await saveArmies();

      res.json({
        success: true,
        server,
        owner: map[server]
      });
    } catch (error) {
      console.error('Map update error:', error.message);

      res.status(500).json({
        success: false,
        error: 'Could not update the map.'
      });
    }
  }
);

/* ---------- MANAGER API: CREATE OR UPDATE ARMY ---------- */

app.put(
  '/api/armies/:name',
  requireWebsiteManager,
  async (req, res) => {
    try {
      if (!databaseReady) {
        return res.status(503).json({
          success: false,
          error: 'Database is still loading.'
        });
      }

      const name = String(req.params.name || '').trim();
      const points = req.body?.points;
      const color = req.body?.color;
      const link = req.body?.link;
      const leaders = req.body?.leaders;

      if (!name || name.length > 60 || name === '_system') {
        return res.status(400).json({
          success: false,
          error: 'Provide a valid army name (1–60 characters).'
        });
      }

      const existingName = findArmy(name);
      const finalName = existingName || name;
      const current = armies[finalName] || normalizeArmy({});

      if (
        points !== undefined &&
        (!Number.isFinite(Number(points)) || Number(points) < 0)
      ) {
        return res.status(400).json({
          success: false,
          error: 'Points must be a non-negative number.'
        });
      }

      if (
        color !== undefined &&
        (typeof color !== 'string' ||
          !/^#[0-9a-fA-F]{6}$/.test(color))
      ) {
        return res.status(400).json({
          success: false,
          error: 'Color must be a hex value such as #3498db.'
        });
      }

      if (link !== undefined && typeof link !== 'string') {
        return res.status(400).json({
          success: false,
          error: 'Link must be text.'
        });
      }

      if (leaders !== undefined && !Array.isArray(leaders)) {
        return res.status(400).json({
          success: false,
          error: 'Leaders must be a list.'
        });
      }

      armies[finalName] = {
        ...current,
        points: points === undefined
          ? current.points
          : Number(points),
        color: color === undefined ? current.color : color,
        link: link === undefined ? current.link : link,
        leaders: leaders === undefined
          ? current.leaders
          : leaders.map(value => String(value).slice(0, 100))
      };

      // If the army was renamed only by case, preserve existing ownership.
      for (const server of SERVERS) {
        if (
          map[server].toLowerCase() === finalName.toLowerCase()
        ) {
          map[server] = finalName;
        }
      }

      armies[finalName].land = SERVERS.filter(
        server =>
          map[server].toLowerCase() === finalName.toLowerCase()
      );

      await saveArmies();
      await saveMap();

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
        error: 'Could not save the army.'
      });
    }
  }
);

/* ---------- MANAGER API: DELETE ARMY ---------- */

app.delete(
  '/api/armies/:name',
  requireWebsiteManager,
  async (req, res) => {
    try {
      const name = findArmy(req.params.name);

      if (!name) {
        return res.status(404).json({
          success: false,
          error: 'Army not found.'
        });
      }

      for (const server of SERVERS) {
        if (map[server].toLowerCase() === name.toLowerCase()) {
          map[server] = 'Freeland';
        }
      }

      delete armies[name];

      await saveMap();
      await saveArmies();

      res.json({
        success: true,
        message: `${name} was removed. Its servers are now Freeland.`
      });
    } catch (error) {
      console.error('Army deletion error:', error.message);

      res.status(500).json({
        success: false,
        error: 'Could not delete the army.'
      });
    }
  }
);

/* =========================
   SECTION 3 COMPLETE
========================= */


/* =========================
   SECTION 4 — DISCORD COMMANDS
========================= */

function parseQuotedOrPlain(text) {
  return String(text || '').trim().replace(/^["']|["']$/g, '');
}

function getCommandArguments(content) {
  return content.slice(PREFIX.length).trim().split(/\s+/);
}

function addArmyPoints(armyName, amount) {
  const name = findArmy(armyName);
  if (!name) return null;

  armies[name].points = Math.max(
    0,
    Number(armies[name].points || 0) + amount
  );

  return name;
}

async function sendHelp(message) {
  const embed = new EmbedBuilder()
    .setColor('#3498db')
    .setTitle('Club Penguin 24/7 — Commands')
    .setDescription(
      [
        '**General**',
        '`!help` — Show this help menu',
        '`!rules` — View server rules',
        '`!statusreport` — View bot status',
        '`!map` — View server ownership',
        '`!armies` — View registered armies',
        '`!top10` — View the army leaderboard',
        '`!lastmonth` — View last month’s recorded scores',
        '`!latestnews` — View recent news',
        '`!invite` — Get the server invite',
        '',
        '**Head Officer commands**',
        '`!army register "Army Name"`',
        '`!army remove "Army Name"`',
        '`!land add "Server Name" "Army Name"`',
        '`!land remove "Server Name"`',
        '`!points "Army Name" amount`',
        '`!battle "Army Name" win|loss|tie`',
        '`!tournament "Army Name" participation|win|runner-up`',
        '`!invasion "Army Name" success|defend`',
        '`!promote @user @role`',
        '`!demote @user @role`',
        '`!warn @user reason`',
        '`!kick @user reason`',
        '`!ban @user reason`',
        '`!maintenance on|off`',
        '',
        '**Editor commands**',
        '`!news Title | News content`'
      ].join('\n')
    )
    .setFooter({
      text: 'Some commands require specific staff roles.'
    });

  await message.reply({ embeds: [embed] });
}

client.on('messageCreate', async message => {
  try {
    if (message.author.bot || !message.guild) return;
    if (!message.content.startsWith(PREFIX)) return;

    const parts = getCommandArguments(message.content);
    const command = (parts.shift() || '').toLowerCase();
    const argsText = parts.join(' ').trim();

    // During maintenance, ordinary users receive the announcement.
    if (!canUseBot(message.member)) {
      await message.reply(MAINTENANCE_ANNOUNCEMENT);
      return;
    }

    if (!databaseReady && !['help', 'rules', 'invite', 'statusreport'].includes(command)) {
      await message.reply('The database is still loading. Please try again shortly.');
      return;
    }

    if (command === 'help') {
      return sendHelp(message);
    }

    if (command === 'rules') {
      const embed = new EmbedBuilder()
        .setColor('#3498db')
        .setTitle('Club Penguin 24/7 — Rules')
        .setDescription([
          '1. Treat everyone respectfully.',
          '2. No harassment, threats, or targeted abuse.',
          '3. Do not spam or disrupt events.',
          '4. Keep battles and invasions honest.',
          '5. Do not fake attendance or battle results.',
          '6. Follow staff instructions and use the appropriate channels.',
          '7. Do not exploit bots, APIs, or website features.',
          '8. Contact leadership if you believe a decision was unfair.'
        ].join('\n'));

      return message.reply({ embeds: [embed] });
    }

    if (command === 'invite') {
      return message.reply(`Join Club Penguin 24/7: ${INVITE_LINK}`);
    }

    if (command === 'statusreport') {
      return message.reply({
        embeds: [
          new EmbedBuilder()
            .setColor(databaseReady ? '#2ecc71' : '#e67e22')
            .setTitle('Club Penguin 24/7 — Status')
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
                value: maintenanceMode ? 'Maintenance / leave' : 'Operational',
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

      const setting = (parts[0] || '').toLowerCase();

      if (!['on', 'off'].includes(setting)) {
        return message.reply('Usage: `!maintenance on` or `!maintenance off`');
      }

      maintenanceMode = setting === 'on';

      await logAction(
        message.guild,
        `${message.author.tag} set maintenance mode to ${maintenanceMode ? 'ON' : 'OFF'}.`
      );

      if (maintenanceMode) {
        await message.channel.send(MAINTENANCE_ANNOUNCEMENT);
      }

      return message.reply(
        `Maintenance mode is now **${maintenanceMode ? 'ON' : 'OFF'}**.`
      );
    }

    if (command === 'map') {
      const embed = new EmbedBuilder()
        .setColor('#3498db')
        .setTitle('Club Penguin 24/7 — World Map')
        .setDescription(formatServerMap().slice(0, 4000))
        .setFooter({ text: 'Website map API: /api/map' });

      return message.reply({ embeds: [embed] });
    }

    if (command === 'armies') {
      const embed = new EmbedBuilder()
        .setColor('#3498db')
        .setTitle('Registered Armies')
        .setDescription(formatArmyList().slice(0, 4000));

      return message.reply({ embeds: [embed] });
    }

    if (command === 'top10') {
      const top = armyEntries()
        .sort((a, b) => b[1].points - a[1].points)
        .slice(0, 10);

      const description = top.length
        ? top.map(([name, army], index) =>
            `**${index + 1}. ${name}** — ${army.points} points`
          ).join('\n')
        : 'No armies are registered yet.';

      return message.reply({
        embeds: [
          new EmbedBuilder()
            .setColor('#f1c40f')
            .setTitle('Army Top 10')
            .setDescription(description)
        ]
      });
    }

    if (command === 'lastmonth') {
      const previousDate = new Date();
      previousDate.setUTCDate(1);
      previousDate.setUTCMonth(previousDate.getUTCMonth() - 1);

      const previousMonth = previousDate.toISOString().slice(0, 7);
      const history = armies._system?.history?.[previousMonth];

      if (!history || !Object.keys(history).length) {
        return message.reply(`No saved leaderboard was found for **${previousMonth}**.`);
      }

      const description = Object.entries(history)
        .sort((a, b) => Number(b[1]) - Number(a[1]))
        .slice(0, 10)
        .map(([name, points], index) =>
          `**${index + 1}. ${name}** — ${points} points`
        ).join('\n');

      return message.reply({
        embeds: [
          new EmbedBuilder()
            .setColor('#9b59b6')
            .setTitle(`Previous Month's Top 10 — ${previousMonth}`)
            .setDescription(description || 'No scores recorded.')
        ]
      });
    }

    if (command === 'latestnews') {
      if (!newsCollection) {
        return message.reply('The news database is not ready yet.');
      }

      const items = await newsCollection
        .find({})
        .sort({ createdAt: -1 })
        .limit(5)
        .toArray();

      if (!items.length) {
        return message.reply('There are no news reports yet.');
      }

      const embed = new EmbedBuilder()
        .setColor('#3498db')
        .setTitle('Latest Club Penguin 24/7 News')
        .setDescription(
          items.map(item =>
            `**${String(item.title || 'Untitled').slice(0, 200)}**\n` +
            `${String(item.content || item.description || '').slice(0, 700)}`
          ).join('\n\n').slice(0, 4000)
        );

      return message.reply({ embeds: [embed] });
    }

    if (command === 'news') {
      if (!isEditor(message.member)) {
        return message.reply('You need the Editor or Head Officer role to publish news.');
      }

      const separator = argsText.indexOf('|');

      if (separator < 1 || !argsText.slice(separator + 1).trim()) {
        return message.reply('Usage: `!news Title | News content`');
      }

      const title = parseQuotedOrPlain(argsText.slice(0, separator));
      const content = argsText.slice(separator + 1).trim();

      if (title.length > 200 || content.length > 5000) {
        return message.reply('The title must be 200 characters or less, and the content must be 5,000 characters or less.');
      }

      await saveNewsItem({
        title,
        content,
        author: message.author.tag,
        authorId: message.author.id
      });

      await logAction(
        message.guild,
        `${message.author.tag} published news: ${title}`
      );

      return message.reply(`News published: **${title}**`);
    }

    if (command === 'army') {
      if (!isHeadOfficer(message.member)) {
        return message.reply('Only Head Officers can manage armies.');
      }

      const action = (parts.shift() || '').toLowerCase();
      const name = parseQuotedOrPlain(parts.join(' '));

      if (!name) {
        return message.reply('Usage: `!army register "Army Name"` or `!army remove "Army Name"`');
      }

      if (action === 'register') {
        if (name.length > 60 || name.toLowerCase() === '_system') {
          return message.reply('Army names must be 1–60 characters.');
        }

        if (findArmy(name)) {
          return message.reply('That army is already registered.');
        }

        armies[name] = normalizeArmy({});
        await saveArmies();

        await logAction(message.guild, `${message.author.tag} registered army ${name}.`);
        return message.reply(`Army **${name}** registered with 1,000 points.`);
      }

      if (action === 'remove') {
        const existing = findArmy(name);

        if (!existing) {
          return message.reply('That army is not registered.');
        }

        for (const server of SERVERS) {
          if (map[server].toLowerCase() === existing.toLowerCase()) {
            map[server] = 'Freeland';
          }
        }

        delete armies[existing];
        await saveMap();
        await saveArmies();

        await logAction(message.guild, `${message.author.tag} removed army ${existing}.`);
        return message.reply(`Army **${existing}** removed. Its servers are now Freeland.`);
      }

      return message.reply('Usage: `!army register "Army Name"` or `!army remove "Army Name"`');
    }

    if (command === 'land') {
      if (!isHeadOfficer(message.member)) {
        return message.reply('Only Head Officers can manage server ownership.');
      }

      const action = (parts.shift() || '').toLowerCase();
      const serverInput = parts.shift();
      const serverName = parseQuotedOrPlain(serverInput);
      const server = findServer(serverName);

      if (!server) {
        return message.reply('Server not found. Use the exact server name from `!map`.');
      }

      if (action === 'add') {
        const armyInput = parseQuotedOrPlain(parts.join(' '));
        const armyName = findArmy(armyInput);

        if (!armyName) {
          return message.reply('That army is not registered.');
        }

        map[server] = armyName;
        await saveMap();

        for (const [name, army] of armyEntries()) {
          army.land = SERVERS.filter(
            item => map[item].toLowerCase() === name.toLowerCase()
          );
        }

        await saveArmies();
        await logAction(message.guild, `${message.author.tag} assigned ${server} to ${armyName}.`);
        return message.reply(`**${server}** is now owned by **${armyName}**.`);
      }

      if (action === 'remove') {
        map[server] = 'Freeland';

        for (const [name, army] of armyEntries()) {
          army.land = SERVERS.filter(
            item => map[item].toLowerCase() === name.toLowerCase()
          );
        }

        await saveMap();
        await saveArmies();

        await logAction(message.guild, `${message.author.tag} made ${server} Freeland.`);
        return message.reply(`**${server}** is now Freeland.`);
      }

      return message.reply('Usage: `!land add "Server Name" "Army Name"` or `!land remove "Server Name"`');
    }

    if (command === 'points') {
      if (!isHeadOfficer(message.member)) {
        return message.reply('Only Head Officers can edit army points.');
      }

      const amount = Number(parts.pop());
      const armyInput = parseQuotedOrPlain(parts.join(' '));
      const armyName = findArmy(armyInput);

      if (!armyName || !Number.isFinite(amount)) {
        return message.reply('Usage: `!points "Army Name" amount`');
      }

      armies[armyName].points = Math.max(0, amount);
      await saveArmies();

      await logAction(message.guild, `${message.author.tag} set ${armyName} to ${amount} points.`);
      return message.reply(`**${armyName}** now has **${armies[armyName].points}** points.`);
    }

    if (command === 'battle') {
      if (!isHeadOfficer(message.member)) {
        return message.reply('Only Head Officers can record battle results.');
      }

      const result = (parts.pop() || '').toLowerCase();
      const armyInput = parseQuotedOrPlain(parts.join(' '));
      const armyName = findArmy(armyInput);

      const points = {
        win: 10,
        loss: -5,
        tie: 3
      };

      if (!armyName || points[result] === undefined) {
        return message.reply('Usage: `!battle "Army Name" win|loss|tie`');
      }

      addArmyPoints(armyName, points[result]);
      await saveArmies();

      await logAction(message.guild, `${message.author.tag} recorded a ${result} for ${armyName} (${points[result] >= 0 ? '+' : ''}${points[result]}).`);
      return message.reply(`Recorded **${result}** for **${armyName}**. Change: ${points[result] >= 0 ? '+' : ''}${points[result]} points.`);
    }

    if (command === 'tournament') {
      if (!isHeadOfficer(message.member)) {
        return message.reply('Only Head Officers can record tournament results.');
      }

      const result = (parts.pop() || '').toLowerCase();
      const armyInput = parseQuotedOrPlain(parts.join(' '));
      const armyName = findArmy(armyInput);

      const points = {
        participation: 10,
        win: 30,
        'runner-up': 15
      };

      if (!armyName || points[result] === undefined) {
        return message.reply('Usage: `!tournament "Army Name" participation|win|runner-up`');
      }

      addArmyPoints(armyName, points[result]);
      await saveArmies();

      await logAction(message.guild, `${message.author.tag} recorded tournament ${result} for ${armyName} (+${points[result]}).`);
      return message.reply(`Recorded tournament **${result}** for **${armyName}** (+${points[result]} points).`);
    }

    if (command === 'invasion') {
      if (!isHeadOfficer(message.member)) {
        return message.reply('Only Head Officers can record invasions.');
      }

      const result = (parts.pop() || '').toLowerCase();
      const armyInput = parseQuotedOrPlain(parts.join(' '));
      const armyName = findArmy(armyInput);

      const points = {
        success: 15,
        defend: 10
      };

      if (!armyName || points[result] === undefined) {
        return message.reply('Usage: `!invasion "Army Name" success|defend`');
      }

      addArmyPoints(armyName, points[result]);
      await saveArmies();

      await logAction(message.guild, `${message.author.tag} recorded invasion result ${result} for ${armyName} (+${points[result]}).`);
      return message.reply(`Recorded invasion result for **${armyName}** (+${points[result]} points).`);
    }

    if (command === 'promote' || command === 'demote') {
      if (!isHeadOfficer(message.member)) {
        return message.reply('Only Head Officers can manage roles.');
      }

      const target = message.mentions.members.first();
      const role = message.mentions.roles.first();

      if (!target || !role) {
        return message.reply(`Usage: \`!${command} @user @role\``);
      }

      if (
        !message.guild.members.me.permissions.has('ManageRoles') ||
        role.position >= message.guild.members.me.roles.highest.position
      ) {
        return message.reply('I cannot manage that role. Check my Manage Roles permission and role hierarchy.');
      }

      if (command === 'promote') {
        await target.roles.add(role);
      } else {
        await target.roles.remove(role);
      }

      await logAction(message.guild, `${message.author.tag} ${command}d ${target.user.tag} ${command === 'promote' ? 'to' : 'from'} ${role.name}.`);
      return message.reply(`${command === 'promote' ? 'Added' : 'Removed'} **${role.name}** ${command === 'promote' ? 'to' : 'from'} ${target}.`);
    }

    if (command === 'warn' || command === 'kick' || command === 'ban') {
      if (!isStaff(message.member)) {
        return message.reply('You need the staff role to use this command.');
      }

      const target = message.mentions.members.first();
      const reason = argsText.replace(/<@!?\d+>/, '').trim() || 'No reason provided.';

      if (!target) {
        return message.reply(`Usage: \`!${command} @user reason\``);
      }

      if (target.id === message.author.id) {
        return message.reply('You cannot use this command on yourself.');
      }

      if (command === 'warn') {
        try {
          await target.send(`You have received a warning in **${message.guild.name}**.\nReason: ${reason}`);
        } catch {
          // The user may have DMs disabled.
        }

        await logAction(message.guild, `WARNING: ${target.user.tag} warned by ${message.author.tag}. Reason: ${reason}`);
        return message.reply(`Warning recorded for ${target}. Reason: ${reason}`);
      }

      if (!isHeadOfficer(message.member)) {
        return message.reply('Only Head Officers can kick or ban members.');
      }

      if (!target.kickable && command === 'kick') {
        return message.reply('I cannot kick that member. Check my permissions and role hierarchy.');
      }

      if (!target.bannable && command === 'ban') {
        return message.reply('I cannot ban that member. Check my permissions and role hierarchy.');
      }

      if (command === 'kick') {
        await target.kick(reason);
      } else {
        await target.ban({ reason });
      }

      await logAction(message.guild, `${command.toUpperCase()}: ${target.user.tag} by ${message.author.tag}. Reason: ${reason}`);
      return message.reply(`${target.user.tag} was ${command === 'kick' ? 'kicked' : 'banned'}. Reason: ${reason}`);
    }

    // Unknown commands are ignored.
  } catch (error) {
    console.error('Discord command error:', error);

    if (message.channel?.isTextBased()) {
      await message.reply('Something went wrong while running that command. Check the Render logs for details.')
        .catch(() => {});
    }
  }
});

/* =========================
   SECTION 4 COMPLETE
========================= */


/* =========================
   SECTION 5 — STARTUP & ERRORS
========================= */

const PRESENCE_MESSAGES = [
  'Club Penguin 24/7 is shut down',
  'Temporary leave of absence',
  'Leadership issues are being addressed',
  'Use !help for available commands'
];

let presenceIndex = 0;

function updateBotPresence() {
  if (!client.user) return;

  const statusText = maintenanceMode
    ? PRESENCE_MESSAGES[presenceIndex % PRESENCE_MESSAGES.length]
    : 'Club Penguin 24/7';

  client.user.setPresence({
    activities: [
      {
        name: statusText,
        type: ActivityType.Playing
      }
    ],
    status: maintenanceMode ? 'idle' : 'online'
  });

  presenceIndex++;
}

async function checkMonthlyReset() {
  if (!databaseReady) return;

  const currentMonth = monthKey();
  const savedMonth = armies._system?.month || currentMonth;

  if (savedMonth === currentMonth) return;

  // Save each army's final score for the previous month.
  if (!armies._system.history) {
    armies._system.history = {};
  }

  armies._system.history[savedMonth] = {};

  for (const [name, army] of armyEntries()) {
    armies._system.history[savedMonth][name] =
      Number(army.points || 0);
  }

  // Keep only the most recent 12 monthly snapshots.
  const historyMonths = Object.keys(armies._system.history).sort();

  while (historyMonths.length > 12) {
    const oldestMonth = historyMonths.shift();
    delete armies._system.history[oldestMonth];
  }

  // Reset registered armies to the starting score.
  for (const [, army] of armyEntries()) {
    army.points = 1000;
  }

  armies._system.month = currentMonth;

  await saveArmies();

  console.log(
    `Monthly scores reset. Saved leaderboard for ${savedMonth}.`
  );
}

async function startBot() {
  try {
    console.log('Connecting to MongoDB...');

    await mongoClient.connect();

    database = mongoClient.db();
    stateCollection = database.collection('botState');
    newsCollection = database.collection('news');

    await loadDatabaseData();

    console.log('MongoDB connected. Map and armies loaded.');
  } catch (error) {
    console.error('MongoDB startup error:', error);

    // Keep the API process alive so Render logs remain available.
    // Commands requiring the database will report that it is loading.
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Website API listening on port ${PORT}.`);
  });

  const token = process.env.DISCORD_TOKEN;

  if (!token) {
    console.error(
      'ERROR: DISCORD_TOKEN is missing from Render environment variables.'
    );
    return;
  }

  try {
    await client.login(token);
  } catch (error) {
    console.error('Discord login failed:', error);
  }
}

client.once('ready', async () => {
  console.log(`Discord connected as ${client.user.tag}.`);
  console.log(`Maintenance mode: ${maintenanceMode ? 'ON' : 'OFF'}`);

  updateBotPresence();

  setInterval(updateBotPresence, 60 * 1000);

  try {
    await checkMonthlyReset();
  } catch (error) {
    console.error('Monthly reset check failed:', error);
  }

  // Check for a month change periodically.
  setInterval(async () => {
    try {
      await checkMonthlyReset();
    } catch (error) {
      console.error('Monthly reset error:', error);
    }
  }, 60 * 60 * 1000);
});

client.on('error', error => {
  console.error('Discord client error:', error);
});

client.on('shardError', error => {
  console.error('Discord connection error:', error);
});

process.on('unhandledRejection', error => {
  console.error('Unhandled promise rejection:', error);
});

process.on('uncaughtException', error => {
  console.error('Uncaught exception:', error);
});

startBot();

/* =========================
   END OF INDEX.JS
========================= */
