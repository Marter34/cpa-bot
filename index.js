
require('dotenv').config();

const {
  Client,
  GatewayIntentBits,
  Partials,
  EmbedBuilder,
  ActivityType
} = require('discord.js');

const express = require('express');
const { neon } = require('@neondatabase/serverless');

const PREFIX = '!';
const PORT = Number(process.env.PORT || 3000);

const HEAD_OFFICER_ROLE_ID = process.env.HEAD_OFFICER_ROLE_ID || '1554986440302133268';
const STAFF_ROLE_ID = process.env.STAFF_ROLE_ID || '1554986440302133268';
const EDITOR_ROLE_ID = process.env.EDITOR_ROLE_ID || '1554994344560164865';
const LOG_CHANNEL_ID = process.env.LOG_CHANNEL_ID || '';

const INVITE_LINK = process.env.INVITE_LINK || 'https://discord.gg/dy26j5aqvA';

const DATABASE_URL = process.env.DATABASE_URL;
if (!DATABASE_URL) throw new Error('DATABASE_URL is missing.');

const sql = neon(DATABASE_URL);

const SUPABASE_URL = (process.env.SUPABASE_URL || '').replace(/\/+$/, '');
const SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || '';

let maintenanceMode = process.env.MAINTENANCE_MODE === 'true';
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

let map = Object.fromEntries(LAND_PIECES.map(piece => [piece, 'Freeland']));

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
    GatewayIntentBits.DirectMessages
  ],
  partials: [Partials.Channel]
});

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '1mb' }));

app.use((req, res, next) => {
  const allowedOrigins = ['https://marter34.github.io'];
  const origin = req.headers.origin;

  if (allowedOrigins.includes(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
  }

  res.setHeader('Vary', 'Origin');
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') return res.sendStatus(204);
  next();
});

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
    maintenance: maintenanceMode,
    timestamp: new Date().toISOString()
  });
});

function monthKey() {
  return new Date().toISOString().slice(0, 7);
}

function normalizeArmy(army = {}) {
  return {
    points: Math.max(0, Number(army.points ?? 1000)),
    land: Array.isArray(army.land) ? army.land : [],
    color: typeof army.color === 'string' && /^#[0-9a-fA-F]{6}$/.test(army.color)
      ? army.color : '#3498db',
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
    if (name !== '_system') result[name] = normalizeArmy(army);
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

function syncArmyLand() {
  for (const [name, army] of armyEntries()) {
    army.land = findArmyLand(name);
  }
}

function getStateOwnership() {
  return Object.entries(STATES).map(([name, pieces]) => {
    const owners = pieces.map(piece => map[piece] || 'Freeland');
    const firstOwner = owners[0];

    const controlled = firstOwner !== 'Freeland' &&
      owners.every(owner => owner.toLowerCase() === firstOwner.toLowerCase());

    return {
      name,
      owner: controlled ? firstOwner : null,
      claimed: controlled,
      totalPieces: pieces.length,
      claimedPieces: owners.filter(owner => owner.toLowerCase() !== 'freeland').length,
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
    maintenance: maintenanceMode,
    states: getStateOwnership(),
    land: LAND_PIECES.map(name => ({
      name,
      owner: map[name] || 'Freeland',
      state: Object.keys(STATES).find(state => STATES[state].includes(name))
    })),
    servers: LAND_PIECES.map(name => ({
      name,
      owner: map[name] || 'Freeland',
      state: Object.keys(STATES).find(state => STATES[state].includes(name))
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
  const entries = armyEntries().sort((a, b) => b[1].points - a[1].points);
  if (!entries.length) return 'No armies are registered.';

  return entries.map(([name, army], index) =>
    `**${index + 1}. ${name}** — ${army.points} points, ${findArmyLand(name).length} land pieces`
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
    console.error('Logging error:', error);
  }
}

/* DATABASE */

async function saveMap() {
  await sql`
    INSERT INTO bot_state (id, map, armies)
    VALUES ('main', ${JSON.stringify(map)}::jsonb, ${JSON.stringify(armies)}::jsonb)
    ON CONFLICT (id)
    DO UPDATE SET
      map = EXCLUDED.map,
      armies = EXCLUDED.armies,
      updated_at = NOW()
  `;
}

async function saveArmies() {
  await sql`
    INSERT INTO bot_state (id, map, armies)
    VALUES ('main', ${JSON.stringify(map)}::jsonb, ${JSON.stringify(armies)}::jsonb)
    ON CONFLICT (id)
    DO UPDATE SET
      map = EXCLUDED.map,
      armies = EXCLUDED.armies,
      updated_at = NOW()
  `;
}

async function saveNewsItem(item) {
  await sql`
    INSERT INTO news (title, content, author, author_id)
    VALUES (${item.title}, ${item.content}, ${item.author}, ${item.authorId})
  `;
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

  const rows = await sql`
    SELECT map, armies FROM bot_state WHERE id = 'main' LIMIT 1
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

  for (const piece of LAND_PIECES) {
    const owner = map[piece];

    if (owner.toLowerCase() !== 'freeland' && !findArmy(owner)) {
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

/* SUPABASE: SCHEDULED INVASIONS ONLY */

async function getScheduledInvasions() {
  if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) return [];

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

    if (!response.ok) throw new Error(`Supabase returned ${response.status}`);
    return await response.json();
  } catch (error) {
    console.error('Invasion loading error:', error);
    return [];
  }
}

/* PUBLIC WEBSITE API — READ ONLY */

app.get('/api/map', async (_req, res) => {
  if (!databaseReady) {
    return res.status(503).json({ success: false, error: 'Database is loading.' });
  }

  res.json({
    ...getMapResponse(),
    invasions: await getScheduledInvasions()
  });
});

app.get('/api/states', (_req, res) => {
  if (!databaseReady) return res.status(503).json({ success: false });
  res.json({ success: true, states: getStateOwnership() });
});

app.get('/api/armies', (_req, res) => {
  if (!databaseReady) return res.status(503).json({ success: false });

  res.json({
    success: true,
    armies: armyEntries().map(([name, army]) => ({
      name,
      points: army.points,
      land: findArmyLand(name),
      color: army.color,
      link: army.link,
      leaders: army.leaders,
      controlledStates: getStateOwnership()
        .filter(state => state.owner?.toLowerCase() === name.toLowerCase())
        .map(state => state.name)
    })).sort((a, b) => b.points - a.points)
  });
});

app.get('/api/news', async (_req, res) => {
  try {
    const news = await sql`
      SELECT id, title, content, author, author_id,
             created_at AS "createdAt"
      FROM news
      ORDER BY created_at DESC
      LIMIT 20
    `;

    res.json({ success: true, news });
  } catch (error) {
    console.error('News API error:', error);
    res.status(500).json({ success: false, error: 'Could not load news.' });
  }
});

/* DISCORD COMMANDS */

async function sendHelp(message) {
  const embed = new EmbedBuilder()
    .setColor('#3498db')
    .setTitle('Club Penguin Wargrounds Commands')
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

client.on('messageCreate', async message => {
  try {
    if (message.author.bot || !message.guild) return;
    if (!message.content.startsWith(PREFIX)) return;

    const content = message.content.slice(PREFIX.length).trim();
    const firstSpace = content.indexOf(' ');
    const command = (firstSpace === -1 ? content : content.slice(0, firstSpace)).toLowerCase();
    const rawArgs = firstSpace === -1 ? '' : content.slice(firstSpace + 1);
    const args = parseArguments(rawArgs);

    if (!canUseBot(message.member)) {
      return message.reply('Club Penguin Wargrounds is currently in maintenance mode.');
    }

    if (!databaseReady && !['help', 'rules', 'invite', 'statusreport'].includes(command)) {
      return message.reply('The database is loading. Try again shortly.');
    }

    if (command === 'help') return sendHelp(message);

    if (command === 'invite') {
      return message.reply(`Join Club Penguin Wargrounds: ${INVITE_LINK}`);
    }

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

    if (command === 'statusreport') {
      return message.reply({
        embeds: [
          new EmbedBuilder()
            .setColor(databaseReady ? '#2ecc71' : '#e67e22')
            .setTitle('Club Penguin Wargrounds Status')
            .addFields(
              { name: 'Bot', value: client.isReady() ? 'Online' : 'Starting', inline: true },
              { name: 'Database', value: databaseReady ? 'Connected' : 'Loading', inline: true },
              { name: 'Mode', value: maintenanceMode ? 'Maintenance' : 'Operational', inline: true }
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
      await logAction(message.guild, `${message.author.tag} changed maintenance mode to ${setting}.`);
      updateBotPresence();

      return message.reply(`Maintenance mode: **${setting.toUpperCase()}**.`);
    }

    if (command === 'map') {
      return message.reply({
        embeds: [
          new EmbedBuilder()
            .setColor('#3498db')
            .setTitle('Club Penguin Wargrounds — Land Ownership')
            .setDescription(LAND_PIECES.map(piece =>
              `**${piece}** — ${map[piece] || 'Freeland'}`
            ).join('\n').slice(0, 4000))
        ]
      });
    }

    if (command === 'states') {
      return message.reply({
        embeds: [
          new EmbedBuilder()
            .setColor('#3498db')
            .setTitle('State Control')
            .setDescription(getStateOwnership().map(state =>
              `**${state.name}** — ${state.owner || 'Contested / Unclaimed'} (${state.claimedPieces}/${state.totalPieces} pieces claimed)`
            ).join('\n'))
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
              ? top.map(([name, army], index) => `**${index + 1}. ${name}** — ${army.points} points`).join('\n')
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
                .map(([name, points], index) => `**${index + 1}. ${name}** — ${points} points`)
                .join('\n')
            )
        ]
      });
    }

    if (command === 'latestnews') {
      const items = await sql`
        SELECT title, content FROM news
        ORDER BY created_at DESC LIMIT 5
      `;

      if (!items.length) return message.reply('There are no news reports yet.');

      return message.reply({
        embeds: [
          new EmbedBuilder()
            .setColor('#3498db')
            .setTitle('Latest Club Penguin Wargrounds News')
            .setDescription(items.map(item =>
              `**${String(item.title || 'Untitled').slice(0, 200)}**\n${String(item.content || '').slice(0, 700)}`
            ).join('\n\n').slice(0, 4000))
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
        return message.reply('Use `!army register "Army Name"` or `!army remove "Army Name"`.');
      }

      if (action === 'register') {
        if (name.length > 60 || name.toLowerCase() === '_system') {
          return message.reply('Army names must be 1–60 characters.');
        }

        if (findArmy(name)) return message.reply('That army already exists.');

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
        return message.reply(`**${existing}** removed. Its land is now Freeland.`);
      }

      return message.reply('Use `!army register "Army Name"` or `!army remove "Army Name"`.');
    }

    if (command === 'land') {
      if (!isHeadOfficer(message.member)) {
        return message.reply('Only Head Officers can manage land.');
      }

      const action = (args[0] || '').toLowerCase();
      const piece = findLandPiece(args[1]);

      if (!piece) return message.reply('Land not found. Use the exact name shown in `!map`.');

      if (action === 'add') {
        const owner = findArmy(args.slice(2).join(' '));
        if (!owner) return message.reply('That army is not registered.');

        const previous = map[piece];
        map[piece] = owner;
        syncArmyLand();
        await saveMap();
        await saveArmies();

        await logAction(message.guild, `${message.author.tag} assigned ${piece} to ${owner}. Previous owner: ${previous}.`);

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

      return message.reply('Use `!land add "Land Name" "Army Name"` or `!land remove "Land Name"`.');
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

    if (['battle', 'tournament', 'invasion'].includes(command)) {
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
          command === 'battle' ? 'Use win, loss, or tie.' :
          command === 'tournament' ? 'Use participation, win, or runner-up.' :
          'Use success or defend.'
        );
      }

      addArmyPoints(name, amount);
      await saveArmies();

      await logAction(message.guild, `${message.author.tag} recorded ${command} ${result} for ${name}: ${amount >= 0 ? '+' : ''}${amount}.`);

      return message.reply(
        `Recorded **${command}: ${result}** for **${name}**. Change: ${amount >= 0 ? '+' : ''}${amount} points.`
      );
    }

    if (command === 'promote' || command === 'demote') {
      if (!isHeadOfficer(message.member)) {
        return message.reply('Only Head Officers can manage roles.');
      }

      const target = message.mentions.members.first();
      const role = message.mentions.roles.first();

      if (!target || !role) return message.reply(`Usage: !${command} @user @role`);

      const botMember = message.guild.members.me;
      if (
        !botMember.permissions.has('ManageRoles') ||
        role.position >= botMember.roles.highest.position
      ) {
        return message.reply('I cannot manage that role. Check role hierarchy and permissions.');
      }

      if (command === 'promote') await target.roles.add(role);
      else await target.roles.remove(role);

      await logAction(message.guild, `${message.author.tag} ${command}d ${target.user.tag}: ${role.name}.`);

      return message.reply(
        `${command === 'promote' ? 'Added' : 'Removed'} **${role.name}** ${command === 'promote' ? 'to' : 'from'} ${target}.`
      );
    }

    if (['warn', 'kick', 'ban'].includes(command)) {
      if (!isStaff(message.member)) {
        return message.reply('You need the staff role to use this command.');
      }

      const target = message.mentions.members.first();
      if (!target) return message.reply(`Usage: !${command} @user reason`);
      if (target.id === message.author.id) return message.reply('You cannot use this command on yourself.');

      const reason = rawArgs.replace(/<@!?\d+>/, '').trim() || 'No reason provided.';

      if (command === 'warn') {
        await target.send(
          `You have received a warning in **${message.guild.name}**.\nReason: ${reason}`
        ).catch(() => {});

        await logAction(message.guild, `WARNING: ${target.user.tag} warned by ${message.author.tag}. Reason: ${reason}`);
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

      await logAction(message.guild, `${command.toUpperCase()}: ${target.user.tag} by ${message.author.tag}. Reason: ${reason}`);
      return message.reply(`${target.user.tag} was ${command === 'kick' ? 'kicked' : 'banned'}.`);
    }
  } catch (error) {
    console.error('Discord command error:', error);

    if (message.channel?.isTextBased()) {
      await message.reply('Something went wrong. Check the application logs for details.').catch(() => {});
    }
  }
});

/* MONTHLY SCORE RESET */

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
  while (months.length > 12) delete armies._system.history[months.shift()];

  armies._system.month = current;
  await saveArmies();

  console.log(`Monthly reset completed. Archived ${previous}.`);
}

/* PRESENCE */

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
        : PRESENCE_MESSAGES[presenceIndex % PRESENCE_MESSAGES.length],
      type: ActivityType.Playing
    }],
    status: maintenanceMode ? 'idle' : 'online'
  });

  presenceIndex++;
}

/* STARTUP */

async function startBot() {
  console.log('[STARTUP] Starting Club Penguin Wargrounds...');
  console.log('[STARTUP] Node.js:', process.version);

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`[API] Listening on port ${PORT}.`);
  });

  try {
    console.log('[DATABASE] Connecting to Neon...');
    await loadDatabaseData();
    console.log('[DATABASE] Neon connected and data loaded.');
  } catch (error) {
    console.error('[DATABASE] Startup error:', error);
    process.exit(1);
  }

  const token = process.env.DISCORD_TOKEN?.trim();
  if (!token) throw new Error('DISCORD_TOKEN is missing.');

  await client.login(token);
}

client.once('ready', async () => {
  console.log(`[DISCORD] Logged in as ${client.user.tag}.`);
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

client.on('error', error => console.error('[DISCORD] Client error:', error));
client.on('shardError', error => console.error('[DISCORD] Shard error:', error));

process.on('unhandledRejection', error => {
  console.error('[PROCESS] Unhandled promise rejection:', error);
});

process.on('uncaughtException', error => {
  console.error('[PROCESS] Uncaught exception:', error);
});

startBot().catch(error => {
  console.error('[STARTUP] Fatal startup error:', error);
  process.exit(1);
});
