// War Coins: daily, shop, war betting, blackjack, poker and loans. Stored in Neon.
const {
  EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle,
  StringSelectMenuBuilder, ComponentType
} = require('discord.js');
const cards = require('./cards');

const START = 100, DAILY = 50, MAX_BET = 200, MAX_LOAN = 500;
const LOAN_DAYS = 7, SEVERE_DAYS = 30, SEVERE_OWED = 300, WARN_WAIT_DAYS = 3;
const DAY = 86400000;
const BANKER_ID = process.env.BANKER_ID || '';
const SHOP = { gold: ['Gold Penguin', 500], vip: ['War VIP', 1000] };

const COMMANDS = ['balance', 'daily', 'shop', 'buy', 'reward', 'openwar', 'closewar', 'winner', 'bet',
  'blackjack', 'poker', 'loan', 'repay', 'loanwarn', 'loanban', 'forgive'];

// A message that is safe to show the player.
class Oops extends Error {}
const fail = text => { throw new Oops(text); };

const playing = new Set();

function createEconomy({ sql, client, isStaff, isHeadOfficer, logAction, logError }) {
  async function setup() {
    await sql`CREATE TABLE IF NOT EXISTS eco_users (
      id TEXT PRIMARY KEY, coins INTEGER NOT NULL CHECK (coins >= 0), daily BIGINT NOT NULL DEFAULT 0)`;
    await sql`CREATE TABLE IF NOT EXISTS eco_loans (
      id SERIAL PRIMARY KEY, user_id TEXT NOT NULL, amount INTEGER NOT NULL, owed INTEGER NOT NULL,
      status TEXT NOT NULL, due BIGINT NOT NULL DEFAULT 0, channel_id TEXT,
      reminded BOOLEAN NOT NULL DEFAULT FALSE, flagged BOOLEAN NOT NULL DEFAULT FALSE, warned BIGINT)`;
    await sql`CREATE UNIQUE INDEX IF NOT EXISTS eco_one_loan ON eco_loans (user_id)
      WHERE status IN ('pending', 'active')`;
    await sql`CREATE TABLE IF NOT EXISTS eco_holds (id SERIAL PRIMARY KEY, user_id TEXT NOT NULL, amount INTEGER NOT NULL)`;
    await sql`CREATE TABLE IF NOT EXISTS eco_wars (id SERIAL PRIMARY KEY, a TEXT, b TEXT, status TEXT NOT NULL)`;
    await sql`CREATE TABLE IF NOT EXISTS eco_bets (
      war_id INTEGER, user_id TEXT, side INTEGER, amount INTEGER NOT NULL, PRIMARY KEY (war_id, user_id))`;
    // Card games do not survive a restart, so give those stakes back.
    await sql`WITH gone AS (DELETE FROM eco_holds RETURNING user_id, amount),
      back AS (SELECT user_id, SUM(amount)::int AS amount FROM gone GROUP BY user_id)
      UPDATE eco_users u SET coins = u.coins + back.amount FROM back WHERE u.id = back.user_id`;
  }

  /* ---- coins ---- */
  const ensure = id => sql`INSERT INTO eco_users (id, coins) VALUES (${id}, ${START}) ON CONFLICT DO NOTHING`;
  async function balance(id) {
    await ensure(id);
    return (await sql`SELECT coins FROM eco_users WHERE id = ${id}`)[0].coins;
  }
  async function add(id, amount) {
    await ensure(id);
    await sql`UPDATE eco_users SET coins = coins + ${amount} WHERE id = ${id}`;
  }
  async function take(id, amount) {
    if (!(amount > 0)) fail('Amount must be above 0.');
    await ensure(id);
    const rows = await sql`UPDATE eco_users SET coins = coins - ${amount}
      WHERE id = ${id} AND coins >= ${amount} RETURNING coins`;
    if (!rows.length) fail("You don't have enough War Coins.");
  }

  /* ---- loans ---- */
  async function openLoan(id) {
    return (await sql`SELECT * FROM eco_loans WHERE user_id = ${id} AND status IN ('pending', 'active')`)[0];
  }
  const overdue = loan => loan?.status === 'active' && Date.now() > Number(loan.due);
  const severe = loan => loan?.status === 'active' && loan.owed >= SEVERE_OWED
    && Date.now() - Number(loan.due) >= SEVERE_DAYS * DAY;
  const bannable = loan => severe(loan) && loan.warned
    && Date.now() - Number(loan.warned) >= WARN_WAIT_DAYS * DAY;

  async function checkBet(id, total) {
    if (overdue(await openLoan(id))) fail('You have an overdue loan. Use `!repay` to unlock betting.');
    if (!(total > 0 && total <= MAX_BET)) fail(`Bets must be 1 to ${MAX_BET}.`);
  }

  // Stakes for card games are held until the game is settled.
  async function hold(id, amount) {
    await checkBet(id, amount);
    await take(id, amount);
    return (await sql`INSERT INTO eco_holds (user_id, amount) VALUES (${id}, ${amount}) RETURNING id`)[0].id;
  }
  async function settle(holdId, payout) {
    const rows = await sql`DELETE FROM eco_holds WHERE id = ${holdId} RETURNING user_id`;
    if (rows.length && payout) await add(rows[0].user_id, payout);
  }

  /* ---- blackjack ---- */
  async function blackjack(message, bet) {
    const id = message.author.id;
    if (playing.has(id)) fail('Finish your current game first.');
    playing.add(id);
    let holdId;
    try { holdId = await hold(id, bet); } catch (error) { playing.delete(id); throw error; }

    const deck = cards.newDeck();
    const player = [deck.pop(), deck.pop()], dealer = [deck.pop(), deck.pop()];
    const text = result => `**${message.author.username}** bet ${bet}\n`
      + `You: ${cards.show(player)} (${cards.total(player)})\n`
      + `Dealer: ${result ? `${cards.show(dealer)} (${cards.total(dealer)})\n${result}` : `${cards.show(dealer.slice(0, 1))} \`??\``}`;

    let done = false;
    async function finish() {
      done = true;
      const natural = player.length === 2 && cards.total(player) === 21;
      if (!natural && cards.total(player) <= 21) while (cards.total(dealer) < 17) dealer.push(deck.pop());
      const payout = cards.blackjackPayout(player, dealer, bet);
      playing.delete(id);
      await settle(holdId, payout);
      return text(`**${payout > bet ? 'You win' : payout ? 'Push' : 'You lose'}**: ${payout} back`);
    }

    if (cards.total(player) === 21) return message.reply(await finish());

    const row = new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId('hit').setLabel('Hit').setStyle(ButtonStyle.Primary),
      new ButtonBuilder().setCustomId('stand').setLabel('Stand').setStyle(ButtonStyle.Secondary));
    const sent = await message.reply({ content: text(), components: [row] });
    const collector = sent.createMessageComponentCollector({ time: 60000 });

    collector.on('collect', async i => {
      try {
        if (i.user.id !== id || done) return await i.reply({ content: "That isn't your active game.", ephemeral: true });
        await i.deferUpdate();
        if (done) return;
        if (i.customId === 'hit') player.push(deck.pop());
        if (i.customId === 'stand' || cards.total(player) >= 21) {
          await i.editReply({ content: await finish(), components: [] });
          collector.stop();
        } else {
          await i.editReply({ content: text(), components: [row] });
        }
      } catch (error) { logError('Blackjack error', error); }
    });
    collector.on('end', async () => {
      if (done) return;
      try { await sent.edit({ content: await finish(), components: [] }); }
      catch (error) { logError('Blackjack timeout error', error); }
    });
  }

  /* ---- poker: five-card draw, winner takes the pot ---- */
  async function poker(message, buyIn) {
    const host = message.author.id;
    const seats = new Map([[host, await hold(host, buyIn)]]);
    const hands = new Map(), swapped = new Set(), joining = new Set();
    let deck, started = false, closed = false;

    const row = new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId('join').setLabel('Join').setStyle(ButtonStyle.Success),
      new ButtonBuilder().setCustomId('deal').setLabel('Deal (host)').setStyle(ButtonStyle.Primary),
      new ButtonBuilder().setCustomId('hand').setLabel('My hand').setStyle(ButtonStyle.Secondary));
    const sent = await message.reply({ content: `🃏 Poker table, buy-in **${buyIn}** (2 to 6 players)`, components: [row] });
    const collector = sent.createMessageComponentCollector({ time: 300000 });
    const whisper = (i, content) => i.reply({ content, ephemeral: true });

    async function showdown() {
      closed = true;
      collector.stop();
      const best = [...hands.values()].map(cards.score).sort(cards.compare).pop();
      const winners = [...hands].filter(([, h]) => cards.compare(cards.score(h), best) === 0).map(([u]) => u);
      const share = Math.floor(buyIn * seats.size / winners.length);
      for (const [user, holdId] of seats) await settle(holdId, winners.includes(user) ? share : 0);
      const lines = [...hands].map(([u, h]) => `<@${u}>: ${cards.show(h)} ${cards.NAMES[cards.score(h)[0]]}`);
      lines.push(`🏆 ${winners.map(u => `<@${u}>`).join(', ')} won ${share} each`);
      await message.channel.send(lines.join('\n'));
    }

    async function offerSwap(i, user) {
      const hand = hands.get(user);
      if (swapped.has(user)) return whisper(i, cards.show(hand));
      const menu = new StringSelectMenuBuilder().setCustomId('swap').setPlaceholder('Swap up to 3 cards')
        .setMinValues(0).setMaxValues(3)
        .addOptions(hand.map((c, n) => ({ label: cards.face(c), value: String(n) })));
      const reply = await i.reply({
        content: cards.show(hand), ephemeral: true, fetchReply: true,
        components: [new ActionRowBuilder().addComponents(menu)]
      });
      const pick = await reply.awaitMessageComponent({ time: 45000 }).catch(() => null);
      if (!pick) return;
      if (closed || swapped.has(user)) return pick.update({ content: 'Too late, or already swapped.', components: [] });
      swapped.add(user);
      for (const n of pick.values) hand[Number(n)] = deck.pop();
      await pick.update({ content: `Final hand: ${cards.show(hand)}`, components: [] });
    }

    collector.on('collect', async i => {
      try {
        const user = i.user.id;
        if (i.customId === 'join') {
          if (started || seats.has(user) || joining.has(user) || seats.size + joining.size >= 6) {
            return await whisper(i, "You can't join this table.");
          }
          joining.add(user);
          try {
            const holdId = await hold(user, buyIn);
            if (started) { await settle(holdId, buyIn); return await whisper(i, 'Cards were already dealt.'); }
            seats.set(user, holdId);
          } finally { joining.delete(user); }
          return await i.reply(`<@${user}> joined. Players: ${seats.size}`);
        }
        if (i.customId === 'deal') {
          if (user !== host || started || seats.size < 2) return await whisper(i, 'Only the host can deal, with 2+ players.');
          started = true;
          deck = cards.newDeck();
          for (const u of seats.keys()) hands.set(u, deck.splice(-5));
          setTimeout(() => showdown().catch(e => logError('Poker error', e)), 45000);
          return await i.reply('Dealt! Press **My hand** within 45 seconds to look and swap.');
        }
        if (!hands.has(user) || closed) return await whisper(i, 'No hand to show.');
        await offerSwap(i, user);
      } catch (error) {
        if (error instanceof Oops) return whisper(i, error.message).catch(() => {});
        logError('Poker error', error);
      }
    });
    collector.on('end', async () => {
      if (started) return;
      started = closed = true;
      try {
        for (const holdId of seats.values()) await settle(holdId, buyIn);
        await sent.edit({ content: 'Table closed. Buy-ins refunded.', components: [] });
      } catch (error) { logError('Poker refund error', error); }
    });
  }

  /* ---- commands ---- */
  const number = value => /^\d+$/.test(value || '') ? Number(value) : fail('Check the command format in `!help`.');
  const staffOnly = member => { if (!isStaff(member)) fail('Only staff can do that.'); };
  const officerOnly = member => { if (!isHeadOfficer(member)) fail('Only Head Officers can do that.'); };
  const target = message => message.mentions.members.first() || fail('Mention a member.');

  const handlers = {
    async balance(message) {
      await message.reply(`💰 You have **${await balance(message.author.id)}** War Coins.`);
    },
    async daily(message) {
      const id = message.author.id, now = Date.now();
      await ensure(id);
      const rows = await sql`UPDATE eco_users SET coins = coins + ${DAILY}, daily = ${now}
        WHERE id = ${id} AND daily <= ${now - DAY} RETURNING coins`;
      if (!rows.length) {
        const [user] = await sql`SELECT daily FROM eco_users WHERE id = ${id}`;
        fail(`Come back <t:${Math.floor((Number(user.daily) + DAY) / 1000)}:R>.`);
      }
      await message.reply(`You got **${DAILY}** War Coins.`);
    },
    async reward(message, args) {
      staffOnly(message.member);
      const member = target(message), coins = number(args[1]);
      if (member.id === message.author.id || !coins || coins > 1000) fail('Reward someone else, 1 to 1000 coins.');
      await add(member.id, coins);
      await message.reply(`<@${member.id}> earned **${coins}** War Coins.`);
      await logAction(message.guild, `${message.author.tag} rewarded ${member.user.tag} ${coins} War Coins.`);
    },
    async shop(message) {
      await message.reply(Object.entries(SHOP).map(([k, [role, price]]) => `\`!buy ${k}\`: ${role}, ${price} coins`).join('\n'));
    },
    async buy(message, args) {
      const id = message.author.id;
      if (overdue(await openLoan(id))) fail('The shop is locked until your loan is paid.');
      const item = SHOP[(args[0] || '').toLowerCase()] || fail('No such item. See `!shop`.');
      const [name, price] = item;
      const role = message.guild.roles.cache.find(r => r.name === name) || fail(`Staff need to create the \`${name}\` role first.`);
      if (message.member.roles.cache.has(role.id)) fail('You already own that.');
      await take(id, price);
      try { await message.member.roles.add(role); }
      catch { await add(id, price); fail("I couldn't give that role, so you were refunded."); }
      await message.reply(`You bought **${name}**.`);
    },
    async openwar(message, args, rawArgs) {
      staffOnly(message.member);
      const [a, b, extra] = rawArgs.split('|').map(p => p.trim().slice(0, 80));
      if (!a || !b || extra !== undefined) fail('Use `!openwar Army A | Army B`.');
      const [war] = await sql`INSERT INTO eco_wars (a, b, status) VALUES (${a}, ${b}, 'open') RETURNING id`;
      await message.channel.send({
        content: `⚔️ Betting war #${war.id}: **1** ${a} vs **2** ${b}\n\`!bet ${war.id} <1|2> <amount>\``,
        allowedMentions: { parse: [] }
      });
    },
    async bet(message, args) {
      const [war, side, amount] = args.slice(0, 3).map(number);
      const id = message.author.id;
      if (side !== 1 && side !== 2) fail('Pick side 1 or 2.');
      const [old] = await sql`SELECT side, amount FROM eco_bets WHERE war_id = ${war} AND user_id = ${id}`;
      if (old && old.side !== side) fail('You already bet on the other army.');
      await checkBet(id, amount + (old?.amount || 0));
      if (!amount) fail('Amount must be above 0.');
      await take(id, amount);
      const rows = await sql`INSERT INTO eco_bets (war_id, user_id, side, amount)
        SELECT ${war}, ${id}, ${side}, ${amount} WHERE EXISTS
          (SELECT 1 FROM eco_wars WHERE id = ${war} AND status = 'open')
        ON CONFLICT (war_id, user_id) DO UPDATE SET amount = eco_bets.amount + EXCLUDED.amount
          WHERE eco_bets.side = EXCLUDED.side AND eco_bets.amount + EXCLUDED.amount <= ${MAX_BET}
        RETURNING amount`;
      if (!rows.length) { await add(id, amount); fail("Betting isn't open for that war, or that bet is over the limit."); }
      await message.reply('Bet placed.');
    },
    async closewar(message, args) {
      staffOnly(message.member);
      const war = number(args[0]);
      const rows = await sql`UPDATE eco_wars SET status = 'closed' WHERE id = ${war} AND status = 'open' RETURNING id`;
      if (!rows.length) fail("That war isn't open.");
      await message.reply(`Betting closed for war #${war}.`);
    },
    async winner(message, args) {
      staffOnly(message.member);
      const war = number(args[0]), side = number(args[1]);
      if (side !== 1 && side !== 2) fail('Winner must be 1 or 2.');
      const done = await sql`UPDATE eco_wars SET status = 'done' WHERE id = ${war} AND status <> 'done' RETURNING id`;
      if (!done.length) fail('That war is unknown or already paid out.');
      const bets = await sql`SELECT user_id, side, amount FROM eco_bets WHERE war_id = ${war}`;
      const pot = bets.reduce((n, b) => n + b.amount, 0);
      const winners = bets.filter(b => b.side === side);
      const staked = winners.reduce((n, b) => n + b.amount, 0);
      const lines = [];
      for (const b of staked ? winners : bets) {
        const coins = staked ? Math.floor(pot * b.amount / staked) : b.amount;
        await add(b.user_id, coins);
        lines.push(`<@${b.user_id}>: ${coins}`);
      }
      await message.channel.send(`🏆 Betting war #${war} paid out.\n${lines.join('\n').slice(0, 1800) || 'No bets.'}`);
    },
    blackjack: (message, args) => blackjack(message, number(args[0])),
    poker: (message, args) => poker(message, number(args[0])),
    async loan(message, args) {
      if (!BANKER_ID) fail('Loans are not set up yet. Staff need to set `BANKER_ID`.');
      const id = message.author.id, amount = number(args[0]);
      if (!(amount > 0 && amount <= MAX_LOAN)) fail(`Loans must be 1 to ${MAX_LOAN}.`);
      const [row] = await sql`INSERT INTO eco_loans (user_id, amount, owed, status, channel_id)
        VALUES (${id}, ${amount}, ${amount}, 'pending', ${message.channel.id})
        ON CONFLICT DO NOTHING RETURNING id`;
      if (!row) fail('You already have a loan or a request waiting.');
      await message.channel.send({
        content: `<@${BANKER_ID}>: <@${id}> asks for **${amount}** coins.\nTerms: repay in ${LOAN_DAYS} days `
          + 'or games, bets and shop lock. Severe debt can lead to a server ban after staff review. See `!help` > Loans.',
        components: [new ActionRowBuilder().addComponents(
          new ButtonBuilder().setCustomId(`eco_yes_${row.id}`).setLabel('Approve').setStyle(ButtonStyle.Success),
          new ButtonBuilder().setCustomId(`eco_no_${row.id}`).setLabel('Deny').setStyle(ButtonStyle.Danger))]
      });
    },
    async repay(message, args) {
      const id = message.author.id;
      const loan = await openLoan(id);
      if (loan?.status !== 'active') fail('You have no loan to repay.');
      const amount = Math.min(number(args[0]), loan.owed);
      await take(id, amount);
      const rows = await sql`UPDATE eco_loans SET owed = owed - ${amount},
        status = CASE WHEN owed - ${amount} = 0 THEN 'paid' ELSE status END
        WHERE id = ${loan.id} AND status = 'active' AND owed >= ${amount} RETURNING owed`;
      if (!rows.length) { await add(id, amount); fail('Your loan changed. Try again.'); }
      await message.reply(`Paid ${amount}. ${rows[0].owed ? `${rows[0].owed} still owed.` : 'Loan cleared!'}`);
    },
    async loanwarn(message) {
      staffOnly(message.member);
      const member = target(message);
      const loan = await openLoan(member.id);
      if (!severe(loan)) fail("That player isn't in severe debt.");
      await message.channel.send(`⚠️ <@${member.id}>: your debt is severe. Repay within ${WARN_WAIT_DAYS} days `
        + 'or talk to staff to appeal, or you may be banned.');
      await sql`UPDATE eco_loans SET warned = COALESCE(warned, ${Date.now()}) WHERE id = ${loan.id}`;
    },
    async loanban(message) {
      officerOnly(message.member);
      const member = target(message);
      if (!bannable(await openLoan(member.id))) {
        fail(`Needs severe debt and a \`!loanwarn\` at least ${WARN_WAIT_DAYS} days old.`);
      }
      if (!member.bannable || isStaff(member)) fail("I can't ban that member.");
      const sent = await message.reply({
        content: `Ban <@${member.id}> for unpaid debt?`,
        components: [new ActionRowBuilder().addComponents(
          new ButtonBuilder().setCustomId('ban').setLabel('Confirm ban').setStyle(ButtonStyle.Danger))]
      });
      const press = await sent.awaitMessageComponent({
        time: 30000, componentType: ComponentType.Button, filter: i => i.user.id === message.author.id
      }).catch(() => null);
      if (!press) return sent.edit({ content: 'Ban cancelled.', components: [] });
      if (!bannable(await openLoan(member.id))) return press.update({ content: 'The debt changed. No ban.', components: [] });
      await member.ban({ reason: `Unpaid loan, confirmed by ${message.author.tag}` });
      await press.update({ content: 'Banned.', components: [] });
      await logAction(message.guild, `${message.author.tag} banned ${member.user.tag} for unpaid debt.`);
    },
    async forgive(message) {
      officerOnly(message.member);
      const member = target(message);
      if (member.id === message.author.id) fail('Someone else has to do that.');
      await sql`UPDATE eco_loans SET status = 'forgiven' WHERE user_id = ${member.id} AND status IN ('pending', 'active')`;
      await message.reply(`Loan cleared for <@${member.id}>.`);
    }
  };

  async function handle(message, command, args, rawArgs) {
    try {
      await handlers[command](message, args, rawArgs);
    } catch (error) {
      if (error instanceof Oops) return message.reply(error.message);
      logError(`!${command} error`, error);
      await message.reply('Something went wrong. Try again shortly.').catch(() => {});
    }
  }

  // Loan buttons are handled here so they keep working after a restart.
  client.on('interactionCreate', async i => {
    const match = i.isButton() && /^eco_(yes|no)_(\d+)$/.exec(i.customId);
    if (!match) return;
    try {
      if (i.user.id !== BANKER_ID) return await i.reply({ content: 'Only the banker can do that.', ephemeral: true });
      const approve = match[1] === 'yes', loanId = Number(match[2]);
      const due = Date.now() + LOAN_DAYS * DAY;
      await i.deferUpdate();
      // Marking the loan and paying it out happen in one statement.
      const rows = await sql`WITH decided AS (
          UPDATE eco_loans SET status = ${approve ? 'active' : 'denied'}, due = ${due}
          WHERE id = ${loanId} AND status = 'pending' AND user_id <> ${BANKER_ID}
          RETURNING user_id, amount),
        paid AS (
          INSERT INTO eco_users (id, coins)
          SELECT user_id, ${START} + ${approve ? 1 : 0} * amount FROM decided
          ON CONFLICT (id) DO UPDATE SET coins = eco_users.coins + EXCLUDED.coins - ${START})
        SELECT user_id, amount FROM decided`;
      if (!rows.length) return await i.followUp({ content: "That request can't be decided.", ephemeral: true });
      const { user_id: user, amount } = rows[0];
      await i.editReply({
        content: approve ? `✅ <@${user}> got **${amount}** coins. Due <t:${Math.floor(due / 1000)}:R>.`
          : `❌ Loan for <@${user}> denied.`,
        components: []
      });
    } catch (error) { logError('Loan button error', error); }
  });

  // Hourly: remind borrowers a day ahead and flag severe debt to staff.
  async function reminders(staffChannelId) {
    const loans = await sql`SELECT * FROM eco_loans WHERE status = 'active'`;
    for (const loan of loans) {
      try {
        const left = Number(loan.due) - Date.now();
        if (!loan.reminded && left > 0 && left <= DAY) {
          const channel = await client.channels.fetch(loan.channel_id);
          await channel.send(`⏰ <@${loan.user_id}> you owe ${loan.owed} coins, due <t:${Math.floor(Number(loan.due) / 1000)}:R>.`);
          await sql`UPDATE eco_loans SET reminded = TRUE WHERE id = ${loan.id}`;
        }
        if (!loan.flagged && severe(loan) && staffChannelId) {
          const channel = await client.channels.fetch(staffChannelId);
          await channel.send(`🚩 <@${loan.user_id}> is in severe debt (${loan.owed} coins). Please review.`);
          await sql`UPDATE eco_loans SET flagged = TRUE WHERE id = ${loan.id}`;
        }
      } catch (error) { logError('Loan reminder error', error); }
    }
  }

  return { setup, handle, reminders };
}

module.exports = { createEconomy, COMMANDS };
