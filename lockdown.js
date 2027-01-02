// !end: emergency lockdown. Nothing is deleted.
// Bot and channels: set END_UNLOCK on Render to the lock code to reopen.
// Website: set UNLOCK_ID on Cloudflare to the same code and redeploy.
const crypto = require('crypto');
const { OverwriteType, PermissionFlagsBits } = require('discord.js');

const PERMISSIONS = ['SendMessages', 'SendMessagesInThreads', 'CreatePublicThreads', 'CreatePrivateThreads'];
const OPEN_PATHS = new Set(['/api/health', '/api/lock']);

const sameKey = (a, b) => crypto.timingSafeEqual(
  crypto.createHash('sha256').update(a).digest(),
  crypto.createHash('sha256').update(b).digest()
);

// What to change in each channel, with the old values so it can be undone.
function plan(guild) {
  const me = guild.members.me;
  const changes = [];

  for (const channel of guild.channels.cache.values()) {
    if (!channel.permissionOverwrites) continue;

    const targets = new Map([[guild.id, OverwriteType.Role]]);
    for (const overwrite of channel.permissionOverwrites.cache.values()) {
      if (PERMISSIONS.some(name => overwrite.allow.has(PermissionFlagsBits[name]))) {
        targets.set(overwrite.id, overwrite.type);
      }
    }

    for (const [id, type] of targets) {
      if (id === me.id || me.roles.botRole?.id === id) continue;
      const overwrite = channel.permissionOverwrites.cache.get(id);
      const before = Object.fromEntries(PERMISSIONS.map(name => [name,
        overwrite?.allow.has(PermissionFlagsBits[name]) ? true
          : overwrite?.deny.has(PermissionFlagsBits[name]) ? false : null]));
      changes.push({ channel: channel.id, id, type, before });
    }
  }

  return changes;
}

async function apply(guild, changes, values) {
  let failed = 0;
  for (const change of changes) {
    try {
      const channel = guild.channels.cache.get(change.channel);
      if (!channel) continue;
      await channel.permissionOverwrites.edit(change.id, values(change), { type: change.type });
    } catch (error) {
      failed++;
      console.error('[LOCKDOWN] Channel update failed:', error.message);
    }
  }
  return failed;
}

function setupLockdown({ app, client, sql, logError }) {
  // Treated as locked until the database has been read.
  let loaded = false;
  let row = null;
  const active = () => Boolean(row?.active);

  // While locked, commands and buttons are ignored. Safety filters keep running.
  const emit = client.emit.bind(client);
  client.emit = (event, ...args) => {
    if (active() && (event === 'interactionCreate' ||
        (event === 'messageCreate' && args[0]?.content?.startsWith('!')))) {
      return false;
    }
    return emit(event, ...args);
  };

  const gate = (req, res, next) => {
    const path = req.path.toLowerCase().replace(/\/+$/, '');
    if (!path.startsWith('/api') || OPEN_PATHS.has(path) || (loaded && !active())) return next();
    res.status(loaded ? 423 : 503).json({ success: false, error: 'This site has been locked down.' });
  };

  // The lock code stays public after unlocking, so the website stays closed
  // until Cloudflare has the same code.
  app.get('/api/lock', (_req, res) => {
    res.set('Cache-Control', 'no-store');
    if (!loaded) return res.status(503).json({ success: false });
    res.json({ success: true, active: active(), lockId: row?.lock_id || null });
  });

  async function load() {
    await sql`CREATE TABLE IF NOT EXISTS lockdown (
      id TEXT PRIMARY KEY, lock_id TEXT NOT NULL, guild_id TEXT NOT NULL,
      active BOOLEAN NOT NULL, changes JSONB NOT NULL)`;
    [row = null] = await sql`SELECT * FROM lockdown WHERE id = 'main'`;
    loaded = true;
  }

  // Reopens the server once Render has the right code.
  async function onReady() {
    try {
      if (!active() || process.env.END_UNLOCK?.trim() !== row.lock_id) return;

      const guild = await client.guilds.fetch(row.guild_id);
      await guild.channels.fetch();
      const failed = await apply(guild, row.changes, change => change.before);
      await sql`UPDATE lockdown SET active = FALSE WHERE id = 'main'`;
      row.active = false;
      console.log(`[LOCKDOWN] Lifted. ${failed} channel update(s) failed.`);
    } catch (error) {
      logError('Lockdown unlock error', error);
    }
  }

  async function end(message, typed) {
    // The message holds the key, so it goes first.
    await message.delete().catch(() => {});
    const say = content => message.channel.send({ content, allowedMentions: { parse: [] } }).catch(() => {});

    if (message.author.id !== message.guild.ownerId) return say('Only the server owner can use `!end`.');

    const key = process.env.END_KEY?.trim() || '';
    if (key.length !== 30) return say('`!end` is not set up. Add a 30-character `END_KEY` on Render.');
    if (!sameKey(typed.trim(), key)) return say('Wrong key.');
    if (!loaded) return say('The database is loading. Try again shortly.');
    if (active()) return;

    await message.guild.channels.fetch();
    const next = {
      lock_id: crypto.randomBytes(4).toString('hex'),
      guild_id: message.guild.id,
      active: true,
      changes: plan(message.guild)
    };

    // Saved before anything changes, so a restart can always undo it.
    await sql`
      INSERT INTO lockdown (id, lock_id, guild_id, active, changes)
      VALUES ('main', ${next.lock_id}, ${next.guild_id}, TRUE, ${JSON.stringify(next.changes)}::jsonb)
      ON CONFLICT (id) DO UPDATE SET lock_id = EXCLUDED.lock_id, guild_id = EXCLUDED.guild_id,
        active = TRUE, changes = EXCLUDED.changes
    `;
    row = next;

    const help = `Lock code: **${next.lock_id}**\n` +
      `1. Render: set \`END_UNLOCK\` to the code.\n` +
      `2. Cloudflare: set \`UNLOCK_ID\` to the code, then retry the deployment.\n` +
      'Then make a new `END_KEY`.';
    await message.author.send(help).catch(() => {});
    await say(`🔒 **Wargrounds is locked down.** Lock code: \`${next.lock_id}\``);

    const failed = await apply(message.guild, next.changes,
      () => Object.fromEntries(PERMISSIONS.map(name => [name, false])));
    if (failed) await message.author.send(`${failed} channel(s) could not be locked. Check my permissions.`).catch(() => {});
  }

  return { gate, load, onReady, end };
}

module.exports = { setupLockdown };
