// !toptenreport: an army leader sends their events and stats, the bot posts them neatly.
const { EmbedBuilder } = require('discord.js');

const IDLE_MS = 15 * 60 * 1000;
const FIELDS = ['Highest max', 'Battles', 'Events', 'Invasions', 'CPJ', 'CPAB', 'EU', 'AUSIA', 'US', 'TT Pic'];
const FIELD_LINE = /^[-•*\s]*(highest max|battles|events|invasions|cpj|cpab|eu|ausia|us|tt pic)\s*:\s*(.*)$/i;
const MAX_LINE = /^[-•*\s]*max\s*:\s*(.*)$/i;
const LINK = /https?:\/\/[^\s<>]+/i;

const TEMPLATE = [
  '```',
  '[Event name]',
  'Max: ',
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

    if (field) {
      const label = FIELDS.find(name => name.toLowerCase() === field[1].toLowerCase());
      stats[label] = field[2].trim();
      waiting = stats[label] ? '' : label;
      current = null;
    } else if (max) {
      current = { name: pendingName, max: max[1].trim(), image: '' };
      events.push(current);
      pendingName = '';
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
    if (!event.max) problems.push(`${title} needs a max`);
    if (!event.image) problems.push(`${title} needs an image`);
  });
  const missing = FIELDS.filter(name => !stats[name]);
  if (missing.length) problems.push(`Missing: ${missing.join(', ')}`);

  return { events, stats, problems };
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
    .setDescription(`**Max:** ${event.max.slice(0, 100)}`)
    .setImage(event.image.match(LINK)[0]))];
}

function setupTopTenReport({ getArmies, findArmy, isHeadOfficer, logAction, logError }) {
  const open = new Set();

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
        const embeds = buildEmbeds(army, armies[army]?.color || '#3498db', reply.author.username, report);

        for (let i = 0; i < embeds.length; i += 4) {
          await reply.channel.send({ embeds: embeds.slice(i, i + 4) });
        }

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

module.exports = { setupTopTenReport, parseReport, buildEmbeds };
