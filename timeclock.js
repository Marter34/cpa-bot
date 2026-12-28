// Staff time clock: !clock in, !clock out and !stats.

const { EmbedBuilder } = require('discord.js');

let tableReady;

function ensureTable(sql) {
  tableReady = tableReady || (async () => {
    await sql`
      CREATE TABLE IF NOT EXISTS staff_shifts (
        id BIGSERIAL PRIMARY KEY,
        guild_id TEXT NOT NULL,
        user_id TEXT NOT NULL,
        clock_in TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        clock_out TIMESTAMPTZ
      )
    `;
    // Only one open shift per person, even if a command is sent twice.
    await sql`
      CREATE UNIQUE INDEX IF NOT EXISTS staff_shifts_open
      ON staff_shifts (guild_id, user_id) WHERE clock_out IS NULL
    `;
  })().catch(error => { tableReady = null; throw error; });
  return tableReady;
}

function duration(seconds) {
  const minutes = Math.floor(Number(seconds) / 60);
  return `${Math.floor(minutes / 60)}h ${minutes % 60}m`;
}

// Discord shows this in each reader's own time zone.
const stamp = date => `<t:${Math.floor(new Date(date).getTime() / 1000)}:f>`;

async function handleTimeClock({ message, command, args, sql, isStaff }) {
  if (!isStaff(message.member)) {
    return message.reply('Only staff can use the time clock.');
  }

  const guildId = message.guild.id;
  await ensureTable(sql);

  if (command === 'clock') {
    const action = String(args[0] || '').toLowerCase();

    if (action === 'in') {
      const rows = await sql`
        INSERT INTO staff_shifts (guild_id, user_id)
        VALUES (${guildId}, ${message.author.id})
        ON CONFLICT DO NOTHING
        RETURNING clock_in
      `;
      return message.reply(rows.length
        ? `You are clocked in as of ${stamp(rows[0].clock_in)}.`
        : 'You are already clocked in. Use `!clock out` when you finish.');
    }

    if (action === 'out') {
      const rows = await sql`
        UPDATE staff_shifts SET clock_out = NOW()
        WHERE guild_id = ${guildId} AND user_id = ${message.author.id} AND clock_out IS NULL
        RETURNING EXTRACT(EPOCH FROM clock_out - clock_in) AS seconds
      `;
      return message.reply(rows.length
        ? `You are clocked out. This shift lasted **${duration(rows[0].seconds)}**.`
        : 'You are not clocked in. Use `!clock in` first.');
    }

    return message.reply('Use `!clock in` or `!clock out`.');
  }

  // !stats shows your own hours; !stats @user shows another staff member's.
  const target = message.mentions.users.first() || message.author;

  // Weeks start on Monday and months on the 1st, Eastern time.
  const [row] = await sql`
    WITH starts AS (
      SELECT
        date_trunc('week', NOW() AT TIME ZONE 'America/New_York') AT TIME ZONE 'America/New_York' AS week,
        date_trunc('month', NOW() AT TIME ZONE 'America/New_York') AT TIME ZONE 'America/New_York' AS month
    )
    SELECT
      COALESCE(SUM(GREATEST(EXTRACT(EPOCH FROM COALESCE(clock_out, NOW()) - GREATEST(clock_in, starts.week)), 0)), 0) AS week,
      COALESCE(SUM(GREATEST(EXTRACT(EPOCH FROM COALESCE(clock_out, NOW()) - GREATEST(clock_in, starts.month)), 0)), 0) AS month,
      COALESCE(SUM(EXTRACT(EPOCH FROM COALESCE(clock_out, NOW()) - clock_in)), 0) AS total,
      COUNT(*) AS shifts,
      MAX(clock_in) FILTER (WHERE clock_out IS NULL) AS "openSince"
    FROM staff_shifts CROSS JOIN starts
    WHERE guild_id = ${guildId} AND user_id = ${target.id}
  `;

  const embed = new EmbedBuilder()
    .setColor('#ffd21f')
    .setTitle(`Staff stats: ${target.username}`)
    .addFields(
      { name: 'This week', value: duration(row.week), inline: true },
      { name: 'This month', value: duration(row.month), inline: true },
      { name: 'All time', value: duration(row.total), inline: true },
      { name: 'Shifts', value: String(row.shifts), inline: true },
      { name: 'Status', value: row.openSince ? `Clocked in since ${stamp(row.openSince)}` : 'Clocked out' }
    );

  return message.reply({ embeds: [embed] });
}

module.exports = { handleTimeClock };
