// The New Penguin Times: every issue needs a picture AND a written version.
const { EmbedBuilder, AttachmentBuilder } = require('discord.js');

const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
const MAX_TEXT = 20000;

const USAGE = [
  '**How to post a Penguin Times issue**',
  'Attach the image to your message and type:',
  '`!penguintimes Title | Written version`',
  'Too long for one message? Type `!penguintimes Title` and attach the image and a `.txt` file.',
  '',
  '`!penguintimes list` — Show issues with ID numbers',
  '`!penguintimes delete ID` — Delete an issue'
].join('\n');

// Checks the first bytes of the file, so a renamed file cannot pose as a picture.
function imageType(data) {
  const start = data.subarray(0, 12).toString('latin1');
  if (start.startsWith('\x89PNG')) return { type: 'image/png', ext: 'png' };
  if (start.startsWith('\xff\xd8\xff')) return { type: 'image/jpeg', ext: 'jpg' };
  if (start.startsWith('GIF8')) return { type: 'image/gif', ext: 'gif' };
  if (start.startsWith('RIFF') && start.slice(8) === 'WEBP') return { type: 'image/webp', ext: 'webp' };
  return null;
}

function setupPenguinTimes({ app, sql, isEditor, logAction, logError }) {
  let tableReady;

  function ensureTable() {
    tableReady = tableReady || sql`
      CREATE TABLE IF NOT EXISTS penguin_times (
        id BIGSERIAL PRIMARY KEY,
        title TEXT NOT NULL,
        content TEXT NOT NULL,
        image_type TEXT NOT NULL,
        image_data TEXT NOT NULL,
        author TEXT,
        channel_id TEXT,
        message_id TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `.catch(error => { tableReady = null; throw error; });
    return tableReady;
  }

  app.get('/api/penguin-times', async (_req, res) => {
    try {
      await ensureTable();
      const issues = await sql`
        SELECT id, title, content, author, created_at AS "createdAt"
        FROM penguin_times
        ORDER BY id DESC
        LIMIT 20
      `;
      res.json({ success: true, issues });
    } catch (error) {
      logError('Penguin Times API error', error);
      res.status(500).json({ success: false, error: 'Could not load the Penguin Times.' });
    }
  });

  // Pictures are kept in the database because Discord attachment links expire.
  app.get('/api/penguin-times/:id/image', async (req, res) => {
    try {
      if (!/^\d{1,15}$/.test(req.params.id)) return res.sendStatus(404);
      await ensureTable();
      const [issue] = await sql`
        SELECT image_type, image_data FROM penguin_times WHERE id = ${req.params.id}
      `;
      if (!issue) return res.sendStatus(404);
      res.set('Content-Type', issue.image_type);
      res.set('X-Content-Type-Options', 'nosniff');
      res.set('Cache-Control', 'public, max-age=3600');
      res.send(Buffer.from(issue.image_data, 'base64'));
    } catch (error) {
      logError('Penguin Times image error', error);
      res.sendStatus(500);
    }
  });

  async function handle(message, rawArgs) {
    if (!isEditor(message.member)) {
      return message.reply('Only editors can use this command.');
    }

    await ensureTable();
    const text = rawArgs.trim();

    if (/^list$/i.test(text)) {
      const rows = await sql`SELECT id, title FROM penguin_times ORDER BY id DESC LIMIT 10`;
      return message.reply(
        rows.length
          ? rows.map(row => `**#${row.id}** ${String(row.title).slice(0, 100)}`).join('\n')
          : 'There are no issues yet.'
      );
    }

    const remove = text.match(/^delete\s+#?(\d{1,15})$/i);

    if (remove) {
      const [issue] = await sql`
        DELETE FROM penguin_times WHERE id = ${remove[1]}
        RETURNING title, channel_id, message_id
      `;
      if (!issue) return message.reply('I could not find that issue. Use `!penguintimes list`.');

      if (issue.message_id) {
        try {
          const channel = await message.client.channels.fetch(issue.channel_id);
          await (await channel.messages.fetch(issue.message_id)).delete();
        } catch (error) {
          console.error('Could not delete the Penguin Times post:', error.message);
        }
      }

      await logAction(message.guild, `${message.author.tag} deleted Penguin Times #${remove[1]}: ${issue.title}`);
      return message.reply(`Deleted issue #${remove[1]}.`);
    }

    const files = [...message.attachments.values()];
    const picture = files.find(file => /\.(png|jpe?g|gif|webp)$/i.test(file.name));
    const textFile = files.find(file => /\.txt$/i.test(file.name));

    const bar = text.indexOf('|');
    const title = (bar === -1 ? text : text.slice(0, bar)).trim();
    let content = bar === -1 ? '' : text.slice(bar + 1).trim();

    if (textFile && !content) {
      if (textFile.size > MAX_TEXT * 4) return message.reply('That text file is too big.');
      const response = await fetch(textFile.url);
      if (!response.ok) return message.reply('I could not read the text file. Try again.');
      content = (await response.text()).replace(/^\uFEFF/, '').trim();
    }

    const missing = [];
    if (!title) missing.push('a title');
    if (!picture) missing.push('an image');
    if (!content) missing.push('the written version');

    if (missing.length) {
      return message.reply(`Missing ${missing.join(' and ')}.\n\n${USAGE}`);
    }

    if (title.length > 200) return message.reply('The title can be up to 200 characters.');
    if (content.length > MAX_TEXT) return message.reply(`The written version can be up to ${MAX_TEXT} characters.`);
    if (picture.size > MAX_IMAGE_BYTES) return message.reply('The image must be 8 MB or smaller.');

    const download = await fetch(picture.url);
    if (!download.ok) return message.reply('I could not download the image. Try again.');
    const data = Buffer.from(await download.arrayBuffer());
    const kind = imageType(data);
    if (!kind) return message.reply('The image must be a PNG, JPG, GIF or WEBP.');

    const [saved] = await sql`
      INSERT INTO penguin_times (title, content, image_type, image_data, author)
      VALUES (${title}, ${content}, ${kind.type}, ${data.toString('base64')},
              ${message.member?.displayName || message.author.username})
      RETURNING id
    `;

    await logAction(message.guild, `${message.author.tag} published Penguin Times #${saved.id}: ${title}`);

    const name = `penguin-times-${saved.id}.${kind.ext}`;
    const embed = new EmbedBuilder()
      .setColor('#ffda48')
      .setTitle(`🗞️ ${title}`.slice(0, 256))
      .setDescription(
        content.length > 4000
          ? `${content.slice(0, 3900)}…\n\n*Read the full issue on the website.*`
          : content
      )
      .setImage(`attachment://${name}`)
      .setFooter({ text: `The New Penguin Times • Issue #${saved.id}` })
      .setTimestamp();

    try {
      const posted = await message.channel.send({
        embeds: [embed],
        files: [new AttachmentBuilder(data, { name })]
      });
      await sql`
        UPDATE penguin_times SET channel_id = ${posted.channelId}, message_id = ${posted.id}
        WHERE id = ${saved.id}
      `;
    } catch (error) {
      console.error('Could not post the Penguin Times:', error.message);
      return message.reply(
        `Issue #${saved.id} is on the website, but I could not post it here. Check my permissions to send embeds and files.`
      );
    }

    try {
      await message.delete();
    } catch (error) {
      console.error('Could not delete the command message:', error.message);
    }
  }

  return { handle };
}

module.exports = { setupPenguinTimes };
