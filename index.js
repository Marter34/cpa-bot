require("dotenv").config();

const {
  Client,
  GatewayIntentBits,
  Partials,
  EmbedBuilder
} = require("discord.js");

const express = require("express");
const fs = require("fs");

const app = express();
app.get("/", (_, res) => res.send("CP 24/7 Bot Online!"));
app.listen(process.env.PORT || 3000);

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent,
    GatewayIntentBits.GuildMembers,
    GatewayIntentBits.GuildMessageReactions,
    GatewayIntentBits.DirectMessages
  ],
  partials: [Partials.Channel]
});

const PREFIX = "!";
const HEAD_OFFICER_ROLE_ID = "1554986440302133268";
const STAFF_ROLE_ID = "1554986440302133268";
const EDITOR_ROLE_ID = "1554994344560164865";
const LOG_CHANNEL_ID = process.env.LOG_CHANNEL_ID;

const INVITE = "https://discord.gg/dy26j5aqvA";

const SERVERS = [
  "Frosty Falls","Penguin Peak","Icy Isles","Snowdrift","Polar Pines",
  "Crystal Cove","Frostbite Bay","Winterwood","Glacier Grove","Arctic Breeze",
  "Snowcap","Frozen Fjord","Chill Valley","Icicle Isle","Blizzard Bay",
  "Frostfall","Penguin Pines","Snowy Summit","Arctic Harbor","Crystal Glacier",
  "Winter Wave","Frosty Harbor","Icebound","Snowstorm","Polar Point"
];

const DATA_DIR = "/data";

if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

const MAP_FILE = `${DATA_DIR}/mapData.json`;
const ARMY_FILE = `${DATA_DIR}/armyData.json`;

if (!fs.existsSync(MAP_FILE) && fs.existsSync("./mapData.json")) {
  fs.copyFileSync("./mapData.json", MAP_FILE);
}

if (!fs.existsSync(ARMY_FILE) && fs.existsSync("./armyData.json")) {
  fs.copyFileSync("./armyData.json", ARMY_FILE);
}

function load(file, fallback) {
  try {
    return JSON.parse(fs.readFileSync(file));
  } catch {
    fs.writeFileSync(file, JSON.stringify(fallback, null, 2));
    return fallback;
  }
}

let map = load(
  MAP_FILE,
  Object.fromEntries(SERVERS.map(s => [s, "Freeland"]))
);

let armies = load(ARMY_FILE, {
  _system: {
    month: new Date().getMonth(),
    history: {}
  }
});

function save() {
  fs.writeFileSync(
    MAP_FILE,
    JSON.stringify(map, null, 2)
  );

  fs.writeFileSync(
    ARMY_FILE,
    JSON.stringify(armies, null, 2)
  );
}

function army(name) {
  if (!name) return null;

  return Object.keys(armies).find(
    x =>
      x !== "_system" &&
      x.toLowerCase() === name.toLowerCase()
  );
}

function server(name) {
  return SERVERS.find(
    x => x.toLowerCase() === name?.toLowerCase()
  );
}

function staff(m) {
  return m.member?.roles.cache.has(STAFF_ROLE_ID);
}

function officer(m) {
  return m.member?.roles.cache.has(HEAD_OFFICER_ROLE_ID);
}

async function log(text) {
  if (!LOG_CHANNEL_ID) return;

  const ch = client.channels.cache.get(LOG_CHANNEL_ID);

  if (ch) {
    ch.send(text).catch(() => {});
  }
}

function points(name, amount) {
  if (!armies[name]) return;

  armies[name].points =
    (armies[name].points || 0) + amount;

  save();
}

client.once("ready", () => {
  console.log(`Logged in as ${client.user.tag}`);

  const statuses = [
    "Club Penguin 24/7",
    "Join Club Penguin 24/7!",
    `${SERVERS.length} CP 24/7 Servers`,
    INVITE
  ];

  let i = 0;

  setInterval(() => {
    client.user.setActivity(
      statuses[i++ % statuses.length]
    );
  }, 30000);
});


/* =========================
   MESSAGES
========================= */

client.on("messageCreate", async message => {
  if (message.author.bot) return;


  /* =========================
     REPORTS
  ========================= */

  if (!message.guild) {
    if (
      !message.content
        .toLowerCase()
        .startsWith("!report")
    ) {
      return;
    }

    const report = message.content
      .slice(7)
      .trim();

    if (!report) {
      return message.reply(
        "Please send your report after `!report`."
      );
    }

    let found = null;

    for (const name of Object.keys(armies)) {
      if (
        name !== "_system" &&
        report
          .toLowerCase()
          .includes(name.toLowerCase())
      ) {
        found = name;
        break;
      }
    }

    if (found) {
      points(found, 15);
    }

    await message.reply(
      found
        ? `Report received. **${found}** received +15 points.`
        : "Report received. No registered army was detected."
    );

    await log(
      `📋 **Report**\n${message.author.tag}\n${report}`
    );

    return;
  }


  /* =========================
     PREFIX
  ========================= */

  if (!message.content.startsWith(PREFIX)) return;

  const args = message.content
    .slice(PREFIX.length)
    .trim()
    .split(/\s+/);

  const command = args.shift().toLowerCase();


  /* =========================
     TEST
  ========================= */

  if (command === "test") {
    const commands = [
      "help",
      "rules",
      "map",
      "armies",
      "top10",
      "lastmonth",
      "army",
      "land",
      "battle",
      "invasion",
      "promote",
      "demote",
      "news",
      "report"
    ];

    return message.reply(
      `🧪 **Bot Test**\n\n` +
      `Discord: ${client.readyAt ? "✅" : "❌"}\n` +
      `Map: ${map ? "✅" : "❌"}\n` +
      `Armies: ${armies ? "✅" : "❌"}\n` +
      `Commands: ${commands.length} loaded\n` +
      `Logging: ${
        LOG_CHANNEL_ID
          ? "✅"
          : "⚠️ Not configured"
      }`
    );
  }


  /* =========================
     HELP
  ========================= */

  if (command === "help") {
    return message.reply({
      embeds: [
        new EmbedBuilder()
          .setTitle("🐧 CP 24/7 Commands")
          .setDescription(
            "`!help`\n" +
            "`!rules`\n" +
            "`!map`\n" +
            "`!armies`\n" +
            "`!top10`\n" +
            "`!lastmonth`\n" +
            "`!test`\n\n" +

            "**Army**\n" +
            "`!army register NAME | HEX | LINK | LEADERS`\n" +
            "`!army remove NAME`\n\n" +

            "**Map**\n" +
            "`!land add SERVER | ARMY`\n" +
            "`!land remove SERVER`\n\n" +

            "**Events**\n" +
            "`!battle ARMY TIME OPPONENT`\n" +
            "`!invasion ARMY TIME SERVER`\n\n" +

            "**Staff**\n" +
            "`!promote @USER NEW | OLD`\n" +
            "`!demote @USER NEW | OLD`\n" +
            "`!news HEADLINE | ARTICLE | AUTHOR | LINK`"
          )
      ]
    });
  }


  /* =========================
     RULES
  ========================= */

  if (command === "rules") {
    return message.reply(
      "**CP 24/7 Rules**\n" +
      "1. Respect everyone.\n" +
      "2. No spam.\n" +
      "3. No cheating.\n" +
      "4. Follow staff instructions.\n" +
      "5. Keep events organized.\n" +
      "6. No fake reports."
    );
  }


  /* =========================
     MAP
  ========================= */

  if (command === "map") {
    const text = SERVERS.map(
      s => `**${s}:** ${map[s] || "Freeland"}`
    ).join("\n");

    return message.reply({
      embeds: [
        new EmbedBuilder()
          .setTitle("🗺️ CP 24/7 Map")
          .setDescription(text)
      ]
    });
  }


  /* =========================
     ARMIES
  ========================= */

  if (command === "armies") {
    const list = Object.keys(armies)
      .filter(x => x !== "_system")
      .map(
        x =>
          `**${x}** — ${
            armies[x].points || 0
          } pts`
      )
      .join("\n");

    return message.reply(
      list || "No armies are registered."
    );
  }


  /* =========================
     TOP 10
  ========================= */

  if (command === "top10") {
    const list = Object.keys(armies)
      .filter(x => x !== "_system")
      .sort(
        (a, b) =>
          (armies[b].points || 0) -
          (armies[a].points || 0)
      )
      .slice(0, 10)
      .map(
        (x, i) =>
          `**${i + 1}. ${x}** — ${
            armies[x].points || 0
          }`
      )
      .join("\n");

    return message.reply(
      list || "No armies registered."
    );
  }


  /* =========================
     LAST MONTH
  ========================= */

  if (command === "lastmonth") {
    const h = armies._system.history || {};
    const months = Object.keys(h);

    if (!months.length) {
      return message.reply(
        "No previous month data."
      );
    }

    const last =
      h[months[months.length - 1]];

    return message.reply(
      Object.entries(last)
        .map(
          ([n, p]) =>
            `**${n}** — ${p} pts`
        )
        .join("\n") || "No data."
    );
  }


  /* =========================
     ARMY
  ========================= */

  if (command === "army") {
    if (!staff(message)) {
      return message.reply(
        "❌ Staff only."
      );
    }

    const action = args.shift()?.toLowerCase();


    /* =========================
       REGISTER ARMY
    ========================= */

    if (action === "register") {
      const parts = args
        .join(" ")
        .split("|")
        .map(x => x.trim());

      if (!parts[0]) {
        return message.reply(
          "Usage: `!army register NAME | HEX | LINK | LEADERS`"
        );
      }

      const name = parts[0];

      if (army(name)) {
        return message.reply(
          "❌ That army already exists."
        );
      }

      let role =
        message.guild.roles.cache.find(
          r =>
            r.name.toLowerCase() ===
            name.toLowerCase()
        );

      if (!role) {
        role =
          await message.guild.roles.create({
            name,
            color: parts[1] || "#000000",
            reason:
              `CP 24/7 Army: ${name}`
          });
      }

      armies[name] = {
        points: 1000,
        hex: parts[1] || "#000000",
        link: parts[2] || "",
        leaders: parts[3] || "",
        land: [],
        roleId: role.id
      };

      save();

      await log(
        `🪖 Army registered: ${name} | Role: ${role.id}`
      );

      return message.reply(
        `✅ **${name}** registered!\n` +
        `🏅 Role: <@&${role.id}>\n` +
        `💰 Starting points: **1000**`
      );
    }


    /* =========================
       REMOVE ARMY
    ========================= */

    if (action === "remove") {
      const name = army(
        args.join(" ")
      );

      if (!name) {
        return message.reply(
          "❌ Army not found."
        );
      }

      const roleId =
        armies[name].roleId;

      const role = roleId
        ? message.guild.roles.cache.get(
            roleId
          )
        : message.guild.roles.cache.find(
            r =>
              r.name.toLowerCase() ===
              name.toLowerCase()
          );

      if (role) {
        await role
          .delete(
            `CP 24/7 Army removed: ${name}`
          )
          .catch(() => {});
      }

      delete armies[name];

      for (const s of SERVERS) {
        if (map[s] === name) {
          map[s] = "Freeland";
        }
      }

      save();

      await log(
        `🗑️ Army removed: ${name}`
      );

      return message.reply(
        `✅ Removed **${name}** and its role.`
      );
    }

    return message.reply(
      "Use `!army register` or `!army remove`."
    );
  }


  /* =========================
     LAND
  ========================= */

  if (command === "land") {
    if (!officer(message)) {
      return message.reply(
        "❌ Head Officers only."
      );
    }

    const action =
      args.shift()?.toLowerCase();

    const parts = args
      .join(" ")
      .split("|")
      .map(x => x.trim());


    /* ADD LAND */

    if (action === "add") {
      const s = server(parts[0]);

      const a = army(
        parts.slice(1).join(" | ")
      );

      if (!s) {
        return message.reply(
          "❌ Invalid server."
        );
      }

      if (!a) {
        return message.reply(
          "❌ Invalid army."
        );
      }

      map[s] = a;

      armies[a].land ||= [];

      if (!armies[a].land.includes(s)) {
        armies[a].land.push(s);
      }

      save();

      await log(
        `🗺️ ${a} captured ${s}`
      );

      return message.reply(
        `✅ **${s}** is now controlled by **${a}**.`
      );
    }


    /* REMOVE LAND */

    if (action === "remove") {
      const s = server(
        parts.join(" ")
      );

      if (!s) {
        return message.reply(
          "❌ Invalid server."
        );
      }

      const old = map[s];

      if (
        old !== "Freeland" &&
        armies[old]?.land
      ) {
        armies[old].land =
          armies[old].land.filter(
            x => x !== s
          );
      }

      map[s] = "Freeland";

      save();

      return message.reply(
        `✅ **${s}** returned to Freeland.`
      );
    }

    return message.reply(
      "`!land add SERVER | ARMY`\n" +
      "`!land remove SERVER`"
    );
  }


  /* =========================
     BATTLE
  ========================= */

  if (command === "battle") {
    if (!staff(message)) {
      return message.reply(
        "❌ Staff only."
      );
    }

    const a = army(args.shift());
    const time = args.shift();
    const opponent = args.join(" ");

    if (!a || !time || !opponent) {
      return message.reply(
        "`!battle ARMY TIME OPPONENT`"
      );
    }

    const embed =
      new EmbedBuilder()
        .setTitle(
          "⚔️ Battle Announcement"
        )
        .setDescription(
          `**Army:** ${a}\n` +
          `**Time:** ${time}\n` +
          `**Opponent:** ${opponent}`
        );

    await message.channel.send({
      embeds: [embed]
    });

    await log(
      `⚔️ Battle: ${a} vs ${opponent}`
    );

    return;
  }


  /* =========================
     INVASION
  ========================= */

  if (command === "invasion") {
    if (!staff(message)) {
      return message.reply(
        "❌ Staff only."
      );
    }

    const a = army(args.shift());
    const time = args.shift();
    const s = server(
      args.join(" ")
    );

    if (!a || !time || !s) {
      return message.reply(
        "`!invasion ARMY TIME SERVER`"
      );
    }

    const embed =
      new EmbedBuilder()
        .setTitle("🚨 Invasion")
        .setDescription(
          `**Army:** ${a}\n` +
          `**Time:** ${time}\n` +
          `**Server:** ${s}`
        );

    await message.channel.send({
      embeds: [embed]
    });

    await log(
      `🚨 Invasion: ${a} → ${s}`
    );

    return;
  }


  /* =========================
     PROMOTE / DEMOTE
  ========================= */

  if (
    command === "promote" ||
    command === "demote"
  ) {
    if (!officer(message)) {
      return message.reply(
        "❌ Head Officers only."
      );
    }

    const member =
      message.mentions.members.first();

    const parts = args
      .filter(
        x => !x.startsWith("<@")
      )
      .join(" ")
      .split("|")
      .map(x => x.trim());

    if (!member || !parts[0]) {
      return message.reply(
        `Usage: \`!${command} @USER NEW | OLD\``
      );
    }

    const newRole =
      message.guild.roles.cache.find(
        r =>
          r.name.toLowerCase() ===
          parts[0].toLowerCase()
      );

    const oldRole = parts[1]
      ? message.guild.roles.cache.find(
          r =>
            r.name.toLowerCase() ===
            parts[1].toLowerCase()
        )
      : null;

    if (!newRole) {
      return message.reply(
        "❌ New role not found."
      );
    }

    if (oldRole) {
      await member.roles
        .remove(oldRole)
        .catch(() => {});
    }

    await member.roles
      .add(newRole)
      .catch(() => {});

    await log(
      `${command === "promote" ? "⬆️" : "⬇️"} ` +
      `${member.user.tag} → ${newRole.name}`
    );

    return message.reply(
      `✅ ${member} is now **${newRole.name}**.`
    );
  }


  /* =========================
     NEWS
  ========================= */

  if (command === "news") {
    if (!staff(message)) {
      return message.reply(
        "❌ Staff only."
      );
    }

    const [
      headline,
      article,
      author,
      link
    ] = args
      .join(" ")
      .split("|")
      .map(x => x.trim());

    if (!headline || !article) {
      return message.reply(
        "`!news HEADLINE | ARTICLE | AUTHOR | LINK`"
      );
    }

    const embed =
      new EmbedBuilder()
        .setTitle(`📰 ${headline}`)
        .setDescription(article)
        .setFooter({
          text:
            `By ${
              author ||
              message.author.username
            }`
        });

    if (link?.startsWith("http")) {
      embed.setURL(link);
    }

    await message.channel.send({
      embeds: [embed]
    });

    await log(
      `📰 News posted: ${headline}`
    );

    return;
  }


  /* =========================
     INVITE
  ========================= */

  if (command === "invite") {
    return message.reply(INVITE);
  }
});


/* =========================
   MEMBER / MESSAGE LOGGING
========================= */

client.on(
  "guildMemberAdd",
  m =>
    log(
      `📥 **Joined:** ${m.user.tag}`
    )
);

client.on(
  "guildMemberRemove",
  m =>
    log(
      `📤 **Left:** ${m.user.tag}`
    )
);

client.on("messageDelete", m => {
  if (!m.author?.bot) {
    log(
      `🗑️ **Deleted:** ${
        m.author?.tag || "Unknown"
      }\n${m.content || ""}`
    );
  }
});

client.on(
  "messageUpdate",
  (oldM, newM) => {
    if (
      oldM.author?.bot ||
      oldM.content === newM.content
    ) {
      return;
    }

    log(
      `✏️ **Edited:** ${oldM.author?.tag}\n` +
      `Before: ${oldM.content}\n` +
      `After: ${newM.content}`
    );
  }
);


/* =========================
   MONTHLY RESET
========================= */

setInterval(() => {
  const month =
    new Date().getMonth();

  if (
    armies._system.month === month
  ) {
    return;
  }

  const snapshot = {};

  for (
    const name of Object.keys(armies)
  ) {
    if (name !== "_system") {
      snapshot[name] =
        armies[name].points || 0;
    }
  }

  const key =
    `${new Date().getFullYear()}-${month}`;

  armies._system.history ||= {};

  armies._system.history[key] =
    snapshot;

  armies._system.month =
    month;

  save();

  log(
    "🔄 Monthly CP 24/7 points reset."
  );

  for (
    const name of Object.keys(armies)
  ) {
    if (name !== "_system") {
      armies[name].points = 1000;
    }
  }

  save();
}, 60000);


/* =========================
   LOGIN
========================= */

if (!process.env.TOKEN) {
  console.error(
    "❌ TOKEN is missing!"
  );

  process.exit(1);
}

client.login(process.env.TOKEN);
