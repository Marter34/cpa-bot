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

app.get('/', (_req, res) => {
