// Staff time clock: !clock in, !clock out, !stats, !review, !approve and !deny.

const { EmbedBuilder } = require('discord.js');

// 5 points a minute. Past 2 hours in one day, points wait for a higher-up.
const POINTS_PER_MINUTE = 5;
const DAILY_MINUTES = 120;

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
    await sql`
      ALTER TABLE staff_shifts
      ADD COLUMN IF NOT EXISTS points INTEGER NOT NULL DEFAULT 0,
      ADD COLUMN IF NOT EXISTS extra_points INTEGER NOT NULL DEFAULT 0,
      ADD COLUMN IF NOT EXISTS review TEXT,
      ADD COLUMN IF NOT EXISTS reviewed_by TEXT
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

// Splits a finished shift into points paid now and points waiting for review.
async function awardPoints(sql, shiftId) {
  const [row] = await sql`
    WITH shift AS (SELECT * FROM staff_shifts WHERE id = ${shiftId}),
    worked AS (
      SELECT
        FLOOR(EXTRACT(EPOCH FROM shift.clock_out - shift.clock_in) / 60)::int AS minutes,
        COALESCE((
          SELECT SUM(FLOOR(EXTRACT(EPOCH FROM s.clock_out - s.clock_in) / 60))
          FROM staff_shifts s
          WHERE s.guild_id = shift.guild_id AND s.user_id = shift.user_id
            AND s.id <> shift.id AND s.clock_out IS NOT NULL
            AND (s.clock_in AT TIME ZONE 'America/New_York')::date
              = (shift.clock_in AT TIME ZONE 'America/New_York')::date
        ), 0)::int AS earlier
      FROM shift
    ),
    split AS (
      SELECT minutes, LEAST(minutes, GREATEST(${DAILY_MINUTES}::int - earlier, 0)) AS paid FROM worked
    )
    UPDATE staff_shifts SET
      points = split.paid * ${POINTS_PER_MINUTE}::int,
      extra_points = (split.minutes - split.paid) * ${POINTS_PER_MINUTE}::int,
      review = CASE WHEN split.minutes > split.paid THEN 'pending' END
    FROM split
    WHERE id = ${shiftId}
    RETURNING points, extra_points AS extra
  `;
  return row;
}

async function handleTimeClock({ message, command, args, sql, isStaff, isHeadOfficer }) {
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
        RETURNING id, EXTRACT(EPOCH FROM clock_out - clock_in) AS seconds
      `;
      if (!rows.length) return message.reply('You are not clocked in. Use `!clock in` first.');

      const { points, extra } = await awardPoints(sql, rows[0].id);
      let text = `You are clocked out. This shift lasted **${duration(rows[0].seconds)}** and earned **+${points} points**.`;
      if (Number(extra) > 0) {
        text += `\n**+${extra} more** is over 2 hours today and needs a higher-up to review it (shift #${rows[0].id}).`;
      }
      return message.reply(text);
    }

    return message.reply('Use `!clock in` or `!clock out`.');
  }

  if (command === 'review' || command === 'approve' || command === 'deny') {
    if (!isHeadOfficer(message.member)) {
      return message.reply('Only higher-ups can review extra hours.');
    }

    if (command === 'review') {
      const rows = await sql`
        SELECT id, user_id AS "userId", extra_points AS extra, clock_in AS "clockIn",
          EXTRACT(EPOCH FROM clock_out - clock_in) AS seconds
        FROM staff_shifts
        WHERE guild_id = ${guildId} AND review = 'pending'
        ORDER BY id LIMIT 15
      `;
      if (!rows.length) return message.reply('Nothing is waiting for review.');
      return message.reply({
        content: '**Waiting for review**\n' + rows.map(r =>
          `#${r.id} · <@${r.userId}> · ${stamp(r.clockIn)} · shift ${duration(r.seconds)} · +${r.extra} points`
        ).join('\n') + '\nUse `!approve <number>` or `!deny <number>`.',
        allowedMentions: { parse: [] }
      });
    }

    const id = String(args[0] || '').replace('#', '');
    if (!/^\d{1,15}$/.test(id)) return message.reply(`Use \`!${command} <shift number>\`.`);

    const approved = command === 'approve';
    // Nobody can review their own shift.
    const rows = await sql`
      UPDATE staff_shifts SET
        review = ${approved ? 'approved' : 'denied'},
        reviewed_by = ${message.author.id},
        points = points + CASE WHEN ${approved}::boolean THEN extra_points ELSE 0 END
      WHERE id = ${id} AND guild_id = ${guildId} AND review = 'pending'
        AND user_id <> ${message.author.id}
      RETURNING extra_points AS extra
    `;
    if (!rows.length) {
      return message.reply('That shift is not waiting for review, or it is your own.');
    }
    return message.reply(approved
      ? `Approved shift #${id}: +${rows[0].extra} points added.`
      : `Denied shift #${id}: the extra ${rows[0].extra} points were not added.`);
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
      COALESCE(SUM(points), 0) AS points,
      COALESCE(SUM(extra_points) FILTER (WHERE review = 'pending'), 0) AS pending,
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
      { name: 'Points', value: String(row.points), inline: true },
      { name: 'Waiting for review', value: String(row.pending), inline: true },
      { name: 'Status', value: row.openSince ? `Clocked in since ${stamp(row.openSince)}` : 'Clocked out' }
    );

  return message.reply({ embeds: [embed] });
}

module.exports = { handleTimeClock, ensureTable };
