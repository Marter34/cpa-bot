// Weekly required hours.
// Team hours = (members who joined last week × staff on last week) ÷ 20.
// Commands: !hour required, !hour required split 6, !hour required all 2,
// !hour required @user 2, !excuse @user, !unexcuse @user

const { EmbedBuilder } = require('discord.js');

const MINUTES_PER_UNIT = 3; // 20 units = 1 hour

let tableReady;

function ensureTables(sql) {
  tableReady = tableReady || (async () => {
    // The week's numbers are saved once so the target does not move mid-week.
    await sql`
      CREATE TABLE IF NOT EXISTS staff_quota_weeks (
        guild_id TEXT NOT NULL,
        week DATE NOT NULL,
        joins INTEGER NOT NULL,
        staff INTEGER NOT NULL,
        PRIMARY KEY (guild_id, week)
      )
    `;
    await sql`
      CREATE TABLE IF NOT EXISTS staff_quota_people (
        guild_id TEXT NOT NULL,
        week DATE NOT NULL,
        user_id TEXT NOT NULL,
        minutes INTEGER,
        excused BOOLEAN NOT NULL DEFAULT FALSE,
        PRIMARY KEY (guild_id, week, user_id)
      )
    `;
  })().catch(error => { tableReady = null; throw error; });
  return tableReady;
}

function duration(minutes) {
  const whole = Math.round(Number(minutes));
  return `${Math.floor(whole / 60)}h ${whole % 60}m`;
}

// Weeks run Monday to Sunday, Eastern time.
async function weekTimes(sql) {
  const [row] = await sql`
    WITH local AS (SELECT date_trunc('week', NOW() AT TIME ZONE 'America/New_York') AS monday)
    SELECT
      monday::date::text AS week,
      monday AT TIME ZONE 'America/New_York' AS "start",
      (monday - INTERVAL '7 days') AT TIME ZONE 'America/New_York' AS "lastStart"
    FROM local
  `;
  return row;
}

async function weekNumbers({ sql, guild, times, members, team }) {
  const saved = await sql`
    SELECT joins, staff FROM staff_quota_weeks WHERE guild_id = ${guild.id} AND week = ${times.week}
  `;
  if (saved.length) return saved[0];

  const from = new Date(times.lastStart).getTime();
  const to = new Date(times.start).getTime();
  const joins = [...members.values()].filter(m =>
    !m.user.bot && m.joinedTimestamp >= from && m.joinedTimestamp < to
  ).length;

  const [worked] = await sql`
    SELECT COUNT(DISTINCT user_id)::int AS staff FROM staff_shifts
    WHERE guild_id = ${guild.id} AND clock_in >= ${times.lastStart} AND clock_in < ${times.start}
  `;
  // If nobody used the time clock last week, count everyone with the staff role.
  const staff = worked.staff || team.length;

  await sql`
    INSERT INTO staff_quota_weeks (guild_id, week, joins, staff)
    VALUES (${guild.id}, ${times.week}, ${joins}, ${staff})
    ON CONFLICT DO NOTHING
  `;
  return { joins, staff };
}

async function handleQuota({ message, command, args, sql, isStaff, isHeadOfficer }) {
  const reply = text => message.reply({ content: text, allowedMentions: { parse: [] } });
  if (!isStaff(message.member)) return reply('Only staff can use this.');

  const listing = command === 'hour' || command === 'hours';
  if (listing && String(args[0] || '').toLowerCase() !== 'required') {
    return reply('Use `!hour required`.');
  }

  const guild = message.guild;
  const target = message.mentions.users.first();
  const mode = listing ? String(args[1] || '').toLowerCase() : '';
  const forTeam = mode === 'split' || mode === 'all';
  const changing = !listing || Boolean(target) || forTeam;
  if (listing && mode && !forTeam && !target) {
    return reply('Use `!hour required`, `!hour required split 6`, `!hour required all 2` or `!hour required @user 2`.');
  }

  await ensureTables(sql);
  // The time clock table may not exist yet if nobody has clocked in.
  await require('./timeclock').ensureTable(sql);
  const times = await weekTimes(sql);

  if (changing) {
    if (!isHeadOfficer(message.member)) return reply('Only higher-ups can change required hours.');
    if (forTeam) {
      // split: the hours are shared between staff. all: everyone does that many.
      const hours = Number(args[2]);
      if (!args[2] || !Number.isFinite(hours) || hours <= 0 || hours > (mode === 'all' ? 168 : 10000)) {
        return reply(`Use \`!hour required ${mode} 6\` (the number is hours).`);
      }

      const everyone = [...(await guild.members.fetch()).values()]
        .filter(m => !m.user.bot && isStaff(m));
      const excused = new Set((await sql`
        SELECT user_id AS "userId" FROM staff_quota_people
        WHERE guild_id = ${guild.id} AND week = ${times.week} AND excused
      `).map(p => p.userId));
      const working = everyone.filter(m => !excused.has(m.id));
      if (!working.length) return reply('There is no staff member to give hours to.');

      const each = Math.ceil((hours * 60) / (mode === 'split' ? working.length : 1));
      for (const member of working) {
        await sql`
          INSERT INTO staff_quota_people (guild_id, week, user_id, minutes)
          VALUES (${guild.id}, ${times.week}, ${member.id}, ${each})
          ON CONFLICT (guild_id, week, user_id) DO UPDATE SET minutes = EXCLUDED.minutes
        `;
      }
      return reply(mode === 'split'
        ? `Split ${duration(hours * 60)} between ${working.length} staff: **${duration(each)} each** this week.`
        : `All ${working.length} staff must work **${duration(each)} each** this week.`);
    }

    if (!target) return reply(`Use \`!${command} @user\`.`);
    if (target.id === message.author.id) return reply('Another higher-up has to change your own hours.');

    if (!listing) {
      const excused = command === 'excuse';
      await sql`
        INSERT INTO staff_quota_people (guild_id, week, user_id, excused)
        VALUES (${guild.id}, ${times.week}, ${target.id}, ${excused})
        ON CONFLICT (guild_id, week, user_id) DO UPDATE SET excused = EXCLUDED.excused
      `;
      return reply(excused
        ? `<@${target.id}> is excused from required hours this week.`
        : `<@${target.id}> is no longer excused this week.`);
    }

    const hours = Number(args.find((a, i) => i > 0 && !a.startsWith('<@')));
    if (!Number.isFinite(hours) || hours < 0 || hours > 168) {
      return reply('Use `!hour required @user 2` (the number is hours).');
    }
    await sql`
      INSERT INTO staff_quota_people (guild_id, week, user_id, minutes)
      VALUES (${guild.id}, ${times.week}, ${target.id}, ${Math.round(hours * 60)})
      ON CONFLICT (guild_id, week, user_id) DO UPDATE SET minutes = EXCLUDED.minutes
    `;
    return reply(`<@${target.id}> must work ${duration(hours * 60)} this week.`);
  }

  const members = await guild.members.fetch();
  const team = [...members.values()].filter(m => !m.user.bot && isStaff(m));
  const { joins, staff } = await weekNumbers({ sql, guild, times, members, team });
  const total = joins * staff * MINUTES_PER_UNIT;

  const people = await sql`
    SELECT user_id AS "userId", minutes, excused FROM staff_quota_people
    WHERE guild_id = ${guild.id} AND week = ${times.week}
  `;
  const set = new Map(people.map(p => [p.userId, p]));
  const worked = await sql`
    SELECT user_id AS "userId",
      SUM(GREATEST(EXTRACT(EPOCH FROM COALESCE(clock_out, NOW()) - GREATEST(clock_in, ${times.start}::timestamptz)), 0)) / 60 AS minutes
    FROM staff_shifts
    WHERE guild_id = ${guild.id} AND COALESCE(clock_out, NOW()) > ${times.start}::timestamptz
    GROUP BY user_id
  `;
  const done = new Map(worked.map(w => [w.userId, Number(w.minutes)]));

  // Hours given to people by name come off the total; the rest is split evenly.
  const assigned = team.filter(m => set.get(m.id)?.minutes != null);
  const taken = assigned.reduce((sum, m) => sum + set.get(m.id).minutes, 0);
  const others = team.length - assigned.length;
  const share = others ? Math.ceil(Math.max(total - taken, 0) / others) : 0;

  const lines = team.map(m => {
    if (set.get(m.id)?.excused) return `**${m.displayName}**: excused`;
    const need = set.get(m.id)?.minutes ?? share;
    const got = done.get(m.id) || 0;
    const left = need - got;
    return `**${m.displayName}**: must work ${duration(need)}, done ${duration(got)}` +
      (left > 0.5 ? `, ${duration(left)} left` : ' ✅');
  });

  const embed = new EmbedBuilder()
    .setColor('#ffd21f')
    .setTitle('Required hours this week')
    .setDescription([
      team.every(m => set.get(m.id)?.excused || set.get(m.id)?.minutes != null)
        ? 'Hours set by a higher-up this week.'
        : `${joins} new members last week × ${staff} staff ÷ 20 = **${duration(total)} for the team**`,
      '',
      ...lines
    ].join('\n').slice(0, 4000));

  return message.reply({ embeds: [embed] });
}

module.exports = { handleQuota };
