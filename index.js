require("dotenv").config();

const {
  Client,
  GatewayIntentBits,
  Partials,
  EmbedBuilder
} = require("discord.js");

const express = require("express");
const { MongoClient } = require("mongodb");

/* =========================
   WEB SERVER
========================= */

const app = express();

app.get("/", (_, res) => {
  res.send("CP 24/7 Bot Online!");
});

app.listen(process.env.PORT || 3000);


/* =========================
   DISCORD CLIENT
========================= */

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


/* =========================
   SETTINGS
========================= */

const PREFIX = "!";

const HEAD_OFFICER_ROLE_ID =
  "1554986440302133268";

const STAFF_ROLE_ID =
  "1554986440302133268";

const EDITOR_ROLE_ID =
  "1554994344560164865";

const LOG_CHANNEL_ID =
  process.env.LOG_CHANNEL_ID;

const INVITE =
  "https://discord.gg/dy26j5aqvA";


/* =========================
   CP 24/7 SERVERS
========================= */

const SERVERS = [
  "Frosty Falls",
  "Penguin Peak",
  "Icy Isles",
  "Snowdrift",
  "Polar Pines",
  "Crystal Cove",
  "Frostbite Bay",
  "Winterwood",
  "Glacier Grove",
  "Arctic Breeze",
  "Snowcap",
  "Frozen Fjord",
  "Chill Valley",
  "Icicle Isle",
  "Blizzard Bay",
  "Frostfall",
  "Penguin Pines",
  "Snowy Summit",
  "Arctic Harbor",
  "Crystal Glacier",
  "Winter Wave",
  "Frosty Harbor",
  "Icebound",
  "Snowstorm",
  "Polar Point"
];


/* =========================
   MONGODB
========================= */

if (!process.env.MONGODB_URI) {
  console.error(
    "❌ MONGODB_URI is missing!"
  );

  process.exit(1);
}

const mongoClient =
  new MongoClient(process.env.MONGODB_URI);

let database;
let stateCollection;

let map = {};
let armies = {};

const defaultMap =
  Object.fromEntries(
    SERVERS.map(server => [
      server,
      "Freeland"
    ])
  );

const defaultSystem = {
  month: new Date().getMonth(),
  history: {}
};


/* =========================
   DATABASE STARTUP
========================= */

async function connectDatabase() {
  try {
    await mongoClient.connect();

    database =
      mongoClient.db(
        process.env.MONGODB_DB ||
        "cp247"
      );

    stateCollection =
      database.collection("botState");

    console.log(
      "✅ Connected to MongoDB Atlas!"
    );

    await loadData();

    console.log(
      "✅ CP 24/7 data loaded from MongoDB!"
    );

  } catch (error) {
    console.error(
      "❌ MongoDB connection failed:"
    );

    console.error(error);

    process.exit(1);
  }
}


/* =========================
   LOAD DATA
========================= */

async function loadData() {
  const mapDocument =
    await stateCollection.findOne({
      _id: "map"
    });

  const armyDocument =
    await stateCollection.findOne({
      _id: "armies"
    });


  /* MAP */

  if (mapDocument?.data) {
    map = mapDocument.data;

    for (const server of SERVERS) {
      if (!map[server]) {
        map[server] = "Freeland";
      }
    }

  } else {
    map = {
      ...defaultMap
    };

    await stateCollection.updateOne(
      { _id: "map" },
      {
        $set: {
          data: map
        }
      },
      { upsert: true }
    );
  }


  /* ARMIES */

  if (armyDocument?.data) {
    armies = armyDocument.data;

  } else {
    armies = {
      _system: {
        ...defaultSystem
      }
    };

    await stateCollection.updateOne(
      { _id: "armies" },
      {
        $set: {
          data: armies
        }
      },
      { upsert: true }
    );
  }


  if (!armies._system) {
    armies._system = {
      ...defaultSystem
    };
  }

  if (!armies._system.history) {
    armies._system.history = {};
  }
}


/* =========================
   SAVE MAP
========================= */

async function saveMap() {
  if (!stateCollection) return;

  await stateCollection.updateOne(
    { _id: "map" },
    {
      $set: {
        data: map,
        updatedAt: new Date()
      }
    },
    {
      upsert: true
    }
  );
}


/* =========================
   SAVE ARMIES
========================= */

async function saveArmies() {
  if (!stateCollection) return;

  await stateCollection.updateOne(
    { _id: "armies" },
    {
      $set: {
        data: armies,
        updatedAt: new Date()
      }
    },
    {
      upsert: true
    }
  );
}


/* =========================
   SAVE EVERYTHING
========================= */

async function save() {
  await Promise.all([
    saveMap(),
    saveArmies()
  ]);
}


/* =========================
   FIND ARMY
========================= */

function army(name) {
  if (!name) return null;

  return Object.keys(armies).find(
    nameInList =>
      nameInList !== "_system" &&
      nameInList.toLowerCase() ===
        name.toLowerCase()
  );
}


/* =========================
   FIND SERVER
========================= */

function server(name) {
  if (!name) return null;

  return SERVERS.find(
    serverName =>
      serverName.toLowerCase() ===
      name.toLowerCase()
  );
}


/* =========================
   STAFF CHECK
========================= */

function staff(message) {
  return message.member?.roles.cache.has(
    STAFF_ROLE_ID
  );
}


/* =========================
   HEAD OFFICER CHECK
========================= */

function officer(message) {
  return message.member?.roles.cache.has(
    HEAD_OFFICER_ROLE_ID
  );
}


/* =========================
   LOGGING
========================= */

async function log(text) {
  if (!LOG_CHANNEL_ID) return;

  const channel =
    client.channels.cache.get(
      LOG_CHANNEL_ID
    );

  if (!channel) return;

  await channel
    .send(text)
    .catch(() => {});
}


/* =========================
   ADD / REMOVE POINTS
========================= */

async function points(name, amount) {
  if (!armies[name]) return;

  armies[name].points =
    (armies[name].points || 0) +
    amount;

  await saveArmies();
}


/* =========================
   BOT READY
========================= */

client.once("ready", async () => {
  console.log(
    `Logged in as ${client.user.tag}`
  );

  const statuses = [
    "https://discord.gg/DdUT2FDCQh",
    "Join Club Penguin 24/7!",
    `${SERVERS.length} CP 24/7 Servers`,
    INVITE
  ];

  let i = 0;

  client.user.setActivity(
    statuses[0]
  );

  setInterval(() => {
    client.user.setActivity(
      statuses[i++ % statuses.length]
    );
  }, 30000);

  console.log(
    `📊 ${Object.keys(armies).filter(
      x => x !== "_system"
    ).length} armies loaded.`
  );
});


/* =========================
   MESSAGES
========================= */

client.on(
  "messageCreate",
  async message => {

    if (message.author.bot) return;

// ==========================================
// CP 24/7 TEMPORARY MAINTENANCE MODE
// ==========================================

const MAINTENANCE_MODE = true;

const MAINTENANCE_ANNOUNCEMENT = `# 📢 PUBLIC SERVICE ANNOUNCEMENT

**Club Penguin 24/7 — Temporary Leave of Absence**

Effective immediately, Club Penguin 24/7 will be going on a temporary leave of absence until ongoing leadership issues have been properly addressed and resolved.

This decision has not been made lightly. Recent leadership difficulties have made it necessary to take a step back and allow time for the situation to be sorted out. Our priority is to ensure that Club Penguin 24/7 can move forward with a stable leadership team, clear communication, and a positive environment for everyone involved.

During this leave, operations and activities may be paused until further notice. We ask that everyone remain respectful, patient, and understanding while these matters are being worked through.

Please understand that this is a temporary leave, not a permanent closure. Further updates will be provided when there is meaningful progress and a clearer path forward.

# Questions or Concerns?

If you have any questions or concerns regarding this announcement or the current leadership situation, please reach out to contact.cp247@proton.me or <@1305679289571606529>

Thank you to everyone who has supported Club Penguin 24/7. We appreciate your patience as we work toward resolving these issues.

— Club Penguin 24/7 Leadership`;

// Put this inside your EXISTING messageCreate handler,
// after: if (message.author.bot) return;

if (MAINTENANCE_MODE && message.content.startsWith('!')) {
    await message.reply({
        content: MAINTENANCE_ANNOUNCEMENT,
        allowedMentions: { repliedUser: false }
    }).catch(console.error);

    return;
}


    /* =========================
       DM REPORTS
    ========================= */

    if (!message.guild) {

      if (
        !message.content
          .toLowerCase()
          .startsWith("!report")
      ) {
        return;
      }

      const report =
        message.content
          .slice(7)
          .trim();

      if (!report) {
        return message.reply(
          "Please send your report after `!report`."
        );
      }

      let found = null;

      for (
        const name of Object.keys(armies)
      ) {

        if (name === "_system")
          continue;

        if (
          report
            .toLowerCase()
            .includes(
              name.toLowerCase()
            )
        ) {
          found = name;
          break;
        }
      }

      if (found) {
        await points(found, 15);
      }

      await message.reply(
        found
          ? `Report received. **${found}** received +15 points.`
          : "Report received. No registered army was detected."
      );

      await log(
        `📋 **Report**\n` +
        `${message.author.tag}\n` +
        `${report}`
      );

      return;
    }


    /* =========================
       PREFIX
    ========================= */

    if (
      !message.content.startsWith(
        PREFIX
      )
    ) {
      return;
    }


    const args =
      message.content
        .slice(PREFIX.length)
        .trim()
        .split(/\s+/);

    const command =
      args.shift()?.toLowerCase();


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
        "test",
        "army",
        "land",
        "battle",
        "invasion",
        "promote",
        "demote",
        "news",
        "report",
        "invite"
      ];

      return message.reply(
        `🧪 **Bot Test**\n\n` +

        `Discord: ${
          client.readyAt
            ? "✅"
            : "❌"
        }\n` +

        `MongoDB: ${
          database
            ? "✅ Connected"
            : "❌"
        }\n` +

        `Map: ${
          map
            ? "✅ Loaded"
            : "❌"
        }\n` +

        `Armies: ${
          armies
            ? "✅ Loaded"
            : "❌"
        }\n` +

        `Commands: ${
          commands.length
        } loaded\n` +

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
            .setTitle(
              "🐧 CP 24/7 Commands"
            )

            .setDescription(

              "`!help`\n" +
              "`!rules`\n" +
              "`!map`\n" +
              "`!armies`\n" +
              "`!top10`\n" +
              "`!lastmonth`\n" +
              "`!test`\n" +
              "`!invite`\n\n" +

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
              "`!news HEADLINE | ARTICLE | AUTHOR | LINK`\n\n" +

              "**Reports**\n" +
              "`!report REPORT`"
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

      const text =
        SERVERS
          .map(
            serverName =>
              `**${serverName}:** ${
                map[serverName] ||
                "Freeland"
              }`
          )
          .join("\n");

      return message.reply({
        embeds: [
          new EmbedBuilder()
            .setTitle(
              "🗺️ CP 24/7 World Map"
            )
            .setDescription(text)
        ]
      });
    }


    /* =========================
       ARMIES
    ========================= */

    if (command === "armies") {

      const list =
        Object.keys(armies)

          .filter(
            name =>
              name !== "_system"
          )

          .map(
            name =>
              `**${name}** — ${
                armies[name].points ||
                0
              } pts`
          )

          .join("\n");

      return message.reply(
        list ||
        "No armies are registered."
      );
    }


    /* =========================
       TOP 10
    ========================= */

    if (command === "top10") {

      const list =
        Object.keys(armies)

          .filter(
            name =>
              name !== "_system"
          )

          .sort(
            (a, b) =>
              (armies[b].points || 0) -
              (armies[a].points || 0)
          )

          .slice(0, 10)

          .map(
            (name, index) =>
              `**${index + 1}. ${name}** — ${
                armies[name].points ||
                0
              }`
          )

          .join("\n");

      return message.reply(
        list ||
        "No armies registered."
      );
    }


    /* =========================
       LAST MONTH
    ========================= */

    if (command === "lastmonth") {

      const history =
        armies._system
          ?.history || {};

      const months =
        Object.keys(history);

      if (!months.length) {

        return message.reply(
          "No previous month data."
        );
      }

      const last =
        history[
          months[
            months.length - 1
          ]
        ];

      return message.reply(

        Object.entries(last)

          .map(
            ([name, points]) =>
              `**${name}** — ${points} pts`
          )

          .join("\n") ||

          "No data."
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

      const action =
        args.shift()?.toLowerCase();


      /* =========================
         REGISTER
      ========================= */

      if (action === "register") {

        const parts =
          args
            .join(" ")
            .split("|")
            .map(
              x => x.trim()
            );

        if (!parts[0]) {

          return message.reply(
            "Usage: `!army register NAME | HEX | LINK | LEADERS`"
          );
        }

        const name =
          parts[0];


        if (army(name)) {

          return message.reply(
            "❌ That army already exists."
          );
        }


        /* =========================
           CREATE DISCORD ROLE
        ========================= */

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

              color:
                parts[1] ||
                "#000000",

              reason:
                `CP 24/7 Army: ${name}`
            });
        }


        /* =========================
           SAVE ARMY
        ========================= */

        armies[name] = {

          points: 1000,

          hex:
            parts[1] ||
            "#000000",

          link:
            parts[2] ||
            "",

          leaders:
            parts[3] ||
            "",

          land: [],

          roleId:
            role.id
        };


        await saveArmies();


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

        const name =
          army(
            args.join(" ")
          );


        if (!name) {

          return message.reply(
            "❌ Army not found."
          );
        }


        const roleId =
          armies[name].roleId;


        const role =
          roleId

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
            .catch(
              () => {}
            );
        }


        delete armies[name];


        /* RETURN LAND TO FREELAND */

        for (
          const serverName of SERVERS
        ) {

          if (
            map[serverName] ===
            name
          ) {

            map[serverName] =
              "Freeland";
          }
        }


        await save();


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


      const parts =
        args
          .join(" ")
          .split("|")
          .map(
            x => x.trim()
          );


      /* =========================
         ADD LAND
      ========================= */

      if (action === "add") {

        const serverName =
          server(parts[0]);


        const armyName =
          army(
            parts
              .slice(1)
              .join(" | ")
          );


        if (!serverName) {

          return message.reply(
            "❌ Invalid server."
          );
        }


        if (!armyName) {

          return message.reply(
            "❌ Invalid army."
          );
        }


        /* REMOVE SERVER FROM OLD ARMY */

        const oldArmy =
          map[serverName];


        if (
          oldArmy &&
          oldArmy !== "Freeland" &&
          armies[oldArmy]
        ) {

          armies[oldArmy].land =
            (
              armies[oldArmy].land ||
              []
            ).filter(
              x =>
                x !==
                serverName
            );
        }


        /* SET NEW OWNER */

        map[serverName] =
          armyName;


        armies[armyName].land ||=
          [];


        if (
          !armies[armyName].land.includes(
            serverName
          )
        ) {

          armies[armyName].land.push(
            serverName
          );
        }


        await save();


        await log(
          `🗺️ ${armyName} captured ${serverName}`
        );


        return message.reply(
          `✅ **${serverName}** is now controlled by **${armyName}**.`
        );
      }


      /* =========================
         REMOVE LAND
      ========================= */

      if (action === "remove") {

        const serverName =
          server(
            parts.join(" ")
          );


        if (!serverName) {

          return message.reply(
            "❌ Invalid server."
          );
        }


        const oldArmy =
          map[serverName];


        if (
          oldArmy !== "Freeland" &&
          armies[oldArmy]?.land
        ) {

          armies[oldArmy].land =
            armies[oldArmy].land.filter(
              x =>
                x !==
                serverName
            );
        }


        map[serverName] =
          "Freeland";


        await save();


        await log(
          `🗺️ ${serverName} returned to Freeland`
        );


        return message.reply(
          `✅ **${serverName}** returned to Freeland.`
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


      const armyName =
        army(
          args.shift()
        );


      const time =
        args.shift();


      const opponent =
        args.join(" ");


      if (
        !armyName ||
        !time ||
        !opponent
      ) {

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

            `**Army:** ${armyName}\n` +

            `**Time:** ${time}\n` +

            `**Opponent:** ${opponent}`
          );


      await message.channel.send({
        embeds: [embed]
      });


      await log(
        `⚔️ Battle: ${armyName} vs ${opponent}`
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


      const armyName =
        army(
          args.shift()
        );


      const time =
        args.shift();


      const serverName =
        server(
          args.join(" ")
        );


      if (
        !armyName ||
        !time ||
        !serverName
      ) {

        return message.reply(
          "`!invasion ARMY TIME SERVER`"
        );
      }


      const embed =
        new EmbedBuilder()

          .setTitle(
            "🚨 Invasion"
          )

          .setDescription(

            `**Army:** ${armyName}\n` +

            `**Time:** ${time}\n` +

            `**Server:** ${serverName}`
          );


      await message.channel.send({
        embeds: [embed]
      });


      await log(
        `🚨 Invasion: ${armyName} → ${serverName}`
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


      const parts =
        args

          .filter(
            x =>
              !x.startsWith("<@")
          )

          .join(" ")

          .split("|")

          .map(
            x => x.trim()
          );


      if (
        !member ||
        !parts[0]
      ) {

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


      const oldRole =
        parts[1]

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
          .catch(
            () => {}
          );
      }


      await member.roles
        .add(newRole)
        .catch(
          () => {}
        );


      await log(

        `${
          command === "promote"
            ? "⬆️"
            : "⬇️"
        } ` +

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
      ] =
        args
          .join(" ")
          .split("|")
          .map(
            x => x.trim()
          );


      if (
        !headline ||
        !article
      ) {

        return message.reply(
          "`!news HEADLINE | ARTICLE | AUTHOR | LINK`"
        );
      }


      const embed =
        new EmbedBuilder()

          .setTitle(
            `📰 ${headline}`
          )

          .setDescription(
            article
          )

          .setFooter({
            text:
              `By ${
                author ||
                message.author.username
              }`
          });


      if (
        link &&
        link.startsWith("http")
      ) {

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

      return message.reply(
        INVITE
      );
    }
  }
);


/* =========================
   MEMBER JOIN
========================= */

client.on(
  "guildMemberAdd",
  member => {

    log(
      `📥 **Joined:** ${member.user.tag}`
    );
  }
);


/* =========================
   MEMBER LEAVE
========================= */

client.on(
  "guildMemberRemove",
  member => {

    log(
      `📤 **Left:** ${member.user.tag}`
    );
  }
);


/* =========================
   MESSAGE DELETE
========================= */

client.on(
  "messageDelete",
  message => {

    if (
      !message.author?.bot
    ) {

      log(

        `🗑️ **Deleted:** ${
          message.author?.tag ||
          "Unknown"
        }\n` +

        `${message.content || ""}`
      );
    }
  }
);


/* =========================
   MESSAGE EDIT
========================= */

client.on(
  "messageUpdate",
  (oldMessage, newMessage) => {

    if (
      oldMessage.author?.bot ||
      oldMessage.content ===
        newMessage.content
    ) {

      return;
    }


    log(

      `✏️ **Edited:** ${
        oldMessage.author?.tag
      }\n` +

      `Before: ${
        oldMessage.content
      }\n` +

      `After: ${
        newMessage.content
      }`
    );
  }
);


/* =========================
   MONTHLY RESET
========================= */

setInterval(
  async () => {

    if (!database) return;


    const month =
      new Date().getMonth();


    if (
      armies._system.month ===
      month
    ) {

      return;
    }


    const snapshot = {};


    for (
      const name of
      Object.keys(armies)
    ) {

      if (
        name !== "_system"
      ) {

        snapshot[name] =
          armies[name].points ||
          0;
      }
    }


    const year =
      new Date().getFullYear();


    const key =
      `${year}-${month}`;


    armies._system.history ||=
      {};


    armies._system.history[key] =
      snapshot;


    armies._system.month =
      month;


    for (
      const name of
      Object.keys(armies)
    ) {

      if (
        name !== "_system"
      ) {

        armies[name].points =
          1000;
      }
    }


    await saveArmies();


    await log(
      "🔄 Monthly CP 24/7 points reset. All armies are back to 1000 points."
    );


    console.log(
      "🔄 Monthly points reset completed."
    );

  },

  60000
);


/* =========================
   START DATABASE + BOT
========================= */

async function start() {

  try {

    await connectDatabase();

    await client.login(
      process.env.TOKEN
    );

  } catch (error) {

    console.error(
      "❌ Failed to start bot:"
    );

    console.error(error);

    process.exit(1);
  }
}


/* =========================
   TOKEN CHECK
========================= */

if (!process.env.TOKEN) {

  console.error(
    "❌ TOKEN is missing!"
  );

  process.exit(1);
}


start();
