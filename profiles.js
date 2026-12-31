// Army profiles: symbol, flag, land, wars, invasions, tournaments and trophies.
const MAX_IMAGE_BYTES = 4 * 1024 * 1024;

function imageType(data) {
  const start = data.subarray(0, 12).toString('latin1');
  if (start.startsWith('\x89PNG')) return 'image/png';
  if (start.startsWith('\xff\xd8\xff')) return 'image/jpeg';
  if (start.startsWith('GIF8')) return 'image/gif';
  if (start.startsWith('RIFF') && start.slice(8) === 'WEBP') return 'image/webp';
  return null;
}

function setupProfiles(deps) {
  const {
    app, sql, getArmies, findArmy, findArmyLand, isHeadOfficer,
    getScheduledInvasions, getActiveDiplomacy, siteAddress, logAction, logError, isReady
  } = deps;
  let tableReady;

  function ensureTables() {
    tableReady = tableReady || (async () => {
      await sql`
        CREATE TABLE IF NOT EXISTS army_images (
          army TEXT NOT NULL,
          kind TEXT NOT NULL,
          image_type TEXT NOT NULL,
          image_data TEXT NOT NULL,
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          PRIMARY KEY (army, kind)
        )
      `;
      await sql`
        CREATE TABLE IF NOT EXISTS army_trophies (
          id BIGSERIAL PRIMARY KEY,
          army TEXT NOT NULL,
          name TEXT NOT NULL,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `;
    })().catch(error => { tableReady = null; throw error; });
    return tableReady;
  }

  async function buildProfile(name) {
    await ensureTables();
    const army = getArmies()[name];
    const key = name.toLowerCase();
    const same = value => String(value || '').toLowerCase() === key;

    const [images, manual, won, open, invasions, scheduled, diplomacy] = await Promise.all([
      sql`SELECT kind, updated_at FROM army_images WHERE army = ${key}`,
      sql`SELECT id, name FROM army_trophies WHERE army = ${key} ORDER BY id DESC`,
      sql`SELECT name FROM tournaments WHERE status = 'completed' AND LOWER(winner) = ${key} ORDER BY id DESC`,
      sql`SELECT name, participants FROM tournaments WHERE status = 'open' ORDER BY id DESC`,
      sql`
        SELECT army, target, event_date, event_time FROM invasions
        WHERE status = 'approved' AND (LOWER(army) = ${key} OR LOWER(target) = ${key})
        ORDER BY id DESC
      `,
      getScheduledInvasions(),
      getActiveDiplomacy()
    ]);

    const imagePath = kind => {
      const image = images.find(row => row.kind === kind);
      return image
        ? `/api/army-image?army=${encodeURIComponent(name)}&kind=${kind}&v=${new Date(image.updated_at).getTime()}`
        : null;
    };
    const other = item => (same(item.armyOne) ? item.armyTwo : item.armyOne);
    const mine = diplomacy.filter(item => same(item.armyOne) || same(item.armyTwo));
    const land = findArmyLand(name);

    return {
      name,
      color: army.color,
      link: army.link,
      points: army.points,
      capitalPoints: army.capitalPoints || 0,
      land,
      capital: army.capital || '',
      symbol: imagePath('symbol'),
      flag: imagePath('flag'),
      wars: mine.filter(item => item.kind === 'war').map(other),
      treaties: mine.filter(item => item.kind === 'treaty').map(other),
      invasions: [
        ...invasions.map(row => ({
          attacker: row.army,
          target: row.target,
          when: `${row.event_date} ${row.event_time}`
        })),
        ...scheduled
          .filter(row => same(row.attacking_army) || same(row.defending_army))
          .map(row => ({
            attacker: row.attacking_army,
            target: row.defending_army || row.target_server,
            when: row.event_time
          }))
      ],
      tournaments: open
        .filter(row => Array.isArray(row.participants) && row.participants.some(same))
        .map(row => row.name),
      trophies: [...manual.map(row => row.name), ...won.map(row => row.name)]
    };
  }

  app.get('/api/army-profile', async (req, res) => {
    if (!isReady()) return res.status(503).json({ success: false });
    try {
      const name = findArmy(String(req.query.name || ''));
      if (!name) return res.status(404).json({ success: false, error: 'Army not found.' });
      res.json({ success: true, army: await buildProfile(name) });
    } catch (error) {
      logError('Army profile error', error);
      res.status(500).json({ success: false, error: 'Could not load the profile.' });
    }
  });

  // Kept in the database because Discord attachment links expire.
  app.get('/api/army-image', async (req, res) => {
    try {
      await ensureTables();
      const [image] = await sql`
        SELECT image_type, image_data FROM army_images
        WHERE army = ${String(req.query.army || '').toLowerCase()}
          AND kind = ${String(req.query.kind || '')}
      `;
      if (!image) return res.sendStatus(404);
      res.set('Content-Type', image.image_type);
      res.set('X-Content-Type-Options', 'nosniff');
      res.set('Cache-Control', 'public, max-age=3600');
      res.send(Buffer.from(image.image_data, 'base64'));
    } catch (error) {
      logError('Army image error', error);
      res.sendStatus(500);
    }
  });

  const mayEdit = (message, name) => {
    const army = getArmies()[name];
    return isHeadOfficer(message.member) || army.leaderId === message.author.id ||
      army.leaders.includes(message.author.id);
  };

  async function profileCommand(message, args) {
    const action = (args[0] || '').toLowerCase();

    if (action === 'symbol' || action === 'flag') {
      const name = findArmy(args.slice(1).join(' '));
      if (!name) return message.reply(`Use \`!profile ${action} "Army Name"\` with an image attached.`);
      if (!mayEdit(message, name)) return message.reply('Only that army\'s leader or a Head Officer can do that.');

      const file = message.attachments.first();
      if (!file) return message.reply(`Attach the ${action} image to your message.`);
      if (file.size > MAX_IMAGE_BYTES) return message.reply('The image must be 4 MB or smaller.');

      const download = await fetch(file.url);
      if (!download.ok) return message.reply('I could not download the image. Try again.');
      const data = Buffer.from(await download.arrayBuffer());
      const type = imageType(data);
      if (!type) return message.reply('The image must be a PNG, JPG, GIF or WEBP.');

      await ensureTables();
      await sql`
        INSERT INTO army_images (army, kind, image_type, image_data)
        VALUES (${name.toLowerCase()}, ${action}, ${type}, ${data.toString('base64')})
        ON CONFLICT (army, kind)
        DO UPDATE SET image_type = EXCLUDED.image_type, image_data = EXCLUDED.image_data, updated_at = NOW()
      `;
      await logAction(message.guild, `${message.author.tag} set the ${action} for ${name}.`);
      return message.reply(`The ${action} for **${name}** is saved.`);
    }

    if (action === 'remove') {
      const kind = (args[1] || '').toLowerCase();
      const name = findArmy(args.slice(2).join(' '));
      if (!name || !['symbol', 'flag'].includes(kind)) {
        return message.reply('Use `!profile remove flag "Army Name"` or `!profile remove symbol "Army Name"`.');
      }
      if (!mayEdit(message, name)) return message.reply('Only that army\'s leader or a Head Officer can do that.');
      await ensureTables();
      await sql`DELETE FROM army_images WHERE army = ${name.toLowerCase()} AND kind = ${kind}`;
      return message.reply(`Removed the ${kind} for **${name}**.`);
    }

    const name = findArmy(args.join(' '));
    if (!name) return message.reply('Use `!profile "Army Name"` to get the link to its profile.');
    return message.reply(`**${name}**: ${siteAddress}/army.html?name=${encodeURIComponent(name)}`);
  }

  async function trophyCommand(message, args) {
    if (!isHeadOfficer(message.member)) return message.reply('Only Head Officers can manage trophies.');
    await ensureTables();
    const action = (args[0] || '').toLowerCase();

    if (action === 'remove' && /^\d{1,15}$/.test(args[1] || '')) {
      const rows = await sql`DELETE FROM army_trophies WHERE id = ${args[1]} RETURNING name`;
      return message.reply(rows.length ? `Removed trophy #${args[1]}.` : 'Trophy not found.');
    }

    const name = findArmy(args[1]);

    if (action === 'add' && name) {
      const trophy = args.slice(2).join(' ').trim();
      if (!trophy || trophy.length > 100) return message.reply('Give the trophy a name (100 characters or less).');
      await sql`INSERT INTO army_trophies (army, name) VALUES (${name.toLowerCase()}, ${trophy})`;
      await logAction(message.guild, `${message.author.tag} gave ${name} the trophy: ${trophy}`);
      return message.reply(`🏆 **${name}** earned **${trophy}**.`);
    }

    if (action === 'list' && name) {
      const rows = await sql`SELECT id, name FROM army_trophies WHERE army = ${name.toLowerCase()} ORDER BY id DESC LIMIT 20`;
      return message.reply(
        rows.length ? rows.map(row => `#${row.id} ${row.name}`).join('\n') : 'No added trophies yet.'
      );
    }

    return message.reply('Use `!trophy add "Army" "Trophy Name"`, `!trophy list "Army"` or `!trophy remove ID`.');
  }

  return { profileCommand, trophyCommand };
}

module.exports = { setupProfiles };
