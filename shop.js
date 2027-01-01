// Wargrounds Coins and the shop. Staff deliver each purchase, then press Done.
const { EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle } = require('discord.js');

const DAILY_COINS = 50;
const EVENT_COINS = 25;

// Change prices or add items here.
const ITEMS = {
  role: { name: 'Custom role', price: 500, details: '"Role name" and a color' },
  halloffame: { name: 'Hall of Fame spot', price: 1000, details: 'the name to show' },
  cepname: { name: "Change the CEP's display name (24 hours)", price: 750, details: 'the new name', headOnly: true },
  icon: { name: 'Custom role icon', price: 300, details: 'attach the icon' },
  theme: { name: 'Pick the next event theme', price: 400, details: 'your theme' },
  shoutout: { name: 'Shout-out in the New Penguin Times', price: 250, details: 'your message' }
};

const NO_PINGS = { parse: [] };

function setupShop({ app, client, sql, isStaff, isHeadOfficer, getArmies, reviewChannelId, logAction, logError }) {
  let tableReady;

  function ensureTables() {
    tableReady = tableReady || (async () => {
      await sql`CREATE TABLE IF NOT EXISTS coin_balances (
        user_id TEXT PRIMARY KEY, coins INTEGER NOT NULL DEFAULT 0, last_daily TEXT)`;
      await sql`CREATE TABLE IF NOT EXISTS shop_orders (
        id BIGSERIAL PRIMARY KEY, user_id TEXT NOT NULL, item TEXT NOT NULL, details TEXT NOT NULL,
        price INTEGER NOT NULL, status TEXT NOT NULL DEFAULT 'pending', reviewed_by TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`;
      await sql`CREATE TABLE IF NOT EXISTS event_claims (
        id BIGSERIAL PRIMARY KEY, submitted_by TEXT NOT NULL, event TEXT NOT NULL, event_key TEXT NOT NULL,
        members JSONB NOT NULL, status TEXT NOT NULL DEFAULT 'pending', reviewed_by TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`;
      await sql`CREATE TABLE IF NOT EXISTS hof_entries (
        id BIGSERIAL PRIMARY KEY, name TEXT NOT NULL, role TEXT NOT NULL,
        description TEXT NOT NULL, added_by TEXT NOT NULL)`;
      // One payment per member per event.
      await sql`CREATE TABLE IF NOT EXISTS event_payments (
        user_id TEXT NOT NULL, event_key TEXT NOT NULL, PRIMARY KEY (user_id, event_key))`;
    })().catch(error => { tableReady = null; throw error; });
    return tableReady;
  }

  // Days change at midnight Eastern time.
  const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/New_York' });

  const addCoins = (userId, amount) => sql`
    INSERT INTO coin_balances (user_id, coins) VALUES (${userId}, ${Math.max(0, amount)})
    ON CONFLICT (user_id) DO UPDATE SET coins = GREATEST(0, coin_balances.coins + ${amount}::int)
    RETURNING coins
  `;

  const balanceOf = async userId => {
    const [row] = await sql`SELECT coins FROM coin_balances WHERE user_id = ${userId}`;
    return row?.coins || 0;
  };

  const priceFor = (key, member) =>
    key === 'halloffame' && member.roles.cache.some(role => /\b(legend|veteran)\b/i.test(role.name))
      ? 0
      : ITEMS[key].price;

  const leadsAnArmy = userId => Object.entries(getArmies()).some(([name, army]) =>
    name !== '_system' && (army.leaderId === userId || army.leaders.includes(userId)));

  async function sendForCheck(message, content, prefix, id, yes, no, files) {
    const channel = reviewChannelId
      ? await client.channels.fetch(reviewChannelId).catch(() => null) || message.channel
      : message.channel;

    await channel.send({
      content: content.slice(0, 1900),
      files: files || [],
      allowedMentions: NO_PINGS,
      components: [new ActionRowBuilder().addComponents(
        new ButtonBuilder().setCustomId(`${prefix}_ok:${id}`).setLabel(yes).setStyle(ButtonStyle.Success),
        new ButtonBuilder().setCustomId(`${prefix}_no:${id}`).setLabel(no).setStyle(ButtonStyle.Danger)
      )]
    });
  }

  // Names staff have marked Done, for the website's Hall of Fame page.
  app.get('/api/hall-of-fame', async (_req, res) => {
    try {
      await ensureTables();
      const rows = await sql`
        SELECT details AS name FROM shop_orders
        WHERE item = 'halloffame' AND status = 'done' ORDER BY id LIMIT 500
      `;
      const entries = await sql`SELECT name, role, description FROM hof_entries ORDER BY id LIMIT 500`;
      res.json({ success: true, entries, names: rows.map(row => row.name) });
    } catch (error) {
      logError('Hall of Fame API error', error);
      res.status(500).json({ success: false, error: 'Could not load the Hall of Fame.' });
    }
  });

  const waiting = new Set();

  // !hof add shows the format, then saves the next message.
  async function hof(message, args, say) {
    const action = (args[0] || '').toLowerCase();

    if (!['add', 'list', 'remove'].includes(action)) {
      return say('Use `!hof add`, `!hof list` or `!hof remove ID`.');
    }
    if (!isHeadOfficer(message.member)) return say('Only Head Officers can manage the Hall of Fame.');

    if (action === 'list') {
      const rows = await sql`SELECT id, name, role FROM hof_entries ORDER BY id DESC LIMIT 30`;
      return say(rows.length
        ? rows.map(row => `#${row.id} ${row.name}, ${row.role}`).join('\n')
        : 'No entries added yet.');
    }

    if (action === 'remove') {
      if (!/^\d{1,15}$/.test(args[1] || '')) return say('Use `!hof remove ID`. Find the ID with `!hof list`.');
      const rows = await sql`DELETE FROM hof_entries WHERE id = ${args[1]} RETURNING name`;
      return say(rows.length ? `Removed **${rows[0].name}**.` : 'Entry not found.');
    }

    const key = `${message.channel.id}:${message.author.id}`;
    if (waiting.has(key)) return say('I am already waiting for your entry. Send it, or type `cancel`.');

    await say('Send the entry in this format:\n```\nName, Role\nDescription\n```\nType `cancel` to stop.');
    waiting.add(key);

    const collector = message.channel.createMessageCollector({
      filter: reply => reply.author.id === message.author.id,
      time: 10 * 60 * 1000
    });

    collector.on('collect', async reply => {
      try {
        const text = reply.content.trim();
        const answer = content => reply.reply({ content, allowedMentions: NO_PINGS });

        if (/^cancel$/i.test(text)) {
          collector.stop('done');
          return await answer('Cancelled.');
        }
        if (text.startsWith('!')) return;

        const [first, ...rest] = text.split('\n');
        const comma = first.indexOf(',');
        const name = first.slice(0, comma).trim();
        const role = first.slice(comma + 1).trim();
        const description = rest.join('\n').trim();

        if (comma < 1 || !name || !role || !description) {
          return await answer('Put `Name, Role` on the first line and the description under it.');
        }
        if (name.length > 100 || role.length > 100 || description.length > 1000) {
          return await answer('Too long: 100 characters for the name and role, 1000 for the description.');
        }

        collector.stop('done');
        await sql`INSERT INTO hof_entries (name, role, description, added_by)
                  VALUES (${name}, ${role}, ${description}, ${message.author.id})`;
        await logAction(message.guild, `${message.author.tag} added ${name} to the Hall of Fame.`);
        await answer(`🏛️ **${name}** (${role}) is now in the Hall of Fame.`);
      } catch (error) {
        logError('Hall of Fame add error', error);
        reply.reply('I could not save that. Run `!hof add` again.').catch(() => {});
      }
    });

    collector.on('end', (_items, reason) => {
      waiting.delete(key);
      if (reason === 'time') message.reply('Timed out. Run `!hof add` again.').catch(() => {});
    });
  }

  async function handle(command, message, args) {
    await ensureTables();
    const userId = message.author.id;
    const say = content => message.reply({ content: content.slice(0, 1900), allowedMentions: NO_PINGS });

    if (command === 'hof') return hof(message, args, say);

    if (command === 'shop') {
      return message.reply({ embeds: [new EmbedBuilder()
        .setColor('#d4af37')
        .setTitle('🛒 Wargrounds Shop')
        .setDescription(Object.entries(ITEMS)
          .map(([key, item]) => `**${item.name}**: ${item.price} coins\n\`!buy ${key}\` + ${item.details}`)
          .join('\n\n') +
          `\n\n*Hall of Fame is free with the Legend or Veteran role.*\nEarn coins: \`!daily\` (${DAILY_COINS}) and army events (${EVENT_COINS}).`)] });
    }

    if (command === 'balance') {
      return say(`🪙 You have **${await balanceOf(userId)}** coins.`);
    }

    if (command === 'daily') {
      const day = today();
      const rows = await sql`
        INSERT INTO coin_balances (user_id, coins, last_daily) VALUES (${userId}, ${DAILY_COINS}, ${day})
        ON CONFLICT (user_id) DO UPDATE SET coins = coin_balances.coins + ${DAILY_COINS}::int, last_daily = ${day}
        WHERE coin_balances.last_daily IS DISTINCT FROM ${day}
        RETURNING coins
      `;
      return say(rows.length
        ? `🪙 +${DAILY_COINS} coins. You now have **${rows[0].coins}**.`
        : 'You already collected today. Come back after midnight Eastern time.');
    }

    if (command === 'coins') {
      if (!isHeadOfficer(message.member)) return say('Only Head Officers can give or remove coins.');
      const action = (args[0] || '').toLowerCase();
      const target = message.mentions.users.first();
      const amount = Number(args[2]);

      if (!['add', 'remove'].includes(action) || !target || !Number.isInteger(amount) ||
          amount < 1 || amount > 100000) {
        return say('Use `!coins add @member 25 "Reason"` or `!coins remove @member 25 "Reason"`.');
      }

      const [row] = await addCoins(target.id, action === 'add' ? amount : -amount);
      await logAction(message.guild,
        `${message.author.tag} used coins ${action} ${amount} on ${target.tag}. ${args.slice(3).join(' ')}`.slice(0, 500));
      return say(`🪙 <@${target.id}> now has **${row.coins}** coins.`);
    }

    if (command === 'buy') {
      const key = (args[0] || '').toLowerCase();
      const item = Object.hasOwn(ITEMS, key) ? ITEMS[key] : null;
      if (!item) return say('Type `!shop` to see the items.');

      const files = [...message.attachments.values()].map(file => file.url);
      const details = args.slice(1).join(' ').trim();
      if (key === 'icon' ? !files.length : !details) {
        return say(`Use \`!buy ${key}\` and include ${item.details}.`);
      }
      if (details.length > 300) return say('Keep the details under 300 characters.');

      const price = priceFor(key, message.member);
      const [order] = price
        ? await sql`
            WITH paid AS (
              UPDATE coin_balances SET coins = coins - ${price}::int
              WHERE user_id = ${userId} AND coins >= ${price}::int
              RETURNING user_id
            )
            INSERT INTO shop_orders (user_id, item, details, price)
            SELECT user_id, ${key}, ${details}, ${price}::int FROM paid
            RETURNING id
          `
        : await sql`
            INSERT INTO shop_orders (user_id, item, details, price)
            VALUES (${userId}, ${key}, ${details}, 0) RETURNING id
          `;

      if (!order) return say(`You need **${price}** coins and have **${await balanceOf(userId)}**.`);

      try {
        await sendForCheck(message,
          `🛒 **Order #${order.id}**: ${item.name} for <@${userId}> (${price} coins)\n${details}` +
          (item.headOnly ? '\n*A Head Officer has to approve this one.*' : ''),
          'shop', order.id, 'Done', 'Refund', files);
      } catch (error) {
        await refund(order.id, userId);
        throw error;
      }

      return say(`Order #${order.id} placed for **${price}** coins. Staff will take it from here.`);
    }

    if (command === 'claim') {
      if (!leadsAnArmy(userId) && !isHeadOfficer(message.member)) {
        return say('Only army leaders can claim event coins.');
      }
      const members = [...message.mentions.users.values()].filter(user => !user.bot).map(user => user.id);
      const event = /^<@/.test(args[0] || '') ? '' : (args[0] || '').trim();
      const files = [...message.attachments.values()].map(file => file.url);

      if (!event || !members.length || !files.length || event.length > 100) {
        return say('Attach a screenshot as proof and type `!claim "Event Name" @member1 @member2`.');
      }

      const key = `${today()}:${event.toLowerCase()}`;
      const [claim] = await sql`
        INSERT INTO event_claims (submitted_by, event, event_key, members)
        VALUES (${userId}, ${event}, ${key}, ${JSON.stringify(members)}::jsonb)
        RETURNING id
      `;
      await sendForCheck(message,
        `📸 **Claim #${claim.id}**: ${event}, sent by <@${userId}>\n${EVENT_COINS} coins each for ` +
        members.map(id => `<@${id}>`).join(' '),
        'claim', claim.id, 'Approve', 'Reject', files);
      return say(`Claim #${claim.id} is waiting for a staff check.`);
    }

    if (command === 'halloffame') {
      const rows = await sql`
        SELECT details FROM shop_orders WHERE item = 'halloffame' AND status = 'done' ORDER BY id LIMIT 50
      `;
      const entries = await sql`SELECT name, role FROM hof_entries ORDER BY id LIMIT 50`;
      const lines = [
        ...entries.map(row => `⭐ ${row.name}, ${row.role}`),
        ...rows.map(row => `⭐ ${row.details}`)
      ];
      return say(lines.length
        ? `🏛️ **Hall of Fame**\n${lines.join('\n')}`
        : 'The Hall of Fame is empty.');
    }
  }

  function refund(orderId, reviewer) {
    return sql`
      WITH refunded AS (
        UPDATE shop_orders SET status = 'refunded', reviewed_by = ${reviewer}
        WHERE id = ${orderId} AND status = 'pending'
        RETURNING user_id, price
      ), paid AS (
        INSERT INTO coin_balances (user_id, coins) SELECT user_id, price FROM refunded
        ON CONFLICT (user_id) DO UPDATE SET coins = coin_balances.coins + EXCLUDED.coins
      )
      SELECT user_id FROM refunded
    `;
  }

  async function review(interaction) {
    const [, kind, answer, id] = interaction.customId.match(/^(shop|claim)_(ok|no):(\d+)$/);
    const refuse = content => interaction.reply({ content, ephemeral: true });
    const me = interaction.user.id;
    if (!isStaff(interaction.member)) return refuse('Only staff can do that.');
    await ensureTables();
    let result;

    if (kind === 'shop') {
      const [order] = await sql`SELECT * FROM shop_orders WHERE id = ${id} AND status = 'pending'`;
      if (!order) return refuse('That order was already handled.');
      if (order.user_id === me) return refuse('Another staff member has to handle your own order.');
      if (ITEMS[order.item]?.headOnly && !isHeadOfficer(interaction.member)) {
        return refuse('Only a Head Officer can handle this one.');
      }

      const done = answer === 'ok'
        ? await sql`UPDATE shop_orders SET status = 'done', reviewed_by = ${me}
                    WHERE id = ${id} AND status = 'pending' RETURNING id`
        : await refund(id, me);
      if (!done.length) return refuse('That order was already handled.');
      result = answer === 'ok' ? `✅ Order #${id} is done.` : `↩️ Order #${id} was refunded.`;
    } else {
      const [claim] = await sql`SELECT * FROM event_claims WHERE id = ${id} AND status = 'pending'`;
      if (!claim) return refuse('That claim was already handled.');
      if (claim.submitted_by === me || claim.members.includes(me)) {
        return refuse('A staff member who is not part of this claim has to check it.');
      }

      const done = await sql`
        UPDATE event_claims SET status = ${answer === 'ok' ? 'approved' : 'rejected'}, reviewed_by = ${me}
        WHERE id = ${id} AND status = 'pending' RETURNING id
      `;
      if (!done.length) return refuse('That claim was already handled.');

      let paid = 0;
      if (answer === 'ok') {
        for (const member of claim.members) {
          const rows = await sql`
            WITH first AS (
              INSERT INTO event_payments (user_id, event_key) VALUES (${member}, ${claim.event_key})
              ON CONFLICT DO NOTHING RETURNING user_id
            )
            INSERT INTO coin_balances (user_id, coins) SELECT user_id, ${EVENT_COINS}::int FROM first
            ON CONFLICT (user_id) DO UPDATE SET coins = coin_balances.coins + EXCLUDED.coins
            RETURNING user_id
          `;
          paid += rows.length;
        }
      }

      result = answer === 'ok'
        ? `✅ Claim #${id} approved: ${paid} member(s) got ${EVENT_COINS} coins.` +
          (paid < claim.members.length ? ' The rest were already paid for this event.' : '')
        : `❌ Claim #${id} was rejected.`;
    }

    await interaction.update({
      content: `${interaction.message.content}\n${result} (${interaction.user.username})`.slice(0, 2000),
      components: [],
      allowedMentions: NO_PINGS
    });
    await logAction(interaction.guild, `${interaction.user.tag}: ${result}`);
  }

  client.on('interactionCreate', async interaction => {
    try {
      if (interaction.isButton() && /^(shop|claim)_(ok|no):\d+$/.test(interaction.customId)) {
        await review(interaction);
      }
    } catch (error) {
      logError('Shop button error', error);
      await interaction.reply({ content: 'Something went wrong. Try again.', ephemeral: true }).catch(() => {});
    }
  });

  return { handle };
}

module.exports = { setupShop, ITEMS };
