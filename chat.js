// Website chatroom: anyone can read, Discord sign-in is needed to talk.
// Render settings: DISCORD_CLIENT_ID, DISCORD_CLIENT_SECRET and SITE_URL.

const crypto = require('crypto');
const { findBadWord } = require('./safetyrules');

const ROOMS = ['town-square', 'battle-plans', 'treaties', 'news-talk'];
const SESSION_MS = 7 * 24 * 60 * 60 * 1000;
const MAX_LENGTH = 300;

function setupChat({ app, sql, client, isStaff, staffRoleId, logError }) {
  const clientId = (process.env.DISCORD_CLIENT_ID || '').trim();
  const clientSecret = (process.env.DISCORD_CLIENT_SECRET || '').trim();
  const siteUrl = (process.env.SITE_URL || '').trim().replace(/\/+$/, '');
  // Render fills in RENDER_EXTERNAL_URL by itself.
  const apiUrl = (process.env.API_URL || process.env.RENDER_EXTERNAL_URL || '').replace(/\/+$/, '');
  const ready = Boolean(clientId && clientSecret && siteUrl && apiUrl);
  const redirectUri = `${apiUrl}/api/auth/callback`;
  const key = crypto.createHash('sha256').update(`chat-session:${clientSecret}`).digest();
  const recent = new Map(); // userId -> times of recent messages
  let tableReady;

  function ensureTable() {
    tableReady = tableReady || sql`
      CREATE TABLE IF NOT EXISTS chat_messages (
        id BIGSERIAL PRIMARY KEY,
        room TEXT NOT NULL,
        user_id TEXT NOT NULL,
        name TEXT NOT NULL,
        content TEXT NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `.catch(error => { tableReady = null; throw error; });
    return tableReady;
  }

  const sign = text => crypto.createHmac('sha256', key).update(text).digest('base64url');

  function makeToken(user) {
    const body = Buffer.from(JSON.stringify({ ...user, exp: Date.now() + SESSION_MS })).toString('base64url');
    return `${body}.${sign(body)}`;
  }

  function readToken(req) {
    if (!ready) return null;
    const [body, mac] = String(req.headers.authorization || '').replace(/^Bearer /, '').split('.');
    if (!body || !mac) return null;
    const a = Buffer.from(mac);
    const b = Buffer.from(sign(body));
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
    const user = JSON.parse(Buffer.from(body, 'base64url').toString());
    return user.exp > Date.now() ? user : null;
  }

  // The Wargrounds server is the one that has the staff role.
  const homeGuild = () => client.guilds.cache.find(g => g.roles.cache.has(staffRoleId));

  async function findMember(id) {
    return homeGuild()?.members.fetch(id).catch(() => null) || null;
  }

  // People banned or jailed in Discord cannot talk on the website either.
  async function isBlocked(id) {
    const guild = homeGuild();
    if (guild && await guild.bans.fetch(id).catch(() => null)) return true;
    const jailed = await sql`SELECT 1 FROM jailed_members WHERE user_id = ${id} LIMIT 1`;
    return jailed.length > 0;
  }

  const handle = fn => async (req, res) => {
    try {
      await fn(req, res);
    } catch (error) {
      logError('Chat API error', error);
      res.status(500).json({ success: false, error: 'The chat hit a problem. Try again.' });
    }
  };

  const fail = (res, status, error) => res.status(status).json({ success: false, error });

  app.get('/api/auth/discord', handle(async (req, res) => {
    if (!ready) return fail(res, 503, 'Discord sign-in is not set up yet.');
    const state = crypto.randomBytes(24).toString('base64url');
    // ?staff=page means staff signing in from the maintenance screen.
    const staffPage = /^[a-z0-9-]{1,40}$/.test(req.query.staff || '') ? req.query.staff : '';
    const options = 'HttpOnly; Secure; SameSite=Lax; Path=/api/auth; Max-Age=600';
    res.setHeader('Set-Cookie', [
      `chat_state=${state}; ${options}`,
      `staff_page=${staffPage}; ${options}`
    ]);
    res.redirect('https://discord.com/oauth2/authorize?' + new URLSearchParams({
      client_id: clientId, redirect_uri: redirectUri, response_type: 'code', scope: 'identify', state
    }));
  }));

  app.get('/api/auth/callback', handle(async (req, res) => {
    if (!ready) return fail(res, 503, 'Discord sign-in is not set up yet.');
    const cookie = /(?:^|;\s*)chat_state=([^;]+)/.exec(req.headers.cookie || '')?.[1];
    const staffPage = /(?:^|;\s*)staff_page=([a-z0-9-]{1,40})/.exec(req.headers.cookie || '')?.[1];
    const back = `${siteUrl}/${staffPage || 'chat'}.html`;
    if (!req.query.code || !cookie || req.query.state !== cookie) return res.redirect(back);

    const tokenReply = await fetch('https://discord.com/api/oauth2/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: clientId, client_secret: clientSecret, grant_type: 'authorization_code',
        code: String(req.query.code), redirect_uri: redirectUri
      })
    });
    if (!tokenReply.ok) return res.redirect(back);
    const { access_token: access } = await tokenReply.json();

    const userReply = await fetch('https://discord.com/api/users/@me', {
      headers: { Authorization: `Bearer ${access}` }
    });
    if (!userReply.ok) return res.redirect(back);
    const user = await userReply.json();

    // The part after # never gets sent to any server.
    const session = makeToken({ id: user.id, name: user.global_name || user.username });
    res.redirect(`${back}#${staffPage ? 'staff' : 'token'}=${session}`);
  }));

  app.get('/api/auth/me', handle(async (req, res) => {
    const user = readToken(req);
    if (!user) return fail(res, 401, 'Not signed in.');
    res.json({ success: true, name: user.name, staff: isStaff(await findMember(user.id)) });
  }));

  app.get('/api/chat/:room', handle(async (req, res) => {
    if (!ROOMS.includes(req.params.room)) return fail(res, 404, 'No such room.');
    await ensureTable();
    const rows = await sql`
      SELECT id, name, content, created_at AS "createdAt" FROM chat_messages
      WHERE room = ${req.params.room} ORDER BY id DESC LIMIT 50
    `;
    res.json({ success: true, messages: rows.reverse() });
  }));

  app.post('/api/chat/:room', handle(async (req, res) => {
    const user = readToken(req);
    if (!user) return fail(res, 401, 'Sign in with Discord to talk.');
    if (!ROOMS.includes(req.params.room)) return fail(res, 404, 'No such room.');

    const content = typeof req.body?.content === 'string' ? req.body.content.trim() : '';
    if (!content || content.length > MAX_LENGTH) return fail(res, 400, `Messages must be 1 to ${MAX_LENGTH} characters.`);
    if (/https?:\/\/|www\.|discord\.gg/i.test(content)) return fail(res, 400, 'Links are not allowed in the chat.');
    if (findBadWord(content) || findBadWord(user.name)) return fail(res, 400, 'That is not allowed. Keep it friendly.');

    // Slow mode: one message every 3 seconds, 10 a minute.
    const now = Date.now();
    const times = (recent.get(user.id) || []).filter(t => now - t < 60000);
    if (times.length >= 10 || now - (times[times.length - 1] || 0) < 3000) {
      return fail(res, 429, 'Slow down a little, then try again.');
    }
    recent.set(user.id, [...times, now]);

    if (await isBlocked(user.id)) return fail(res, 403, 'You cannot talk in this chat.');

    await ensureTable();
    await sql`
      INSERT INTO chat_messages (room, user_id, name, content)
      VALUES (${req.params.room}, ${user.id}, ${user.name}, ${content})
    `;
    res.json({ success: true });
  }));

  app.delete('/api/chat/message/:id', handle(async (req, res) => {
    const user = readToken(req);
    if (!user || !isStaff(await findMember(user.id))) return fail(res, 403, 'Staff only.');
    if (!/^\d+$/.test(req.params.id)) return fail(res, 400, 'Bad message.');
    await ensureTable();
    await sql`DELETE FROM chat_messages WHERE id = ${req.params.id}`;
    res.json({ success: true });
  }));
}

module.exports = { setupChat };
