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

const PREFIX = '!';
const HEAD_OFFICER_ROLE_ID =
  process.env.HEAD_OFFICER_ROLE_ID || '1554986440302133268';
const STAFF_ROLE_ID =
  process.env.STAFF_ROLE_ID || '1554986440302133268';
const EDITOR_ROLE_ID =
  process.env.EDITOR_ROLE_ID || '1554994344560164865';
const LOG_CHANNEL_ID = process.env.LOG_CHANNEL_ID || '';
const INVITE_LINK = 'https://discord.gg/dy26j5aqvA';
const PORT = Number(process.env.PORT || 3000);

const MAINTENANCE_NOTICE = [
  '🔧 **Bot Maintenance Notice**',
  'Hello! The bot is currently undergoing maintenance. Some commands and features may be temporarily unavailable while we work on fixing issues and improving performance.',
  'Please be patient while we work on getting everything back up and running. We apologize for any inconvenience!',
  'Thank you for your patience and understanding!',
  '🤖 *Club Penguin 24/7 Bot*'
].join('\n\n');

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

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent,
    GatewayIntentBits.GuildMembers
  ],
  partials: [Partials.Channel]
});

const app = express();

app.disable('x-powered-by');

// Allow the GitHub Pages website to access the API.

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


app.use(express.json());

app.get('/', (_req, res) => {
  res.json({
    success: true,
    service: 'Club Penguin 24/7 Bot API'
  });
});

let mongoClient;
let db;
let stateCollection;
let newsCollection;

let map = Object.fromEntries(
  SERVERS.map(server => [server, 'Freeland'])
);

let armies = {
  _system: {
    month: new Date().toISOString().slice(0, 7),
    history: []
  }
};

let maintenanceMode = false;
let databaseReady = false;

/* =========================
   PERMISSIONS
   ========================= */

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
    isStaff(member)
  );
}

/* =========================
   HELPERS
   ========================= */

function findServer(name) {
  if (!name) return null;

  return SERVERS.find(
    server => server.toLowerCase() === name.trim().toLowerCase()
  ) || null;
}

function findArmy(name) {
  if (!name) return null;

  return Object.keys(armies).find(
    army =>
      army !== '_system' &&
      army.toLowerCase() === name.trim().toLowerCase()
  ) || null;
}

function armyEntries() {
  return Object.entries(armies).filter(
    ([name, data]) =>
      name !== '_system' &&
      data &&
      typeof data === 'object'
  );
}

function splitPipe(args) {
  return args.join(' ').split('|').map(value => value.trim());
}

function monthKey() {
  return new Date().toISOString().slice(0, 7);
}

/* =========================
   DATABASE
   ========================= */

async function saveState(id, data) {
  if (!databaseReady || !stateCollection) {
    throw new Error('Database is not ready');
  }

  await stateCollection.updateOne(
    { _id: id },
    {
      $set: {
        data,
        updatedAt: new Date()
      }
    },
    { upsert: true }
  );
}

async function saveMap() {
  await saveState('map', map);
}

async function saveArmies() {
  await saveState('armies', armies);
}

async function connectDatabase() {
  if (!process.env.MONGODB_URI) {
    throw new Error(
      'MONGODB_URI is missing in Render environment variables'
    );
  }

  mongoClient = new MongoClient(
    process.env.MONGODB_URI,
    { serverSelectionTimeoutMS: 15000 }
  );

  await mongoClient.connect();

  db = mongoClient.db(process.env.MONGODB_DB || undefined);

  stateCollection = db.collection('botState');
  newsCollection = db.collection('news');

  // Load saved map.
  const savedMap = await stateCollection.findOne({
    _id: 'map'
  });

  if (savedMap?.data && typeof savedMap.data === 'object') {
    map = { ...map, ...savedMap.data };
  }

  for (const server of SERVERS) {
    if (!map[server]) map[server] = 'Freeland';
  }

  // Load saved armies.
  const savedArmies = await stateCollection.findOne({
    _id: 'armies'
  });

  if (savedArmies?.data && typeof savedArmies.data === 'object') {
    const incoming = savedArmies.data;

    if (Array.isArray(incoming)) {
      armies = {
        _system: {
          month: monthKey(),
          history: []
        }
      };

      for (const item of incoming) {
        if (item?.name) {
          armies[item.name] = {
            points: Number(item.points) || 1000,
            land: []
          };
        }
      }
    } else {
      armies = incoming;
    }
  }

  if (!armies._system) {
    armies._system = {
      month: monthKey(),
      history: []
    };
  }

  if (!Array.isArray(armies._system.history)) {
    armies._system.history = [];
  }

  for (const [, data] of armyEntries()) {
    if (typeof data.points !== 'number') {
      data.points = 1000;
    }

    if (!Array.isArray(data.land)) {
      data.land = [];
    }
  }

  // Load saved maintenance mode.
  const savedMaintenance = await stateCollection.findOne({
    _id: 'maintenance'
  });

  maintenanceMode = savedMaintenance?.data?.enabled === true;

  databaseReady = true;

  await saveMap();
  await saveArmies();

  console.log(
    `MongoDB connected. Maintenance mode: ${
      maintenanceMode ? 'ON' : 'OFF'
    }`
  );
}

/* =========================
   LOGGING
   ========================= */

async function logAction(guild, title, description) {
  if (!LOG_CHANNEL_ID || !guild) return;

  try {
    const channel = await guild.channels
      .fetch(LOG_CHANNEL_ID)
      .catch(() => null);

    if (channel?.isTextBased()) {
      const embed = new EmbedBuilder()
        .setTitle(title)
        .setDescription(String(description).slice(0, 4000))
        .setColor(0x5865F2)
        .setTimestamp();

      await channel.send({ embeds: [embed] });
    }
  } catch (error) {
    console.error('Logging failed:', error.message);
  }
}


/* =========================
   WEBSITE STAFF AUTH
   ========================= */


async function verifyWebsiteManager(req, res) {
  const supabaseUrl = process.env.SUPABASE_URL;
  const secretKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!supabaseUrl || !secretKey) {
    res.status(503).json({
      success: false,
      error: 'Website authentication is not configured on the server.'
    });
    return null;
  }

  const authorization = req.headers.authorization || '';
  const accessToken = authorization.startsWith('Bearer ')
    ? authorization.slice(7)
    : '';

  if (!accessToken) {
    res.status(401).json({
      success: false,
      error: 'Please sign in first.'
    });
    return null;
  }

  try {
    const userResponse = await fetch(
      `${supabaseUrl}/auth/v1/user`,
      {
        headers: {
          apikey: secretKey,
          Authorization: `Bearer ${accessToken}`
        }
      }
    );

    if (!userResponse.ok) {
      res.status(401).json({
        success: false,
        error: 'Your session is invalid or expired. Please sign in again.'
      });
      return null;
    }

    const user = await userResponse.json();

    const staffUrl = new URL(
      `${supabaseUrl}/rest/v1/staff_members`
    );

    staffUrl.searchParams.set(
      'select',
      'user_id,display_name,role,active'
    );
    staffUrl.searchParams.set('user_id', `eq.${user.id}`);
    staffUrl.searchParams.set('active', 'eq.true');
    staffUrl.searchParams.set('limit', '1');

    const staffResponse = await fetch(staffUrl, {
      headers: {
        apikey: secretKey,
        Authorization: `Bearer ${secretKey}`
      }
    });

    if (!staffResponse.ok) {
      throw new Error('Could not check staff permissions.');
    }

    const staffRows = await staffResponse.json();
    const staff = staffRows[0];

    const role = String(staff?.role || '')
      .trim()
      .toLowerCase();

    const canManage =
      staff &&
      staff.active === true &&
      [
        'chief executive producer',
        'head officer'
      ].includes(role);

    if (!canManage) {
      res.status(403).json({
        success: false,
        error: 'Only authorized senior staff can manage the map and armies.'
      });
      return null;
    }

    return {
      id: user.id,
      name: staff.display_name || user.email || 'Staff member',
      role: staff.role
    };
  } catch (error) {
    console.error('Website staff verification failed:', error);

    if (!res.headersSent) {
      res.status(500).json({
        success: false,
        error: 'Could not verify staff permissions.'
      });
    }

    return null;
  }
}


  if (!accessToken) {
    res.status(401).json({
      success: false,
      error: 'Please sign in first.'
    });
    return null;
  }

  try {
    const userResponse = await fetch(
      `${supabaseUrl}/auth/v1/user`,
      {
        headers: {
          apikey: secretKey,
          Authorization: `Bearer ${accessToken}`
        }
      }
    );

    if (!userResponse.ok) {
      res.status(401).json({
        success: false,
        error: 'Your session is invalid or expired. Please sign in again.'
      });
      return null;
    }

    const user = await userResponse.json();

    const staffUrl = new URL(`${supabaseUrl}/rest/v1/staff_members`);
    staffUrl.searchParams.set(
      'select',
      'user_id,display_name,role,active'
    );
    staffUrl.searchParams.set('user_id', `eq.${user.id}`);
    staffUrl.searchParams.set('active', 'eq.true');
    staffUrl.searchParams.set('limit', '1');

    const staffResponse = await fetch(staffUrl, {
      headers: {
        apikey: secretKey,
        Authorization: `Bearer ${secretKey}`
      }
    });

    if (!staffResponse.ok) {
      throw new Error('Could not check staff permissions.');
    }

    const staffRows = await staffResponse.json();
    const staff = staffRows[0];

    const role = String(staff?.role || '').trim().toLowerCase();

    const canManage =
      staff &&
      staff.active === true &&
      [
        'chief executive producer',
        'head officer'
      ].includes(role);

    if (!canManage) {
      res.status(403).json({
        success: false,
        error: 'Only active Head Officers and the Chief Executive Producer can manage the map and armies.'
      });
      return null;
    }

    return {
      id: user.id,
      name: staff.display_name || user.email || 'Staff member',
      role: staff.role
    };
  } catch (error) {
    console.error('Website staff verification failed:', error);

    res.status(500).json({
      success: false,
      error: 'Could not verify staff permissions.'
    });

    return null;
  }
}



async function getScheduledInvasions() {
  const supabaseUrl = process.env.SUPABASE_URL;
  const secretKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!supabaseUrl || !secretKey) {
    return [];
  }

  try {
    const eventsUrl = new URL(
      `${supabaseUrl}/rest/v1/events`
    );

    eventsUrl.searchParams.set(
      'select',
      'id,event_type,title,attacking_army,defending_army,target_server,event_time,description,status'
    );
    eventsUrl.searchParams.set('order', 'event_time.asc');
    eventsUrl.searchParams.set('limit', '100');

    const response = await fetch(eventsUrl, {
      headers: {
        apikey: secretKey,
        Authorization: `Bearer ${secretKey}`
      }
    });

    if (!response.ok) {
      throw new Error(
        `Supabase events returned ${response.status}`
      );
    }

    const events = await response.json();
    const now = Date.now();

    return events.filter(event => {
      const status = String(event.status || '').toLowerCase();
      const type = String(event.event_type || '').toLowerCase();
      const time = new Date(event.event_time).getTime();

      return (
        ['approved', 'accepted', 'scheduled'].includes(status) &&
        type.includes('invasion') &&
        Number.isFinite(time) &&
        time >= now
      );
    });
  } catch (error) {
    console.error(
      'Could not load scheduled invasions:',
      error.message
    );
    return [];
  }
}
  


/* =========================
   WEBSITE API
   ========================= */


app.get('/api/map', async (_req, res) => {
  if (!databaseReady) {
    return res.status(503).json({
      success: false,
      error: 'Database is still starting'
    });
  }

  let invasions = [];

  try {
    const supabaseUrl = process.env.SUPABASE_URL;
    const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

    if (supabaseUrl && serviceKey) {
      const params = new URLSearchParams({
        select: 'event_type,title,attacking_army,defending_army,target_server,event_time,description,status',
        event_type: 'ilike.*invasion*',
        status: 'in.(approved,accepted,scheduled)',
        event_time: `gte.${new Date().toISOString()}`,
        order: 'event_time.asc'
      });

      const response = await fetch(
        `${supabaseUrl}/rest/v1/events?${params.toString()}`,
        {
          headers: {
            apikey: serviceKey,
            Authorization: `Bearer ${serviceKey}`
          }
        }
      );

      if (response.ok) {
        invasions = await response.json();
      } else {
        console.error(
          'Could not load scheduled invasions:',
          await response.text()
        );
      }
    }
  } catch (error) {
    console.error('Scheduled invasions API failed:', error);
  }

  return res.json({
    success: true,
    servers: SERVERS.map(name => ({
      name,
      owner: map[name] || 'Freeland'
    })),
    map,
    invasions
  });
});


  res.json({
    success: true,
    armies: armyEntries().map(([name, data]) => ({
      name,
      points: data.points || 0,
      land: data.land || []
    }))
  });

app.get('/api/news', async (_req, res) => {
  if (!databaseReady) {
    return res.status(503).json({
      success: false,
      error: 'Database is still starting'
    });
  }

  try {
    const news = await newsCollection
      .find({})
      .sort({ createdAt: -1 })
      .limit(25)
      .toArray();

    res.json({
      success: true,
      news
    });
  } catch (error) {
    console.error('News API failed:', error);

    res.status(500).json({
      success: false,
      error: 'Could not load news'
    });
  }
});

app.listen(PORT, () => {
  console.log(`HTTP server listening on port ${PORT}`);
});

/* =========================
   MONTHLY SCORE RESET
   ========================= */

async function maybeRollMonth() {
  const current = monthKey();

  if (armies._system.month !== current) {
    const previous = armyEntries()
      .map(([name, data]) => ({
        name,
        points: data.points || 0
      }))
      .sort((a, b) => b.points - a.points);

    armies._system.history.push({
      month: armies._system.month,
      rankings: previous
    });

    if (armies._system.history.length > 24) {
      armies._system.history.shift();
    }

    for (const [, data] of armyEntries()) {
      data.points = 1000;
    }

    armies._system.month = current;

    await saveArmies();
  }
}

/* =========================
   DISCORD COMMANDS
   ========================= */

client.on('messageCreate', async message => {
  if (
    message.author.bot ||
    !message.guild ||
    !message.content.startsWith(PREFIX)
  ) {
    return;
  }

  const parts = message.content
    .slice(PREFIX.length)
    .trim()
    .split(/\s+/);

  const command = (parts.shift() || '').toLowerCase();
  const args = parts;

  if (!command) return;

  try {
    if (
      !databaseReady &&
      !['help', 'maintenance'].includes(command)
    ) {
      return message.reply(
        'The database is still starting. Please try again shortly.'
      );
    }

    /* =========================
       MAINTENANCE COMMAND
       ========================= */

    if (command === 'maintenance') {
      if (!isStaff(message.member)) {
        return message.reply(
          'You do not have permission to use this command.'
        );
      }

      const requestedAction = (args[0] || '').toLowerCase();

      const disabling = [
        'off',
        'disable',
        'stop'
      ].includes(requestedAction);

      if (disabling && !maintenanceMode) {
        return message.reply(
          'Maintenance mode is already disabled.'
        );
      }

      if (!disabling && maintenanceMode) {
        return message.reply(
          'Maintenance mode is already enabled. Use `!maintenance off` to disable it.'
        );
      }

      const row = new ActionRowBuilder().addComponents(
        new ButtonBuilder()
          .setCustomId(
            `maint_${disabling ? 'disable' : 'enable'}:${message.author.id}`
          )
          .setLabel(
            disabling
              ? 'Yes, disable maintenance'
              : 'Yes, enable maintenance'
          )
          .setStyle(
            disabling
              ? ButtonStyle.Success
              : ButtonStyle.Danger
          ),

        new ButtonBuilder()
          .setCustomId(`maint_cancel:${message.author.id}`)
          .setLabel('No, cancel')
          .setStyle(ButtonStyle.Secondary)
      );

      return message.reply({
        content: disabling
          ? 'Are you sure you want to disable maintenance mode?'
          : 'Are you sure you want to enable maintenance mode?',
        components: [row]
      });
    }

    // During maintenance, regular members receive the notice.
    // Staff can still run commands.
    if (maintenanceMode && !isStaff(message.member)) {
      return message.reply({
        content: MAINTENANCE_NOTICE
      });
    }

    /* =========================
       HELP
       ========================= */

    if (command === 'help') {
      return message.reply(
        '**🐧 Club Penguin 24/7 Bot Commands**\n' +
        '`!help` `!invite` `!rules` `!statusreport`\n' +
        '`!map` `!armies` `!top10` `!lastmonth`\n' +
        '`!army register/remove` `!land add/remove`\n' +
        '`!points` `!battle` `!tournament` `!invasion`\n' +
        '`!promote` `!demote` `!news` `!latestnews`\n' +
        '`!warn` `!kick` `!ban`\n' +
        'Staff: `!maintenance` `!maintenance off`'
      );
    }

    /* =========================
       INVITE
       ========================= */

    if (command === 'invite') {
      return message.reply(INVITE_LINK);
    }

    /* =========================
       RULES
       ========================= */

    if (command === 'rules') {
      return message.reply(
        '**📜 Club Penguin 24/7 Rules**\n' +
        '**Map:** Respect territory and approved ownership changes.\n' +
        '**Battles:** No cheating, fake attendance, or disruption.\n' +
        '**Server:** No spam, harassment, or inappropriate content. Follow staff instructions.'
      );
    }

    /* =========================
       STATUS REPORT
       ========================= */

    if (command === 'statusreport') {
      return message.reply(
        `**Bot Status**\n` +
        `Discord: ${client.isReady() ? 'Connected' : 'Connecting'}\n` +
        `MongoDB: ${databaseReady ? 'Connected' : 'Not connected'}\n` +
        `Maintenance: ${maintenanceMode ? 'Enabled' : 'Disabled'}\n` +
        `Registered armies: ${armyEntries().length}\n` +
        `Map servers: ${SERVERS.length}`
      );
    }

    /* =========================
       MAP
       ========================= */

    if (command === 'map') {
      const embed = new EmbedBuilder()
        .setTitle('🗺️ Club Penguin 24/7 Map')
        .setDescription(
          SERVERS
            .map(server => `**${server}** — ${map[server] || 'Freeland'}`)
            .join('\n')
        )
        .setColor(0x3498DB);

      return message.reply({ embeds: [embed] });
    }

    /* =========================
       ARMIES
       ========================= */

    if (command === 'armies') {
      const list = armyEntries()
        .sort((a, b) => b[1].points - a[1].points)
        .map(([name, data]) => `**${name}** — ${data.points} points`);

      return message.reply(
        list.length
          ? `**🏳️ Registered Armies**\n${list.join('\n')}`
          : 'No armies are registered.'
      );
    }

    /* =========================
       TOP 10
       ========================= */

    if (command === 'top10') {
      const list = armyEntries()
        .sort((a, b) => b[1].points - a[1].points)
        .slice(0, 10)
        .map(
          ([name, data], index) =>
            `**${index + 1}. ${name}** — ${data.points} points`
        );

      return message.reply(
        list.join('\n') || 'No scores are available.'
      );
    }

    /* =========================
       LAST MONTH
       ========================= */

    if (command === 'lastmonth') {
      const previous = armies._system.history.at(-1);

      return message.reply(
        previous?.rankings?.length
          ? `**Previous month: ${previous.month}**\n` +
            previous.rankings
              .slice(0, 10)
              .map(
                (army, index) =>
                  `**${index + 1}. ${army.name}** — ${army.points} points`
              )
              .join('\n')
          : 'No previous-month scores have been saved yet.'
      );
    }

    /* =========================
       ARMY REGISTER / REMOVE
       ========================= */

    if (command === 'army') {
      if (!isHeadOfficer(message.member)) {
        return message.reply(
          'Only Head Officers can manage armies.'
        );
      }

      const action = (args.shift() || '').toLowerCase();

      if (action === 'register') {
        const [name, hex, link, leaders] = splitPipe(args);

        if (!name || !hex || !link || !leaders) {
          return message.reply(
            'Usage: `!army register NAME | HEX | LINK | LEADERS`'
          );
        }

        if (findArmy(name)) {
          return message.reply(
            'That army is already registered.'
          );
        }

        armies[name] = {
          points: 1000,
          land: [],
          color: hex,
          link,
          leaders,
          registeredAt: new Date()
        };

        await saveArmies();

        return message.reply(
          `Registered **${name}** with 1000 points.`
        );
      }

      if (action === 'remove') {
        const name = findArmy(args.join(' '));

        if (!name) {
          return message.reply(
            'Army not found. Usage: `!army remove NAME`'
          );
        }

        delete armies[name];

        for (const server of SERVERS) {
          if (map[server] === name) {
            map[server] = 'Freeland';
          }
        }

        await saveArmies();
        await saveMap();

        return message.reply(
          `Removed **${name}** and released its territories.`
        );
      }

      return message.reply(
        'Usage: `!army register NAME | HEX | LINK | LEADERS` or `!army remove NAME`'
      );
    }

    /* =========================
       LAND ADD / REMOVE
       ========================= */

    if (command === 'land') {
      if (!isHeadOfficer(message.member)) {
        return message.reply(
          'Only Head Officers can change territory.'
        );
      }

      const action = (args.shift() || '').toLowerCase();

      if (action === 'add') {
        const [serverInput, armyInput] = splitPipe(args);
        const server = findServer(serverInput);
        const armyName = findArmy(armyInput);

        if (!server || !armyName) {
          return message.reply(
            'Usage: `!land add SERVER | REGISTERED ARMY`'
          );
        }

        const previous = map[server] || 'Freeland';
        map[server] = armyName;

        await saveMap();

        return message.reply(
          `Territory updated: **${server}** is now owned by **${armyName}** (previous owner: ${previous}).`
        );
      }

      if (action === 'remove') {
        const server = findServer(args.join(' '));

        if (!server) {
          return message.reply('Invalid server name.');
        }

        const previous = map[server] || 'Freeland';
        map[server] = 'Freeland';

        await saveMap();

        return message.reply(
          `**${server}** is now Freeland. Previous owner: **${previous}**.`
        );
      }

      return message.reply(
        'Usage: `!land add SERVER | ARMY` or `!land remove SERVER`'
      );
    }

    /* =========================
       POINTS
       ========================= */

    if (command === 'points') {
      if (!isHeadOfficer(message.member)) {
        return message.reply(
          'Only Head Officers can change points.'
        );
      }

      const [name, amountText, ...reasonParts] = args;
      const armyName = findArmy(name);
      const amount = Number(amountText);

      if (
        !armyName ||
        !Number.isFinite(amount) ||
        !reasonParts.length
      ) {
        return message.reply(
          'Usage: `!points ARMY AMOUNT REASON`'
        );
      }

      armies[armyName].points += amount;
      await saveArmies();

      return message.reply(
        `Updated **${armyName}** by ${amount >= 0 ? '+' : ''}${amount} points. ` +
        `New total: **${armies[armyName].points}**. ` +
        `Reason: ${reasonParts.join(' ')}`
      );
    }

    /* =========================
       BATTLES / TOURNAMENTS
       ========================= */

    if (command === 'battle' || command === 'tournament') {
      if (!isStaff(message.member)) {
        return message.reply('Staff only.');
      }

      const [result, ...rest] = args;
      const armyName = findArmy(rest[0]);

      if (!armyName) {
        return message.reply(
          `Usage: \`!${command} RESULT ARMY [DETAILS]\``
        );
      }

      const key = (result || '').toLowerCase();

      const points = command === 'battle'
        ? ({ win: 10, loss: -5, tie: 3 })[key]
        : ({
            participation: 10,
            win: 30,
            runnerup: 15,
            'runner-up': 15
          })[key];

      if (points === undefined) {
        return message.reply(
          command === 'battle'
            ? 'Result must be win, loss, or tie.'
            : 'Result must be participation, win, or runnerup.'
        );
      }

      armies[armyName].points += points;
      await saveArmies();

      return message.reply(
        `${command === 'battle' ? 'Battle' : 'Tournament'} score recorded for ` +
        `**${armyName}**: ${points > 0 ? '+' : ''}${points} points. ` +
        `Total: ${armies[armyName].points}.`
      );
    }

    /* =========================
       INVASIONS
       ========================= */

    if (command === 'invasion') {
      if (!isStaff(message.member)) {
        return message.reply('Staff only.');
      }

      const [result, ...rest] = args;
      const armyName = findArmy(rest[0]);

      if (!armyName) {
        return message.reply(
          'Usage: `!invasion success|defend ARMY [DETAILS]`'
        );
      }

      const points = ({
        success: 15,
        defend: 10
      })[(result || '').toLowerCase()];

      if (points === undefined) {
        return message.reply(
          'Result must be success or defend.'
        );
      }

      armies[armyName].points += points;
      await saveArmies();

      return message.reply(
        `Invasion recorded for **${armyName}**: +${points} points. ` +
        `Total: ${armies[armyName].points}.`
      );
    }

    /* =========================
       PROMOTE / DEMOTE
       ========================= */

    if (command === 'promote' || command === 'demote') {
      if (!isStaff(message.member)) {
        return message.reply('Staff only.');
      }

      const target = message.mentions.members.first();

      if (!target) {
        return message.reply(
          `Usage: \`!${command} @USER ROLE_NAME\``
        );
      }

      const roleName = args
        .filter(argument => !/^<@!?\d+>$/.test(argument))
        .join(' ');

      const role = message.guild.roles.cache.find(
        role =>
          role.name.toLowerCase() === roleName.toLowerCase() ||
          role.id === roleName
      );

      if (!role) {
        return message.reply(
          'I could not find that role. Use the exact role name or ID.'
        );
      }

      if (command === 'promote') {
        await target.roles.add(role);
      } else {
        await target.roles.remove(role);
      }

      return message.reply(
        `${command === 'promote' ? 'Added' : 'Removed'} **${role.name}** ` +
        `${command === 'promote' ? 'to' : 'from'} ${target}.`
      );
    }

    /* =========================
       PUBLISH NEWS
       ========================= */

    if (command === 'news') {
      if (!isEditor(message.member)) {
        return message.reply(
          'Only Editors and staff can publish news.'
        );
      }

      const [headline, article, author, link] = splitPipe(args);

      if (!headline || !article || !author) {
        return message.reply(
          'Usage: `!news HEADLINE | ARTICLE | AUTHOR | LINK`'
        );
      }

      const item = {
        headline,
        article,
        author,
        link: link || '',
        createdAt: new Date(),
        submittedBy: message.author.id
      };

      await newsCollection.insertOne(item);

      const embed = new EmbedBuilder()
        .setTitle(headline.slice(0, 256))
        .setDescription(article.slice(0, 4000))
        .addFields({
          name: 'Author',
          value: author.slice(0, 1024)
        })
        .setColor(0x3498DB)
        .setTimestamp(item.createdAt);

      if (/^https?:\/\//i.test(link || '')) {
        embed.setURL(link);
      }

      return message.reply({ embeds: [embed] });
    }

    /* =========================
       LATEST NEWS
       ========================= */

    if (command === 'latestnews') {
      const items = await newsCollection
        .find({})
        .sort({ createdAt: -1 })
        .limit(5)
        .toArray();

      return message.reply(
        items.length
          ? items.map(
              item =>
                `**${item.headline}**\n${item.article}\n— ${item.author}` +
                `${item.link ? ` · ${item.link}` : ''}`
            ).join('\n\n').slice(0, 1900)
          : 'No news has been published yet.'
      );
    }

    /* =========================
       WARN / KICK / BAN
       ========================= */

    if (['warn', 'kick', 'ban'].includes(command)) {
      if (!isStaff(message.member)) {
        return message.reply('Staff only.');
      }

      const target = message.mentions.members.first();

      if (!target) {
        return message.reply(
          `Usage: \`!${command} @USER REASON\``
        );
      }

      const reason = args
        .filter(argument => !/^<@!?\d+>$/.test(argument))
        .join(' ')
        .trim() || 'No reason provided';

      if (command === 'warn') {
        await target.send(
          `You have received a warning in **${message.guild.name}**. Reason: ${reason}`
        ).catch(() => null);

        await logAction(
          message.guild,
          'Member Warned',
          `**Member:** ${target.user.tag}\n` +
          `**By:** ${message.author.tag}\n` +
          `**Reason:** ${reason}`
        );

        return message.reply(
          `Warned ${target}. Reason: ${reason}`
        );
      }

      if (command === 'kick') {
        if (!target.kickable) {
          return message.reply(
            'I cannot kick that member. Check my role position and permissions.'
          );
        }

        await target.kick(reason);

        await logAction(
          message.guild,
          'Member Kicked',
          `**Member:** ${target.user.tag}\n` +
          `**By:** ${message.author.tag}\n` +
          `**Reason:** ${reason}`
        );

        return message.reply(
          `Kicked **${target.user.tag}**. Reason: ${reason}`
        );
      }

      if (!target.bannable) {
        return message.reply(
          'I cannot ban that member. Check my role position and permissions.'
        );
      }

      await target.ban({ reason });

      await logAction(
        message.guild,
        'Member Banned',
        `**Member:** ${target.user.tag}\n` +
        `**By:** ${message.author.tag}\n` +
        `**Reason:** ${reason}`
      );

      return message.reply(
        `Banned **${target.user.tag}**. Reason: ${reason}`
      );
    }
  } catch (error) {
    console.error(
      `Command error [${command}] by ${message.author.tag}:`,
      error
    );

    return message.reply(
      'Something went wrong while running that command. The bot logs contain the error.'
    ).catch(() => null);
  }
});


/* =========================
   MAINTENANCE BUTTONS
   ========================= */

client.on('interactionCreate', async interaction => {
  if (!interaction.isButton()) return;

  const customId = interaction.customId;

  if (
    !customId.startsWith('maint_enable:') &&
    !customId.startsWith('maint_disable:') &&
    !customId.startsWith('maint_cancel:')
  ) {
    return;
  }

  const [action, ownerId] = customId.split(':');

  // Acknowledge the click immediately so it doesn't expire.
  try {
    await interaction.deferUpdate();
  } catch (error) {
    console.error(
      'Could not acknowledge maintenance button:',
      error.code || error.message
    );
    return;
  }

  // Only the person who opened the confirmation can use it.
  if (interaction.user.id !== ownerId) {
    try {
      await interaction.followUp({
        content:
          'Only the person who ran `!maintenance` can use these buttons.',
        flags: 64
      });
    } catch (error) {
      console.error('Could not send button permission notice:', error);
    }
    return;
  }

  if (!isStaff(interaction.member)) {
    try {
      await interaction.followUp({
        content:
          'You no longer have permission to change maintenance mode.',
        flags: 64
      });
    } catch (error) {
      console.error('Could not send staff permission notice:', error);
    }
    return;
  }

  if (action === 'maint_cancel') {
    try {
      await interaction.message.edit({
        content: 'Maintenance change cancelled. Nothing was changed.',
        components: []
      });
    } catch (error) {
      console.error('Could not update cancelled confirmation:', error);
    }
    return;
  }

  const enabled = action === 'maint_enable';

  try {
    if (!databaseReady || !stateCollection) {
      throw new Error('Database is not ready');
    }

    await stateCollection.updateOne(
      { _id: 'maintenance' },
      {
        $set: {
          data: { enabled },
          updatedAt: new Date()
        }
      },
      { upsert: true }
    );

    // Update the in-memory state after MongoDB saves successfully.
    maintenanceMode = enabled;

    await logAction(
      interaction.guild,
      enabled ? 'Maintenance Enabled' : 'Maintenance Disabled',
      `${enabled ? 'Enabled' : 'Disabled'} by ${interaction.user.tag}`
    );

    await interaction.message.edit({
      content: enabled
        ? 'Maintenance mode is now **ENABLED**. Regular members will receive the maintenance notice when they run bot commands.'
        : 'Maintenance mode is now **DISABLED**. Regular members can use bot commands again.',
      components: []
    });
  } catch (error) {
    console.error('Could not update maintenance mode:', error);

    try {
      await interaction.followUp({
        content:
          'I could not update maintenance mode because saving to MongoDB failed. Check the Render logs.',
        flags: 64
      });
    } catch (followUpError) {
      console.error(
        'Could not send maintenance error notice:',
        followUpError
      );
    }
  }
});


/* =========================
   MEMBER LOGGING
   ========================= */

client.on('guildMemberAdd', member => {
  logAction(
    member.guild,
    'Member Joined',
    `**User:** ${member.user.tag}\n**ID:** ${member.id}`
  );
});

client.on('guildMemberRemove', member => {
  logAction(
    member.guild,
    'Member Left',
    `**User:** ${member.user.tag}\n**ID:** ${member.id}`
  );
});

client.on('error', error => {
  console.error('Discord client error:', error);
});

process.on('unhandledRejection', error => {
  console.error('Unhandled promise rejection:', error);
});

/* =========================
   BOT STATUS
   ========================= */

client.once('ready', () => {
  console.log(`Logged in as ${client.user.tag}`);

  const statuses = [
    'Club Penguin 24/7',
    'Join CP 24/7 now!',
    INVITE_LINK
  ];

  let i = 0;

  client.user.setActivity(statuses[0], {
    type: ActivityType.Playing
  });

  setInterval(() => {
    if (client.user) {
      i = (i + 1) % statuses.length;

      client.user.setActivity(statuses[i], {
        type: ActivityType.Playing
      });
    }
  }, 30000);
});

/* =========================
   STARTUP
   ========================= */

(async () => {
  try {
    await connectDatabase();

    if (!process.env.DISCORD_TOKEN) {
      throw new Error(
        'DISCORD_TOKEN is missing in Render environment variables'
      );
    }

    await client.login(process.env.DISCORD_TOKEN);

    // Check for monthly score reset after database startup.
    await maybeRollMonth();
    setInterval(() => {
      maybeRollMonth().catch(error => {
        console.error('Monthly score reset failed:', error);
      });
    }, 60 * 60 * 1000);
  } catch (error) {
    console.error('Startup failed:', error);
    process.exitCode = 1;
  }
})();
