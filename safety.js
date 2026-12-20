// Safety system: bad word filter, spam jail, and suspicious account jail.
// Everything here is switched on by setupSafety() in index.js.

const {
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ChannelType,
  PermissionFlagsBits
} = require('discord.js');

const {
  findBadWord,
  trackSpam,
  sweepSpam,
  scoreSuspicion
} = require('./safetyrules');

/* =========================================
   SETTINGS (all optional, set them in Render)
========================================= */

const csv = value => new Set(
  String(value || '').split(',').map(item => item.trim()).filter(Boolean)
);

// BAD_WORD_FILTER=off turns the word filter off.
const FILTER_ENABLED = String(process.env.BAD_WORD_FILTER || 'on').toLowerCase() !== 'off';
// Channels where bad words are allowed, separated by commas.
const FILTER_EXEMPT_CHANNELS = csv(process.env.FILTER_EXEMPT_CHANNEL_IDS);

// Jail when someone posts in this many different channels within the window.
const SPAM_CHANNEL_LIMIT = Math.max(2, Number(process.env.JAIL_CHANNEL_LIMIT || 3));
const SPAM_WINDOW_MS = Math.max(5, Number(process.env.JAIL_WINDOW_SECONDS || 30)) * 1000;

// Free-chat channels (IDs separated by commas). In these channels, sending
// FLOOD_MESSAGE_LIMIT messages within the window also sends someone to jail.
// Leave FREE_CHANNELS empty to turn this rule off.
const FREE_CHANNELS = csv(process.env.FREE_CHANNELS);
const FLOOD_MESSAGE_LIMIT = Math.max(2, Number(process.env.FLOOD_MESSAGE_LIMIT || 5));

// Suspicious account score that sends someone to jail (see safetyrules.js).
const SUSPICION_LIMIT = Math.max(1, Number(process.env.SUSPICION_LIMIT || 3));

function setupSafety(ctx) {
  const {
    client,
    sql,
    isStaff,
    isHeadOfficer,
    isEditor,
    logAction,
    logError,
    staffRoleId,
    headOfficerRoleId
  } = ctx;

  const jailConfigs = new Map();      // guildId -> { role_id, channel_id }
  const spamStore = new Map();        // guildId:userId -> recent messages
  const notSetupWarned = new Map();   // guildId -> last time we warned

  /* =========================================
     DATABASE
  ========================================= */

  async function ensureTables() {
    await sql`
      CREATE TABLE IF NOT EXISTS jail_config (
        guild_id TEXT PRIMARY KEY,
        role_id TEXT NOT NULL,
        channel_id TEXT NOT NULL
      )
    `;

    await sql`
      CREATE TABLE IF NOT EXISTS jailed_members (
        guild_id TEXT NOT NULL,
        user_id TEXT NOT NULL,
        roles JSONB NOT NULL DEFAULT '[]'::jsonb,
        reason TEXT,
        jailed_by TEXT,
        jailed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        PRIMARY KEY (guild_id, user_id)
      )
    `;

    const rows = await sql`SELECT guild_id, role_id, channel_id FROM jail_config`;

    for (const row of rows) {
      jailConfigs.set(row.guild_id, row);
    }
  }

  /* =========================================
     HELPERS
  ========================================= */

  function isExempt(member) {
    if (!member || member.user.bot) return true;
    if (member.guild.ownerId === member.id) return true;

    return Boolean(
      isStaff(member) ||
      isEditor(member) ||
      isHeadOfficer(member) ||
      member.permissions.has(PermissionFlagsBits.Administrator) ||
      member.permissions.has(PermissionFlagsBits.ManageMessages)
    );
  }

  function canManageJail(member) {
    return Boolean(
      isStaff(member) ||
      isHeadOfficer(member) ||
      member.permissions.has(PermissionFlagsBits.Administrator)
    );
  }

  function isJailed(member) {
    const config = jailConfigs.get(member.guild.id);

    return Boolean(config && member.roles.cache.has(config.role_id));
  }

  function warnNotSetUp(guild, text) {
    const last = notSetupWarned.get(guild.id) || 0;

    if (Date.now() - last < 10 * 60 * 1000) return;

    notSetupWarned.set(guild.id, Date.now());

    logAction(
      guild,
      `${text}\nJail is not set up in this server yet. A Head Officer can run \`!jail setup\`.`
    );
  }

  /* =========================================
     JAIL: SETUP
  ========================================= */

  async function lockChannelForJail(channel, role) {
    if (!channel.permissionOverwrites) return;

    await channel.permissionOverwrites.edit(
      role,
      { ViewChannel: false, SendMessages: false, Connect: false },
      { reason: 'Jail setup' }
    );
  }

  async function setupJail(guild) {
    await guild.channels.fetch();

    const existing = jailConfigs.get(guild.id);

    let role = existing
      ? await guild.roles.fetch(existing.role_id).catch(() => null)
      : null;

    if (!role) {
      role = await guild.roles.create({
        name: 'Jailed',
        color: 0x7f8c8d,
        permissions: [],
        mentionable: false,
        reason: 'Jail setup'
      });
    }

    let channel = existing
      ? await guild.channels.fetch(existing.channel_id).catch(() => null)
      : null;

    const staffIds = [...new Set([staffRoleId, headOfficerRoleId])]
      .filter(id => id && guild.roles.cache.has(id));

    const jailAccess = [
      PermissionFlagsBits.ViewChannel,
      PermissionFlagsBits.SendMessages,
      PermissionFlagsBits.ReadMessageHistory
    ];

    if (!channel) {
      channel = await guild.channels.create({
        name: 'jail',
        type: ChannelType.GuildText,
        topic: 'You were sent here by the safety system. A moderator will review it.',
        permissionOverwrites: [
          { id: guild.id, deny: [PermissionFlagsBits.ViewChannel] },
          { id: role.id, allow: jailAccess },
          {
            id: client.user.id,
            allow: [...jailAccess, PermissionFlagsBits.EmbedLinks]
          },
          ...staffIds.map(id => ({ id, allow: jailAccess }))
        ],
        reason: 'Jail setup'
      });
    } else {
      await channel.permissionOverwrites.edit(role, {
        ViewChannel: true,
        SendMessages: true,
        ReadMessageHistory: true
      });
    }

    await sql`
      INSERT INTO jail_config (guild_id, role_id, channel_id)
      VALUES (${guild.id}, ${role.id}, ${channel.id})
      ON CONFLICT (guild_id) DO UPDATE SET
        role_id = EXCLUDED.role_id,
        channel_id = EXCLUDED.channel_id
    `;

    jailConfigs.set(guild.id, {
      guild_id: guild.id,
      role_id: role.id,
      channel_id: channel.id
    });

    // Hide every other channel from the Jailed role.
    let locked = 0;
    let failed = 0;

    for (const other of guild.channels.cache.values()) {
      if (other.id === channel.id) continue;

      try {
        await lockChannelForJail(other, role);
        locked++;
      } catch {
        failed++;
      }
    }

    return { role, channel, locked, failed };
  }

  // New channels are hidden from jailed members automatically.
  client.on('channelCreate', async channel => {
    try {
      const config = channel.guild && jailConfigs.get(channel.guild.id);

      if (!config || channel.id === config.channel_id) return;

      const role = channel.guild.roles.cache.get(config.role_id);

      if (role) await lockChannelForJail(channel, role);
    } catch (error) {
      logError('Jail channel lock error', error);
    }
  });

  /* =========================================
     JAIL: PUT IN / TAKE OUT
  ========================================= */

  async function jailMember(guild, member, reason, by) {
    const config = jailConfigs.get(guild.id);

    if (!config) {
      warnNotSetUp(guild, `Could not jail ${member.user.tag}: ${reason}`);
      return { ok: false, error: 'not_setup' };
    }

    if (isExempt(member)) return { ok: false, error: 'exempt' };

    const already = await sql`
      SELECT 1 FROM jailed_members
      WHERE guild_id = ${guild.id} AND user_id = ${member.id}
    `;

    if (already.length) return { ok: false, error: 'already' };

    const jailRole = await guild.roles.fetch(config.role_id).catch(() => null);

    if (!jailRole) return { ok: false, error: 'missing_role' };

    const previous = member.roles.cache
      .filter(role => role.id !== guild.id && !role.managed && role.id !== jailRole.id)
      .map(role => role.id);

    const managed = member.roles.cache
      .filter(role => role.managed)
      .map(role => role.id);

    await sql`
      INSERT INTO jailed_members (guild_id, user_id, roles, reason, jailed_by)
      VALUES (${guild.id}, ${member.id}, ${JSON.stringify(previous)}::jsonb, ${reason}, ${by})
      ON CONFLICT (guild_id, user_id) DO NOTHING
    `;

    let rolesRemoved = true;

    try {
      await member.roles.set([...managed, jailRole.id], `Jailed: ${reason}`);
    } catch {
      // The bot may not be allowed to remove their roles; at least add Jailed.
      rolesRemoved = false;

      try {
        await member.roles.add(jailRole, `Jailed: ${reason}`);
      } catch {
        await sql`
          DELETE FROM jailed_members
          WHERE guild_id = ${guild.id} AND user_id = ${member.id}
        `;

        logAction(
          guild,
          `Could not jail ${member.user.tag}. Move the bot's role above their roles and the Jailed role, and give it Manage Roles.`
        );

        return { ok: false, error: 'permissions' };
      }
    }

    const jailChannel = await guild.channels.fetch(config.channel_id).catch(() => null);

    if (jailChannel?.isTextBased()) {
      await jailChannel.send({
        content: `${member}`,
        embeds: [
          new EmbedBuilder()
            .setColor('#e74c3c')
            .setTitle('You have been placed in jail')
            .setDescription([
              `**Reason:** ${reason}`,
              '',
              'A moderator will review this soon. Please wait here and do not message other members.',
              'If this was a mistake, tell the moderator when they arrive.'
            ].join('\n'))
            .setTimestamp()
        ],
        components: [
          new ActionRowBuilder().addComponents(
            new ButtonBuilder()
              .setCustomId(`jail_release:${member.id}`)
              .setLabel('Release (staff only)')
              .setStyle(ButtonStyle.Success)
          )
        ],
        allowedMentions: { users: [member.id] }
      }).catch(() => {});
    }

    member.send(
      `You were placed in jail in **${guild.name}**: ${reason}\nA moderator will review it soon.`
    ).catch(() => {});

    logAction(
      guild,
      `**Jailed:** ${member.user.tag} (${member.id})\n**Reason:** ${reason}\n**By:** ${by}` +
      (rolesRemoved ? '' : '\nTheir other roles could not be removed.')
    );

    return { ok: true };
  }

  async function releaseMember(guild, userId, by) {
    const rows = await sql`
      SELECT roles FROM jailed_members
      WHERE guild_id = ${guild.id} AND user_id = ${userId}
    `;

    if (!rows.length) return { ok: false, error: 'not_jailed' };

    const config = jailConfigs.get(guild.id);
    const member = await guild.members.fetch(userId).catch(() => null);
    const saved = Array.isArray(rows[0].roles) ? rows[0].roles : [];

    let restored = true;

    if (member) {
      const managed = member.roles.cache
        .filter(role => role.managed)
        .map(role => role.id);

      const roleIds = saved.filter(id => guild.roles.cache.has(id));

      try {
        await member.roles.set([...managed, ...roleIds], `Released by ${by}`);
      } catch {
        restored = false;

        if (config) {
          await member.roles.remove(config.role_id, `Released by ${by}`).catch(() => {});
        }
      }
    }

    await sql`
      DELETE FROM jailed_members
      WHERE guild_id = ${guild.id} AND user_id = ${userId}
    `;

    spamStore.delete(`${guild.id}:${userId}`);

    logAction(
      guild,
      `**Released from jail:** ${member ? member.user.tag : userId}\n**By:** ${by}` +
      (restored ? '' : '\nTheir old roles could not all be restored, so check them.')
    );

    return { ok: true, restored, inServer: Boolean(member) };
  }

  /* =========================================
     JAIL COMMANDS
  ========================================= */

  async function resolveTarget(message, text) {
    const mentioned = message.mentions.users.first();

    if (mentioned) return mentioned.id;

    const idMatch = String(text).match(/\b(\d{15,25})\b/);

    return idMatch ? idMatch[1] : null;
  }

  async function handleJailCommand(message, member) {
    const match = message.content.match(/^!(jail|unjail|setupjail)\b\s*([\s\S]*)$/i);

    if (!match) return false;

    const command = match[1].toLowerCase();
    const rest = match[2].trim();

    if (!canManageJail(member)) {
      await message.reply('Only staff can use the jail commands.');
      return true;
    }

    /* !setupjail  (also works as !jail setup) - the command message deletes itself */

    if (command === 'setupjail' || (command === 'jail' && /^setup$/i.test(rest))) {
      // Remove the command message right away so the channel stays tidy.
      await message.delete().catch(() => {});

      const tidy = (reply, seconds = 15) =>
        setTimeout(() => reply.delete().catch(() => {}), seconds * 1000);

      if (
        !isHeadOfficer(member) &&
        !member.permissions.has(PermissionFlagsBits.Administrator)
      ) {
        const denied = await message.channel.send(
          `${member}, only Head Officers can set up jail.`
        );

        tidy(denied, 8);
        return true;
      }

      const working = await message.channel.send('Setting up jail. This can take a moment...');

      try {
        const result = await setupJail(message.guild);

        const summary =
          `Jail is ready.\n` +
          `Role: ${result.role}\nChannel: ${result.channel}\n` +
          `Hidden from jailed members: ${result.locked} channels` +
          (result.failed ? ` (${result.failed} could not be changed, so check my permissions there)` : '');

        await working.edit(`${summary}\nThis message will disappear in 15 seconds.`);

        logAction(
          message.guild,
          `${message.author.tag} set up jail.\n${summary}`
        );

        tidy(working, 15);
      } catch (error) {
        logError('Jail setup error', error);

        await working.edit(
          'Jail setup failed. I need the **Manage Roles** and **Manage Channels** permissions, and my role must be high enough in the role list.'
        );
      }

      return true;
    }

    /* !jail list */

    if (command === 'jail' && /^list$/i.test(rest)) {
      const rows = await sql`
        SELECT user_id, reason, jailed_at
        FROM jailed_members
        WHERE guild_id = ${message.guild.id}
        ORDER BY jailed_at DESC
        LIMIT 20
      `;

      if (!rows.length) {
        await message.reply('Nobody is in jail right now.');
        return true;
      }

      await message.reply({
        embeds: [
          new EmbedBuilder()
            .setColor('#e74c3c')
            .setTitle('In jail')
            .setDescription(
              rows.map(row =>
                `<@${row.user_id}> — ${String(row.reason || 'No reason').slice(0, 120)} (<t:${Math.floor(new Date(row.jailed_at).getTime() / 1000)}:R>)`
              ).join('\n')
            )
        ],
        allowedMentions: { parse: [] }
      });

      return true;
    }

    /* !jail @user reason  and  !unjail @user */

    const targetId = await resolveTarget(message, rest);

    if (!targetId) {
      await message.reply(
        command === 'jail'
          ? 'Usage: `!jail @user reason`, `!jail list`, or `!setupjail`'
          : 'Usage: `!unjail @user`'
      );
      return true;
    }

    if (command === 'unjail') {
      const result = await releaseMember(message.guild, targetId, message.author.tag);

      await message.reply(
        result.ok
          ? `Released <@${targetId}> from jail.` +
            (result.restored ? '' : ' Some of their old roles could not be restored, so check them.')
          : 'That person is not in jail.'
      );

      return true;
    }

    const target = await message.guild.members.fetch(targetId).catch(() => null);

    if (!target) {
      await message.reply('I could not find that member in this server.');
      return true;
    }

    const reason = rest
      .replace(/<@!?\d+>/g, '')
      .replace(/\b\d{15,25}\b/, '')
      .trim() || 'Sent to jail by staff';

    const result = await jailMember(
      message.guild,
      target,
      reason.slice(0, 300),
      message.author.tag
    );

    const replies = {
      not_setup: 'Jail is not set up yet. A Head Officer can run `!jail setup`.',
      exempt: 'I cannot jail staff, bots, or the server owner.',
      already: 'That person is already in jail.',
      missing_role: 'The Jailed role is missing. Run `!jail setup` again.',
      permissions: 'I could not do that. Move my role above theirs and give me Manage Roles.'
    };

    await message.reply(
      result.ok ? `Jailed ${target}.` : (replies[result.error] || 'Something went wrong.')
    );

    return true;
  }

  // The "Release" button in the jail channel.
  client.on('interactionCreate', async interaction => {
    try {
      if (!interaction.isButton() || !interaction.customId.startsWith('jail_release:')) return;

      if (!interaction.guild || !canManageJail(interaction.member)) {
        return interaction.reply({
          content: 'Only staff can release people from jail.',
          ephemeral: true
        });
      }

      const userId = interaction.customId.split(':')[1];

      await interaction.deferUpdate();

      const result = await releaseMember(interaction.guild, userId, interaction.user.tag);

      await interaction.message.edit({ components: [] }).catch(() => {});

      await interaction.followUp({
        content: result.ok ? 'Released.' : 'That person is no longer in jail.',
        ephemeral: true
      });
    } catch (error) {
      logError('Jail release button error', error);
    }
  });

  /* =========================================
     MEMBER JOINS
  ========================================= */

  client.on('guildMemberAdd', async member => {
    try {
      const guild = member.guild;
      const config = jailConfigs.get(guild.id);

      // Leaving and rejoining does not get someone out of jail.
      if (config) {
        const rows = await sql`
          SELECT 1 FROM jailed_members
          WHERE guild_id = ${guild.id} AND user_id = ${member.id}
        `;

        if (rows.length) {
          await member.roles.add(config.role_id, 'Still in jail').catch(() => {});

          logAction(
            guild,
            `${member.user.tag} rejoined while in jail and was put back in jail.`
          );

          return;
        }
      }

      // Discord's own "likely spammer" mark on a new member.
      const check = scoreSuspicion({
        userCreatedAt: member.user.createdTimestamp,
        hasCustomAvatar: Boolean(member.user.avatar),
        joinedAt: member.joinedTimestamp,
        userFlags: member.user.flags?.bitfield,
        content: ''
      });

      if (check.reasons.some(reason => reason.includes('likely spammer'))) {
        await jailMember(guild, member, 'Discord marked this account as a likely spammer', 'Safety system');
      }
    } catch (error) {
      logError('Jail join check error', error);
    }
  });

  /* =========================================
     BAD WORD FILTER
  ========================================= */

  async function handleBadWords(message, member) {
    if (!FILTER_ENABLED) return false;
    if (FILTER_EXEMPT_CHANNELS.has(message.channelId)) return false;
    if (!message.content) return false;

    const found = findBadWord(message.content);

    if (!found) return false;

    const deleted = await message.delete().then(() => true).catch(() => false);

    if (!deleted) {
      logAction(
        message.guild,
        `Bad word spotted from ${message.author.tag} in <#${message.channelId}> but I could not delete it. I need **Manage Messages** there.`
      );

      return false;
    }

    message.channel.send({
      content: `${member}, please keep it clean. Your message was removed.`,
      allowedMentions: { users: [member.id] }
    }).then(notice => {
      setTimeout(() => notice.delete().catch(() => {}), 6000);
    }).catch(() => {});

    logAction(
      message.guild,
      `**Message removed (bad word):** ${message.author.tag} in <#${message.channelId}>\n` +
      `**Matched:** \`${found}\`\n` +
      `**Message:** ||${String(message.content).slice(0, 300).replace(/\|\|/g, '')}||`
    );

    return true;
  }

  /* =========================================
     MESSAGE CHECKS
  ========================================= */

  client.on('messageCreate', async message => {
    try {
      if (!message.guild || message.author.bot || message.system) return;

      const member = message.member ||
        await message.guild.members.fetch(message.author.id).catch(() => null);

      if (!member) return;

      if (message.content.startsWith('!') && await handleJailCommand(message, member)) {
        return;
      }

      if (isExempt(member)) return;

      const config = jailConfigs.get(message.guild.id);

      // People already in jail only get the word filter.
      if (isJailed(member)) {
        await handleBadWords(message, member);
        return;
      }

      // 1. Posting in several different channels very quickly, or flooding a free channel.
      if (!config || message.channelId !== config.channel_id) {
        const spam = trackSpam(
          spamStore,
          `${message.guild.id}:${member.id}`,
          { channelId: message.channelId, messageId: message.id },
          Date.now(),
          SPAM_CHANNEL_LIMIT,
          SPAM_WINDOW_MS
        );

        const seconds = Math.round(SPAM_WINDOW_MS / 1000);
        const floodCount = FREE_CHANNELS.size
          ? spam.entries.filter(entry => FREE_CHANNELS.has(entry.channelId)).length
          : 0;
        const flooded = floodCount >= FLOOD_MESSAGE_LIMIT;

        if (spam.triggered || flooded) {
          const result = await jailMember(
            message.guild,
            member,
            spam.triggered
              ? `Posted in ${spam.channelCount} different channels within ${seconds} seconds`
              : `Sent ${floodCount} messages in free chat within ${seconds} seconds`,
            'Safety system'
          );

          if (result.ok) {
            // Clean up the spam they just posted.
            for (const entry of spam.entries) {
              const channel = client.channels.cache.get(entry.channelId);

              await channel?.messages?.delete(entry.messageId).catch(() => {});
            }

            spamStore.delete(`${message.guild.id}:${member.id}`);
            return;
          }
        }
      }

      // 2. Something is off about the account.
      const check = scoreSuspicion({
        userCreatedAt: message.author.createdTimestamp,
        hasCustomAvatar: Boolean(message.author.avatar),
        joinedAt: member.joinedTimestamp,
        userFlags: message.author.flags?.bitfield,
        content: message.content,
        mentionCount: message.mentions.users.size
      });

      if (check.score >= SUSPICION_LIMIT) {
        const result = await jailMember(
          message.guild,
          member,
          `Account looks suspicious: ${check.reasons.join('; ')}`.slice(0, 300),
          'Safety system'
        );

        if (result.ok) {
          await message.delete().catch(() => {});
          return;
        }
      }

      // 3. Bad words.
      await handleBadWords(message, member);
    } catch (error) {
      logError('Safety message check error', error);
    }
  });

  // Editing a message to sneak a bad word in is caught too.
  client.on('messageUpdate', async (before, after) => {
    try {
      const message = after.partial ? await after.fetch().catch(() => null) : after;

      if (!message?.guild || message.author?.bot || message.system) return;
      if (before.content === message.content) return;

      const member = message.member ||
        await message.guild.members.fetch(message.author.id).catch(() => null);

      if (!member || isExempt(member)) return;

      await handleBadWords(message, member);
    } catch (error) {
      logError('Safety edit check error', error);
    }
  });

  /* =========================================
     STARTUP
  ========================================= */

  client.once('ready', async () => {
    try {
      await ensureTables();
    } catch (error) {
      logError('Safety startup error', error);
    }

    setInterval(() => sweepSpam(spamStore, Date.now(), SPAM_WINDOW_MS), 60 * 1000);
  });
}

module.exports = { setupSafety };
