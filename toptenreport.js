// !toptenreport: an army leader sends their events and stats, the bot scores
// them and a staff member checks the report before the score counts.
const {
  EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle,
  ModalBuilder, TextInputBuilder, TextInputStyle
} = require('discord.js');

const IDLE_MS = 15 * 60 * 1000;
const FIELDS = ['Highest max', 'Battles', 'Events', 'Invasions', 'CPJ', 'CPAB', 'EU', 'AUSIA', 'US', 'TT Pic'];
const FIELD_LINE = /^[-•*\s]*(highest max|battles|events|invasions|cpj|cpab|eu|ausia|us|tt pic)\s*:\s*(.*)$/i;
const MAX_LINE = /^[-•*\s]*max\s*:\s*(.*)$/i;
const TYPE_LINE = /^[-•*\s]*type\s*:\s*(.*)$/i;
const WON_LINE = /^[-•*\s]*won\s*:\s*(.*)$/i;
const LINK = /https?:\/\/[^\s<>]+/i;

const TEMPLATE = [
  '```',
  '[Event name]',
  'Max: ',
  'Type: event / invasion / war',
  'Won: yes / no (invasions and wars)',
  'Link to image (or attach it)',
  '(repeat for each event)',
  '',
  '- Highest max: ',
  '- Battles: ',
  '- Events: ',
  '- Invasions: ',
  '',
  '- CPJ: ',
  '- CPAB: ',
  '- EU: ',
  '- AUSIA: ',
  '- US: ',
  '- TT Pic: ',
  '```'
].join('\n');

// Reads the report text. Attached images appear as links on their own lines.
function parseReport(text) {
  const events = [];
  const stats = {};
  let pendingName = '';
  let current = null;
  let waiting = '';

  for (const raw of text.split('\n')) {
    const line = raw.trim();
    if (!line) continue;

    const link = line.match(LINK)?.[0];
    const field = line.match(FIELD_LINE);
    const max = line.match(MAX_LINE);
    const type = line.match(TYPE_LINE);
    const won = line.match(WON_LINE);

    if (field) {
      const label = FIELDS.find(name => name.toLowerCase() === field[1].toLowerCase());
      stats[label] = field[2].trim();
      waiting = stats[label] ? '' : label;
      current = null;
    } else if (max) {
      current = { name: pendingName, max: max[1].trim(), image: '' };
      events.push(current);
      pendingName = '';
    } else if ((type || won) && current) {
      if (type) current.type = type[1].trim().toLowerCase();
      if (won) current.won = /^(yes|y|won|true)\b/i.test(won[1].trim());
    } else if (link) {
      if (waiting === 'TT Pic') {
        stats['TT Pic'] = link;
        waiting = '';
      } else if (current && !current.image) {
        current.image = link;
      }
    } else if (!/^\(repeat/i.test(line)) {
      pendingName = line.replace(/^[-•*\s]+/, '').replace(/^\[(.*)\]$/, '$1');
    }
  }

  const problems = [];
  events.forEach((event, index) => {
    const title = event.name || `Event ${index + 1}`;
    if (!event.name) problems.push(`${title} needs a name`);
    if (!/^\d{1,4}$/.test(event.max)) problems.push(`${title} needs a max that is a number`);
    if (!['event', 'invasion', 'war'].includes(event.type)) {
      problems.push(`${title} needs "Type: event", "invasion" or "war"`);
    } else if (event.type !== 'event' && event.won === undefined) {
      problems.push(`${title} needs "Won: yes" or "Won: no"`);
    }
    if (!event.image) problems.push(`${title} needs an image`);
  });
  const missing = FIELDS.filter(name => !stats[name]);
  if (missing.length) problems.push(`Missing: ${missing.join(', ')}`);

  return { events, stats, problems };
}

// 10 points for every 10 players, plus 10 for a won invasion or war battle.
function eventPoints(event) {
  const players = Math.floor(Number(event.max) / 10) * 10;
  const bonus = event.type !== 'event' && event.won ? 10 : 0;
  return players + bonus;
}

// A single cheater is banned by staff. Two or more cost 50 points each.
function penalty(cheaters) {
  return cheaters > 1 ? cheaters * 50 : 0;
}

function totalPoints(events, cheaters = 0) {
  return events.reduce((sum, event) => sum + eventPoints(event), 0) - penalty(cheaters);
}

function buildEmbeds(army, color, author, { events, stats }) {
  const summary = new EmbedBuilder()
    .setColor(color)
    .setTitle(`📋 Top Ten Report: ${army}`.slice(0, 256))
    .setDescription(
      FIELDS.filter(name => name !== 'TT Pic')
        .map(name => `**${name}:** ${stats[name].slice(0, 100)}`)
        .join('\n')
    )
    .setFooter({ text: `Submitted by ${author}` })
    .setTimestamp();

  const picture = stats['TT Pic'].match(LINK)?.[0];
  if (picture) summary.setImage(picture);

  return [summary, ...events.map(event => new EmbedBuilder()
    .setColor(color)
    .setTitle(event.name.slice(0, 256))
    .setDescription(
      `**Max:** ${event.max}\n**Type:** ${event.type}` +
      (event.type === 'event' ? '' : `\n**Won:** ${event.won ? 'Yes' : 'No'}`) +
      `\n**Points:** ${eventPoints(event)}`
    )
    .setImage(event.image.match(LINK)[0]))];
}

function setupTopTenReport({
  client, sql, getArmies, findArmy, isHeadOfficer, isStaff, addScore, reviewChannelId, logAction, logError
}) {
  const open = new Set();
  let tableReady;

  function ensureTable() {
    tableReady = tableReady || sql`
      CREATE TABLE IF NOT EXISTS top_ten_reports (
        id BIGSERIAL PRIMARY KEY,
        army TEXT NOT NULL,
        submitted_by TEXT NOT NULL,
        channel_id TEXT NOT NULL,
        events JSONB NOT NULL,
        stats JSONB NOT NULL,
        status TEXT NOT NULL DEFAULT 'pending',
        cheaters INTEGER NOT NULL DEFAULT 0,
        points INTEGER NOT NULL,
        reviewed_by TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `.catch(error => { tableReady = null; throw error; });
    return tableReady;
  }

  // Posts the report with its score for a staff member to check.
  async function sendForReview(message, reply, army, report) {
    await ensureTable();
    const points = totalPoints(report.events);
    const [saved] = await sql`
      INSERT INTO top_ten_reports (army, submitted_by, channel_id, events, stats, points)
      VALUES (${army}, ${message.author.id}, ${reply.channel.id},
              ${JSON.stringify(report.events)}::jsonb, ${JSON.stringify(report.stats)}::jsonb, ${points})
      RETURNING id
    `;

    const channel = reviewChannelId
      ? await client.channels.fetch(reviewChannelId).catch(() => null) || reply.channel
      : reply.channel;
    const embeds = buildEmbeds(army, getArmies()[army]?.color || '#3498db', reply.author.username, report);

    for (let i = 0; i < embeds.length; i += 4) {
      await channel.send({ embeds: embeds.slice(i, i + 4) });
    }

    await channel.send({
      content: `🔎 **Report #${saved.id} for ${army}** needs a staff check.\nCalculated score: **${points} points**`,
      allowedMentions: { parse: [] },
      components: [new ActionRowBuilder().addComponents(
        new ButtonBuilder().setCustomId(`tt_ok:${saved.id}`).setLabel('Approve').setStyle(ButtonStyle.Success),
        new ButtonBuilder().setCustomId(`tt_no:${saved.id}`).setLabel('Reject').setStyle(ButtonStyle.Danger)
      )]
    });

    await reply.reply(`Report #${saved.id} is in. Calculated score: **${points} points**, waiting for a staff check.`);
  }

  async function review(interaction) {
    const [action, id] = interaction.customId.split(':');

    if (!isStaff(interaction.member)) {
      return interaction.reply({ content: 'Only staff can check reports.', ephemeral: true });
    }

    await ensureTable();
    const [report] = await sql`SELECT * FROM top_ten_reports WHERE id = ${id}`;

    if (!report || report.status !== 'pending') {
      return interaction.reply({ content: 'That report has already been checked.', ephemeral: true });
    }
    if (report.submitted_by === interaction.user.id) {
      return interaction.reply({ content: 'Another staff member has to check your own report.', ephemeral: true });
    }

    // Approve asks for the number of cheaters first.
    if (action === 'tt_ok') {
      return interaction.showModal(new ModalBuilder()
        .setCustomId(`tt_modal:${id}`)
        .setTitle(`Approve report #${id}`)
        .addComponents(new ActionRowBuilder().addComponents(
          new TextInputBuilder()
            .setCustomId('cheaters')
            .setLabel('How many cheaters were caught?')
            .setStyle(TextInputStyle.Short)
            .setValue('0')
            .setMaxLength(3)
            .setRequired(true)
        )));
    }

    const approved = action === 'tt_modal';
    const typed = approved ? interaction.fields.getTextInputValue('cheaters').trim() : '0';

    if (!/^\d{1,3}$/.test(typed)) {
      return interaction.reply({ content: 'Enter the number of cheaters, such as 0 or 3.', ephemeral: true });
    }

    const cheaters = Number(typed);
    const points = totalPoints(report.events, cheaters);
    const done = await sql`
      UPDATE top_ten_reports
      SET status = ${approved ? 'approved' : 'rejected'}, cheaters = ${cheaters},
          points = ${points}, reviewed_by = ${interaction.user.id}
      WHERE id = ${id} AND status = 'pending'
      RETURNING id
    `;

    if (!done.length) {
      return interaction.reply({ content: 'That report has already been checked.', ephemeral: true });
    }

    let result = approved
      ? `✅ **Report #${id} for ${report.army} approved:** **${points} points**`
      : `❌ **Report #${id} for ${report.army} was rejected.** Fix it and run \`!toptenreport\` again.`;

    // Approved scores count toward !top10 and the Rankings page.
    if (approved) {
      result += await addScore(report.army, points)
        ? '\nAdded to the army rankings.'
        : '\nNot added to the rankings: that army is no longer registered.';
    }

    if (cheaters > 1) result += `\n${cheaters} cheaters: -${penalty(cheaters)} points.`;
    if (cheaters === 1) result += '\n1 cheater: no points off. Staff need to ban that player.';

    await interaction.update({
      content: `${result}\nChecked by ${interaction.user.username}.`,
      components: [],
      allowedMentions: { parse: [] }
    });

    if (report.channel_id !== interaction.channelId) {
      const channel = await client.channels.fetch(report.channel_id).catch(() => null);
      await channel?.send({ content: result, allowedMentions: { parse: [] } }).catch(() => {});
    }

    await logAction(interaction.guild, `${interaction.user.tag} ${approved ? 'approved' : 'rejected'} top ten report #${id} for ${report.army}.`);
  }

  client.on('interactionCreate', async interaction => {
    try {
      const ours = (interaction.isButton() && /^tt_(ok|no):\d+$/.test(interaction.customId)) ||
        (interaction.isModalSubmit() && /^tt_modal:\d+$/.test(interaction.customId));
      if (ours) await review(interaction);
    } catch (error) {
      logError('Top ten review error', error);
      await interaction.reply({ content: 'Something went wrong. Try again.', ephemeral: true }).catch(() => {});
    }
  });

  async function handle(message, args) {
    const armies = getArmies();
    const leads = name => armies[name].leaderId === message.author.id ||
      armies[name].leaders.includes(message.author.id);
    const mine = Object.keys(armies).filter(name => name !== '_system' && leads(name));

    let army = args.length ? findArmy(args.join(' ')) : mine.length === 1 ? mine[0] : null;

    if (!army) {
      return message.reply('Use `!toptenreport "Army Name"`.');
    }

    if (!leads(army) && !isHeadOfficer(message.member)) {
      return message.reply('Only that army\'s leader or a Head Officer can send its report.');
    }

    const key = `${message.channel.id}:${message.author.id}`;
    if (open.has(key)) {
      return message.reply('I am already waiting for your report. Send it here, or type `cancel`.');
    }

    await message.reply(
      `Send the report for **${army}** in this channel, in this format:\n${TEMPLATE}\n` +
      'You can split it into several messages. End with **TT Pic**. Type `cancel` to stop.'
    );

    open.add(key);
    const parts = [];
    const collector = message.channel.createMessageCollector({
      filter: reply => reply.author.id === message.author.id,
      idle: IDLE_MS
    });

    collector.on('collect', async reply => {
      try {
        const text = reply.content.trim();

        if (/^cancel$/i.test(text)) {
          collector.stop('cancel');
          return await reply.reply('Report cancelled.');
        }

        // Other commands are not part of the report.
        if (text.startsWith('!')) return;

        parts.push([text, ...reply.attachments.map(file => file.url)].join('\n'));
        const report = parseReport(parts.join('\n'));

        // The TT Pic line marks the end.
        if (!report.stats['TT Pic']) return;

        if (report.problems.length) {
          collector.stop('problems');
          return await reply.reply(
            `Please fix these and run \`!toptenreport\` again:\n• ${report.problems.join('\n• ')}`.slice(0, 1900)
          );
        }

        collector.stop('done');
        await sendForReview(message, reply, army, report);
        await logAction(message.guild, `${message.author.tag} sent a top ten report for ${army}.`);
      } catch (error) {
        logError('Top ten report error', error);
        reply.reply('I could not post the report. Try again.').catch(() => {});
      }
    });

    collector.on('end', (_items, reason) => {
      open.delete(key);
      if (reason === 'idle') {
        message.reply('The report timed out. Run `!toptenreport` again.').catch(() => {});
      }
    });
  }

  return { handle };
}

module.exports = { setupTopTenReport, parseReport, buildEmbeds, totalPoints };
