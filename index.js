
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
   WEB SERVER AND WEBSITE API
========================= */

const app = express();

app.use((req, res, next) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");

  if (req.method === "OPTIONS") {
    return res.sendStatus(204);
  }

  next();
});

app.get("/", (req, res) => {
  res.send("CP 24/7 Bot Online!");
});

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

const MAINTENANCE_MODE = true;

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
  console.error("MONGODB_URI is missing!");
  process.exit(1);
}

const mongoClient =
  new MongoClient(process.env.MONGODB_URI);

let database;
let stateCollection;
let newsCollection;

let map = {};
let armies = {};

const defaultMap = Object.fromEntries(
  SERVERS.map(server => [server, "Freeland"])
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

    database = mongoClient.db(
      process.env.MONGODB_DB || "cp247"
    );

    stateCollection = database.collection("botState");
    newsCollection = database.collection("news");

    console.log("Connected to MongoDB Atlas!");

    await loadData();

    console.log("CP 24/7 data loaded successfully!");
  } catch (error) {
    console.error("MongoDB connection failed:", error);
    process.exit(1);
  }
}

/* =========================
   LOAD DATA
========================= */

async function loadData() {
  const mapDocument = await stateCollection.findOne({
    _id: "map"
  });

  const armyDocument = await stateCollection.findOne({
    _id: "armies"
  });

  if (mapDocument?.data) {
    map = { ...mapDocument.data };

    for (const serverName of SERVERS) {
      if (!map[serverName]) {
        map[serverName] = "Freeland";
      }
    }
  } else {
    map = { ...defaultMap };

    await stateCollection.updateOne(
      { _id: "map" },
      { $set: { data: map } },
      { upsert: true }
    );
  }

  if (armyDocument?.data) {
    armies = { ...armyDocument.data };
  } else {
    armies = {
      _system: { ...defaultSystem }
    };

    await stateCollection.updateOne(
      { _id: "armies" },
      { $set: { data: armies } },
      { upsert: true }
    );
  }

  if (!armies._system) {
    armies._system = { ...defaultSystem };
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
    { upsert: true }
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
    { upsert: true }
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
   WEBSITE API: WORLD MAP
========================= */

app.get("/api/map", async (req, res) => {
  try {
    if (!stateCollection) {
      return res.status(503).json({
        error: "Database is still starting"
      });
    }

    const document = await stateCollection.findOne({
      _id: "map"
    });

    const currentMap = document?.data || map;

    const servers = SERVERS.map(name => ({
      name,
      owner: currentMap[name] || "Freeland"
    }));

    return res.json({
      success: true,
      servers,
      updatedAt: document?.updatedAt || null
    });
  } catch (error) {
    console.error("Website map API error:", error);

    return res.status(500).json({
      error: "Unable to load the world map"
    });
  }
});

/* =========================
   WEBSITE API ROUTES
========================= */

// LIVE WORLD MAP
app.get("/api/map", async (req, res) => {
  try {
    if (!stateCollection) {
      return res.status(503).json({
        success: false,
        error: "Database is still starting"
      });
    }

    const document = await stateCollection.findOne({ _id: "map" });
    const currentMap = document?.data || map;

    const servers = SERVERS.map(name => ({
      name,
      owner: currentMap[name] || "Freeland"
    }));

    return res.json({
      success: true,
      servers,
      updatedAt: document?.updatedAt || null
    });
  } catch (error) {
    console.error("Website map API error:", error);

    return res.status(500).json({
      success: false,
      error: "Unable to load the world map"
    });
  }
});

// REGISTERED ARMIES AND POINTS
app.get("/api/armies", async (req, res) => {
  try {
    if (!stateCollection) {
      return res.status(503).json({
        success: false,
        error: "Database is still starting"
      });
    }

    const document = await stateCollection.findOne({ _id: "armies" });
    const currentArmies = document?.data || armies;

    const list = Object.entries(currentArmies)
      .filter(([name]) => name !== "_system")
      .map(([name, data]) => ({
        name,
        points: Number(data.points) || 0,
        hex: data.hex || "#000000",
        link: data.link || "",
        leaders: data.leaders || "",
        land: Array.isArray(data.land) ? data.land : []
      }))
      .sort((a, b) => b.points - a.points);

    return res.json({
      success: true,
      armies: list,
      updatedAt: document?.updatedAt || null
    });
  } catch (error) {
    console.error("Website armies API error:", error);

    return res.status(500).json({
      success: false,
      error: "Unable to load army rankings"
    });
  }
});

// PUBLISHED NEWS FOR THE WEBSITE
app.get("/api/news", async (req, res) => {
  try {
    if (!newsCollection) {
      return res.status(503).json({
        success: false,
        error: "News database is still starting"
      });
    }

    const posts = await newsCollection
      .find({})
      .sort({ publishedAt: -1 })
      .limit(100)
      .toArray();

    const news = posts.map(post => ({
      id: post._id.toString(),
      headline: post.headline || "Untitled",
      article: post.article || "",
      author: post.author || "CP 24/7 News",
      link: post.link || "",
      thumbnail: post.thumbnail || "",
      publishedAt: post.publishedAt || null
    }));

    return res.json({
      success: true,
      news
    });
  } catch (error) {
    console.error("Website news API error:", error);

    return res.status(500).json({
      success: false,
      error: "Unable to load news"
    });
  }
});


/* =========================
   FIND ARMY
========================= */

function army(name) {
  if (!name) return null;

  return Object.keys(armies).find(
    nameInList =>
      nameInList !== "_system" &&
      nameInList.toLowerCase() === name.toLowerCase()
  );
}

/* =========================
   FIND SERVER
========================= */

function server(name) {
  if (!name) return null;

  return SERVERS.find(
    serverName =>
      serverName.toLowerCase() === name.toLowerCase()
  );
}

/* =========================
   STAFF PERMISSIONS
========================= */

function staff(message) {
  return message.member?.roles.cache.has(STAFF_ROLE_ID);
}

function officer(message) {
  return message.member?.roles.cache.has(HEAD_OFFICER_ROLE_ID);
}

/* =========================
   LOGGING
========================= */

async function log(text) {
  if (!LOG_CHANNEL_ID) return;

  const channel = client.channels.cache.get(LOG_CHANNEL_ID);

  if (!channel) return;

  await channel.send(text).catch(() => {});
}

/* =========================
   ADD / REMOVE POINTS
========================= */

async function points(name, amount) {
  if (!armies[name]) return;

  armies[name].points =
    (Number(armies[name].points) || 0) + amount;

  await saveArmies();
        }

/* =========================
   DISCORD BOT STARTUP
========================= */

client.once("ready", () => {
  console.log(`Logged in as ${client.user.tag}`);

  client.user.setPresence({
    activities: [
      {
        name: "Club Penguin 24/7 is shut down",
        type: 3
      }
    ],
    status: "dnd"
  });

  console.log("Shutdown status activated.");
});

/* =========================
   MAINTENANCE ANNOUNCEMENT
========================= */

const MAINTENANCE_ANNOUNCEMENT = `📢 PUBLIC SERVICE ANNOUNCEMENT

**Club Penguin 24/7 — Temporary Leave of Absence**

Effective immediately, Club Penguin 24/7 will be going on a temporary leave of absence until ongoing leadership issues have been properly addressed and resolved.

This decision has not been made lightly. Recent leadership difficulties have made it necessary to take a step back and allow time for the situation to be sorted out. Our priority is to ensure that Club Penguin 24/7 can move forward with a stable leadership team, clear communication, and a positive environment for everyone involved.

During this leave, operations and activities may be paused until further notice. We ask that everyone remain respectful, patient, and understanding while these matters are being worked through.

Please understand that this is a temporary leave, not a permanent closure. Further updates will be provided when there is meaningful progress and a clearer path forward.

**Questions or Concerns?**

If you have any questions or concerns regarding this announcement or the current leadership situation, please reach out to contact.cp247@proton.me

Thank you to everyone who has supported Club Penguin 24/7. We appreciate your patience as we work toward resolving these issues.

— Club Penguin 24/7 Leadership`;

/* =========================
   MESSAGE HANDLER
========================= */

client.on("messageCreate", async message => {
  try {
    if (message.author.bot) return;

    /* =========================
       TEMPORARY MAINTENANCE MODE
    ========================= */

    if (
      MAINTENANCE_MODE &&
      message.guild &&
      message.content.startsWith(PREFIX) &&
      !message.member?.roles.cache.has(
        HEAD_OFFICER_ROLE_ID
      )
    ) {
      await message.reply({
        content: MAINTENANCE_ANNOUNCEMENT,
        allowedMentions: {
          repliedUser: false
        }
      }).catch(console.error);

      return;
    }

    /* =========================
       PRIVATE REPORTS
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
        if (name === "_system") continue;

        if (
          report.toLowerCase().includes(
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
       COMMAND PARSING
    ========================= */

    if (!message.content.startsWith(PREFIX)) {
      return;
    }

    const args = message.content
      .slice(PREFIX.length)
      .trim()
      .split(/\s+/);

    const command = args.shift()?.toLowerCase();

    // More commands will be added in Section 4.
  
    /* =========================
       TEST
    ========================= */

    if (command === "test") {
      const commands = [
        "help", "rules", "map", "armies",
        "top10", "lastmonth", "test", "army",
        "land", "battle", "invasion",
        "promote", "demote", "news",
        "report", "invite"
      ];

      return message.reply(
        `🧪 **CP 24/7 Bot Test**\n\n` +
        `Discord: ${client.readyAt ? "✅ Online" : "❌ Offline"}\n` +
        `MongoDB: ${database ? "✅ Connected" : "❌ Disconnected"}\n` +
        `Map: ${Object.keys(map).length ? "✅ Loaded" : "❌ Empty"}\n` +
        `Armies: ${Object.keys(armies).filter(n => n !== "_system").length} registered\n` +
        `Commands: ${commands.length} listed\n` +
        `Logging: ${LOG_CHANNEL_ID ? "Configured" : "Not configured"}`
      );
    }

    /* =========================
       HELP
    ========================= */

    if (command === "help") {
      return message.reply({
        embeds: [
          new EmbedBuilder()
            .setTitle("CP 24/7 Commands")
            .setDescription(
              "**General**\n" +
              "`!help` — Show commands\n" +
              "`!rules` — View rules\n" +
              "`!map` — View server ownership\n" +
              "`!armies` — List registered armies\n" +
              "`!top10` — View top 10 armies\n" +
              "`!lastmonth` — Previous monthly results\n" +
              "`!test` — Check bot status\n" +
              "`!invite` — Get the server invite\n\n" +
              "**Staff Commands**\n" +
              "`!army register NAME | HEX | LINK | LEADERS`\n" +
              "`!army remove NAME`\n" +
              "`!land add SERVER | ARMY`\n" +
              "`!land remove SERVER`\n" +
              "`!battle ARMY TIME OPPONENT`\n" +
              "`!invasion ARMY TIME SERVER`\n" +
              "`!promote @USER NEW | OLD`\n" +
              "`!demote @USER NEW | OLD`\n" +
              "`!news HEADLINE | ARTICLE | AUTHOR | LINK`\n\n" +
              "**Reports**\n" +
              "DM the bot using `!report YOUR REPORT`."
            )
        ]
      });
    }

    /* =========================
       RULES
    ========================= */

    if (command === "rules") {
      return message.reply(
        "**Club Penguin 24/7 Rules**\n\n" +
        "1. Respect all members and staff.\n" +
        "2. No spam or fake announcements.\n" +
        "3. No cheating or exploiting battle mechanics.\n" +
        "4. Battles must be scheduled and announced properly.\n" +
        "5. State the exact server and room for battles.\n" +
        "6. Respect map ownership and staff decisions.\n" +
        "7. No instant takeovers or unfair ownership changes.\n" +
        "8. Give everyone a fair opportunity to participate.\n" +
        "9. Do not submit false attendance or event reports.\n" +
        "10. Staff decisions must be handled respectfully."
      );
    }

    /* =========================
       WORLD MAP
    ========================= */

    if (command === "map") {
      const description = SERVERS
        .map(name => {
          const owner = map[name] || "Freeland";
          return `**${name}:** ${owner}`;
        })
        .join("\n");

      return message.reply({
        embeds: [
          new EmbedBuilder()
            .setTitle("CP 24/7 World Map")
            .setDescription(description)
            .setFooter({
              text: "Ownership is managed by Head Officers."
            })
        ]
      });
    }

    /* =========================
       ARMY LIST
    ========================= */

    if (command === "armies") {
      const list = Object.keys(armies)
        .filter(name => name !== "_system")
        .sort(
          (a, b) =>
            (Number(armies[b].points) || 0) -
            (Number(armies[a].points) || 0)
        )
        .map(
          name =>
            `**${name}** — ${Number(armies[name].points) || 0} points`
        )
        .join("\n");

      return message.reply(
        list || "No armies are currently registered."
      );
    }

    /* =========================
       TOP 10 RANKINGS
    ========================= */

    if (command === "top10") {
      const list = Object.keys(armies)
        .filter(name => name !== "_system")
        .sort(
          (a, b) =>
            (Number(armies[b].points) || 0) -
            (Number(armies[a].points) || 0)
        )
        .slice(0, 10)
        .map(
          (name, index) =>
            `**${index + 1}. ${name}** — ${Number(armies[name].points) || 0} points`
        )
        .join("\n");

      return message.reply(
        list || "No armies are registered yet."
      );
    }

    /* =========================
       LAST MONTH'S RESULTS
    ========================= */

    if (command === "lastmonth") {
      const history = armies._system?.history || {};
      const months = Object.keys(history).sort();

      if (!months.length) {
        return message.reply(
          "No previous monthly results are available."
        );
      }

      const latestMonth = months[months.length - 1];
      const results = history[latestMonth];

      const description = Object.entries(results || {})
        .sort((a, b) => Number(b[1]) - Number(a[1]))
        .map(
          ([name, score]) => `**${name}** — ${score} points`
        )
        .join("\n");

      return message.reply(
        `**Previous Results (${latestMonth})**\n\n` +
        (description || "No results recorded.")
      );
    }

    /* =========================
       INVITE
    ========================= */

    if (command === "invite") {
      return message.reply(
        `Join the CP 24/7 Discord server: ${INVITE}`
      );
    }

    // Section 5 will add army registration and removal.
 
    /* =========================
       ARMY MANAGEMENT
    ========================= */

    if (command === "army") {
      if (!staff(message)) {
        return message.reply("You need the staff role to manage armies.");
      }

      const action = args.shift()?.toLowerCase();

      /* =========================
         REGISTER ARMY
      ========================= */

      if (action === "register") {
        const parts = args.join(" ").split("|").map(x => x.trim());

        const name = parts[0];
        const hex = parts[1] || "#000000";
        const link = parts[2] || "";
        const leaders = parts[3] || "";

        if (!name) {
          return message.reply(
            "Usage: `!army register NAME | HEX | LINK | LEADERS`"
          );
        }

        if (army(name)) {
          return message.reply("That army is already registered.");
        }

        if (!/^#[0-9a-fA-F]{6}$/.test(hex)) {
          return message.reply(
            "Please provide a valid hex color, such as `#3498DB`."
          );
        }

        let role = message.guild.roles.cache.find(
          r => r.name.toLowerCase() === name.toLowerCase()
        );

        if (!role) {
          try {
            role = await message.guild.roles.create({
              name,
              color: hex,
              reason: `CP 24/7 Army registration: ${name}`
            });
          } catch (error) {
            console.error("Could not create army role:", error);
            return message.reply(
              "I couldn't create the army role. Check my Manage Roles permission and role position."
            );
          }
        }

        armies[name] = {
          points: 1000,
          hex,
          link,
          leaders,
          land: [],
          roleId: role.id
        };

        try {
          await saveArmies();
        } catch (error) {
          console.error("Could not save army:", error);
          delete armies[name];

          return message.reply(
            "The army could not be saved to MongoDB. Please check the database connection."
          );
        }

        await log(`Army registered: ${name} | Role ID: ${role.id}`);

        return message.reply(
          `Army registered successfully!\n\n` +
          `**Name:** ${name}\n` +
          `**Starting points:** 1,000\n` +
          `**Color:** ${hex}\n` +
          `**Leaders:** ${leaders || "Not specified"}\n` +
          `**Role:** <@&${role.id}>`
        );
      }

      /* =========================
         REMOVE ARMY
      ========================= */

      if (action === "remove") {
        const name = army(args.join(" "));

        if (!name) {
          return message.reply("I couldn't find that registered army.");
        }

        const roleId = armies[name].roleId;

        const role = roleId
          ? message.guild.roles.cache.get(roleId)
          : message.guild.roles.cache.find(
              r => r.name.toLowerCase() === name.toLowerCase()
            );

        if (role) {
          try {
            await role.delete(`CP 24/7 Army removed: ${name}`);
          } catch (error) {
            console.error("Could not delete army role:", error);

            return message.reply(
              "I couldn't delete the army role. Check my Manage Roles permission and role position. The army has not been removed."
            );
          }
        }

        const previousArmy = armies[name];

        delete armies[name];

        // Return the army's land to Freeland.
        for (const serverName of SERVERS) {
          if (map[serverName] === name) {
            map[serverName] = "Freeland";
          }
        }

        try {
          await save();
        } catch (error) {
          console.error("Could not save army removal:", error);

          armies[name] = previousArmy;

          return message.reply(
            "The removal could not be saved. Check MongoDB and review the map before trying again."
          );
        }

        await log(`Army removed: ${name}`);

        return message.reply(
          `**${name}** has been removed, and its land has been returned to Freeland.`
        );
      }

      return message.reply(
        "Use `!army register NAME | HEX | LINK | LEADERS` or `!army remove NAME`."
      );
    }

    // Section 6 will add map and land management.
  
    /* =========================
       LAND MANAGEMENT
    ========================= */

    if (command === "land") {
      if (!officer(message)) {
        return message.reply(
          "Only Head Officers can manage server ownership."
        );
      }

      const action = args.shift()?.toLowerCase();

      const parts = args
        .join(" ")
        .split("|")
        .map(value => value.trim());

      /* =========================
         ADD OR TRANSFER LAND
      ========================= */

      if (action === "add") {
        const serverName = server(parts[0]);
        const armyName = army(parts.slice(1).join(" | "));

        if (!serverName) {
          return message.reply(
            "Invalid server. Check the 25 registered server names."
          );
        }

        if (!armyName) {
          return message.reply(
            "Invalid army. Register the army first."
          );
        }

        const previousOwner = map[serverName] || "Freeland";

        // Change ownership in the world map.
        map[serverName] = armyName;

        // Keep the army's land list synchronized.
        for (const name of Object.keys(armies)) {
          if (name === "_system") continue;

          if (!Array.isArray(armies[name].land)) {
            armies[name].land = [];
          }

          armies[name].land =
            armies[name].land.filter(
              landName => landName !== serverName
            );
        }

        if (!Array.isArray(armies[armyName].land)) {
          armies[armyName].land = [];
        }

        if (!armies[armyName].land.includes(serverName)) {
          armies[armyName].land.push(serverName);
        }

        try {
          await save();
        } catch (error) {
          console.error("Could not save land ownership:", error);

          return message.reply(
            "The ownership change could not be saved. Check MongoDB and review the map."
          );
        }

        await log(
          `Land ownership changed: ${serverName} | ${previousOwner} → ${armyName}`
        );

        return message.reply(
          `**${serverName}** now belongs to **${armyName}**.\n` +
          `Previous owner: **${previousOwner}**`
        );
      }

      /* =========================
         REMOVE LAND
      ========================= */

      if (action === "remove") {
        const serverName = server(parts.join(" | "));

        if (!serverName) {
          return message.reply(
            "Invalid server. Check the registered server names."
          );
        }

        const previousOwner = map[serverName] || "Freeland";

        map[serverName] = "Freeland";

        for (const name of Object.keys(armies)) {
          if (name === "_system") continue;

          if (Array.isArray(armies[name].land)) {
            armies[name].land =
              armies[name].land.filter(
                landName => landName !== serverName
              );
          }
        }

        try {
          await save();
        } catch (error) {
          console.error("Could not save land removal:", error);

          return message.reply(
            "The ownership change could not be saved. Check MongoDB and review the map."
          );
        }

        await log(
          `Land returned to Freeland: ${serverName} | Previous owner: ${previousOwner}`
        );

        return message.reply(
          `**${serverName}** has been returned to Freeland.`
        );
      }

      return message.reply(
        "Use `!land add SERVER | ARMY` or `!land remove SERVER`."
      );
    }

    // Section 7 will add event scheduling and staff promotion commands.
    
    /* =========================
       BATTLE SCHEDULING
    ========================= */

    if (command === "battle") {
      if (!staff(message)) {
        return message.reply("Staff only.");
      }

      const parts = args.join(" ").split("|").map(x => x.trim());

      if (parts.length < 3 || parts.some(x => !x)) {
        return message.reply(
          "Usage: `!battle ARMY | DATE AND TIME | OPPONENT`"
        );
      }

      const [armyName, time, opponent] = parts;
      const registeredArmy = army(armyName);

      if (!registeredArmy) {
        return message.reply("That army is not registered.");
      }

      try {
        const event = await message.guild.scheduledEvents.create({
          name: `${registeredArmy} vs ${opponent}`,
          scheduledStartTime: new Date(time),
          scheduledEndTime: new Date(
            new Date(time).getTime() + 60 * 60 * 1000
          ),
          privacyLevel: 2,
          entityType: 3,
          entityMetadata: {
            location: "Club Penguin 24/7"
          },
          description:
            `Scheduled battle\nArmy: ${registeredArmy}\nOpponent: ${opponent}`
        });

        await log(`Battle event created: ${event.name}`);

        return message.reply(
          `Battle event created: **${event.name}**\n${event.url}`
        );
      } catch (error) {
        console.error("Battle event error:", error);

        return message.reply(
          "I couldn't create the event. Check the date/time and my Manage Events permission."
        );
      }
    }

    /* =========================
       INVASION SCHEDULING
    ========================= */

    if (command === "invasion") {
      if (!staff(message)) {
        return message.reply("Staff only.");
      }

      const parts = args.join(" ").split("|").map(x => x.trim());

      if (parts.length < 3 || parts.some(x => !x)) {
        return message.reply(
          "Usage: `!invasion ARMY | DATE AND TIME | SERVER`"
        );
      }

      const [armyName, time, serverInput] = parts;
      const registeredArmy = army(armyName);
      const serverName = server(serverInput);
      const start = new Date(time);

      if (!registeredArmy) {
        return message.reply("That army is not registered.");
      }

      if (!serverName) {
        return message.reply("That server is not on the CP 24/7 map.");
      }

      if (Number.isNaN(start.getTime()) || start <= new Date()) {
        return message.reply(
          "Enter a valid future date and time, such as `2026-12-01T20:00:00Z`."
        );
      }

      try {
        const event = await message.guild.scheduledEvents.create({
          name: `${registeredArmy} invasion — ${serverName}`,
          scheduledStartTime: start,
          scheduledEndTime: new Date(start.getTime() + 60 * 60 * 1000),
          privacyLevel: 2,
          entityType: 3,
          entityMetadata: {
            location: serverName
          },
          description:
            `Scheduled invasion\nArmy: ${registeredArmy}\nTarget server: ${serverName}`
        });

        await log(`Invasion event created: ${event.name}`);

        return message.reply(
          `Invasion event created: **${event.name}**\n${event.url}`
        );
      } catch (error) {
        console.error("Invasion event error:", error);

        return message.reply(
          "I couldn't create the event. Check the date/time and my Manage Events permission."
        );
      }
    }

    /* =========================
       PROMOTE / DEMOTE
    ========================= */

    if (command === "promote" || command === "demote") {
      if (!officer(message)) {
        return message.reply("Only Head Officers can change staff roles.");
      }

      const target = message.mentions.members.first();
      const parts = args.join(" ").split("|").map(x => x.trim());

      if (!target || parts.length < 2 || !parts[0] || !parts[1]) {
        return message.reply(
          `Usage: \`!${command} @USER NEW ROLE ID | OLD ROLE ID\``
        );
      }

      const newRole = message.guild.roles.cache.get(parts[0]);
      const oldRole = message.guild.roles.cache.get(parts[1]);

      if (!newRole || !oldRole) {
        return message.reply(
          "I couldn't find one of those roles. Use the Discord role IDs."
        );
      }

      try {
        await target.roles.add(newRole);
        await target.roles.remove(oldRole);

        await log(
          `${command.toUpperCase()}: ${target.user.tag} | ${oldRole.name} → ${newRole.name}`
        );

        return message.reply(
          `${target} has been ${command === "promote" ? "promoted" : "demoted"} from **${oldRole.name}** to **${newRole.name}**.`
        );
      } catch (error) {
        console.error("Role change error:", error);

        return message.reply(
          "I couldn't update the roles. Check my Manage Roles permission and role hierarchy."
        );
      }
    }

    /* =========================
       NEWS PUBLISHING
    ========================= */

if (command === "news") {
  if (!message.member?.roles.cache.has(EDITOR_ROLE_ID)) {
    return message.reply(
      "Only the Editor-in-Chief can publish news."
    );
  }

  const input = message.content.slice(PREFIX.length).trim();
  const fields = input.slice("news".length).trim()
    .split("|")
    .map(field => field.trim());

  const [headline, article, author, link = "", thumbnail = ""] = fields;

  if (!headline || !article || !author) {
    return message.reply(
      "Usage: `!news HEADLINE | ARTICLE | AUTHOR | LINK | THUMBNAIL_URL`\n" +
      "The link and thumbnail are optional."
    );
  }

  function validWebUrl(value) {
    if (!value) return null;

    try {
      const url = new URL(value);
      if (url.protocol === "https:" || url.protocol === "http:") {
        return url.href;
      }
    } catch (_) {}

    return null;
  }

  const articleUrl = validWebUrl(link);
  const thumbnailUrl = validWebUrl(thumbnail);

  if (link && !articleUrl) {
    return message.reply(
      "The article link must be a valid HTTP or HTTPS URL."
    );
  }

  if (thumbnail && !thumbnailUrl) {
    return message.reply(
      "The thumbnail must be a valid HTTP or HTTPS image URL."
    );
  }

  const embed = new EmbedBuilder()
    .setColor("#3498DB")
    .setTitle(headline.slice(0, 256))
    .setDescription(article.slice(0, 4000))
    .setAuthor({ name: author.slice(0, 256) })
    .setFooter({ text: "Club Penguin 24/7 News" })
    .setTimestamp();

  if (articleUrl) {
    embed.setURL(articleUrl);
  }

  if (thumbnailUrl) {
    embed.setThumbnail(thumbnailUrl);
  }

  try {
    // Publish the news post in the channel where the command was run.
    await message.channel.send({ embeds: [embed] });

    // Also record the published news post in the configured log channel.

if (command === "news") {
  if (!message.member?.roles.cache.has(EDITOR_ROLE_ID)) {
    return message.reply(
      "Only the Editor-in-Chief can publish news."
    );
  }

  if (!newsCollection) {
    return message.reply("The news database is not ready yet.");
  }

  const input = message.content.slice(PREFIX.length).trim();
  const fields = input.slice("news".length).trim()
    .split("|")
    .map(field => field.trim());

  const [headline, article, author, link = "", thumbnail = ""] = fields;

  if (!headline || !article || !author) {
    return message.reply(
      "Usage: `!news HEADLINE | ARTICLE | AUTHOR | LINK | THUMBNAIL_URL`\n" +
      "The link and thumbnail are optional."
    );
  }

  function validWebUrl(value) {
    if (!value) return null;

    try {
      const url = new URL(value);
      if (url.protocol === "https:" || url.protocol === "http:") {
        return url.href;
      }
    } catch (_) {}

    return null;
  }

  const articleUrl = validWebUrl(link);
  const thumbnailUrl = validWebUrl(thumbnail);

  if (link && !articleUrl) {
    return message.reply("The article link must be a valid HTTP or HTTPS URL.");
  }

  if (thumbnail && !thumbnailUrl) {
    return message.reply("The thumbnail must be a valid HTTP or HTTPS URL.");
  }

  const publishedAt = new Date();

  const newsPost = {
    headline: headline.slice(0, 256),
    article: article.slice(0, 10000),
    author: author.slice(0, 256),
    link: articleUrl || "",
    thumbnail: thumbnailUrl || "",
    publishedAt,
    publishedBy: message.author.tag
  };

  const embed = new EmbedBuilder()
    .setColor("#3498DB")
    .setTitle(newsPost.headline)
    .setDescriptionif (command === "news") {
  if (!message.member.roles.cache.has(EDITOR_IN_CHIEF_ROLE_ID)) {
    return message.reply("Only the Editor-in-Chief can publish news.");
  }

  const input = args.join(" ");
  const parts = input.split("|").map(part => part.trim());

  const headline = parts[0] || "";
  const article = parts[1] || "";
  const author = parts[2] || message.author.username;
  const link = parts[3] || "";
  const thumbnail = parts[4] || "";

  if (!headline || !article) {
    return message.reply(
      "Usage: !news HEADLINE | ARTICLE | AUTHOR | LINK | THUMBNAIL_URL"
    );
  }

  if (!newsCollection) {
    return message.reply("The news database is not ready yet.");
  }

  const articleUrl = validWebUrl(link);
  const thumbnailUrl = validWebUrl(thumbnail);

  if (link && !articleUrl) {
    return message.reply(
      "The article link must be a valid HTTP or HTTPS URL."
    );
  }

  if (thumbnail && !thumbnailUrl) {
    return message.reply(
      "The thumbnail must be a valid HTTP or HTTPS URL."
    );
  }

  const publishedAt = new Date();

  const newsPost = {
    headline: headline.slice(0, 256),
    article: article.slice(0, 10000),
    author: author.slice(0, 256),
    link: articleUrl || "",
    thumbnail: thumbnailUrl || "",
    publishedAt,
    publishedBy: message.author.tag
  };

  const embed = new EmbedBuilder()
    .setColor("#3498DB")
    .setTitle(newsPost.headline)
/* =========================
       PUBLISH NEWS
    ========================= */

    if (command === "news") {
      if (!message.member?.roles.cache.has(EDITOR_ROLE_ID)) {
        return message.reply(
          "Only the Editor-in-Chief can publish news."
        );
      }

      if (!newsCollection) {
        return message.reply("The news database is not ready yet.");
      }

      const input = message.content.slice(PREFIX.length).trim();
      const fields = input
        .slice("news".length)
        .trim()
        .split("|")
        .map(field => field.trim());

      const [headline, article, author, link = "", thumbnail = ""] = fields;

      if (!headline || !article || !author) {
        return message.reply(
          "Usage: !news HEADLINE | ARTICLE | AUTHOR | LINK | THUMBNAIL_URL"
        );
      }

      const validWebUrl = value => {
        if (!value) return null;

        try {
          const url = new URL(value);
          if (url.protocol === "https:" || url.protocol === "http:") {
            return url.href;
          }
        } catch (_) {}

        return null;
      };

      const articleUrl = validWebUrl(link);
      const thumbnailUrl = validWebUrl(thumbnail);

      if (link && !articleUrl) {
        return message.reply("The article link must be a valid HTTP or HTTPS URL.");
      }

      if (thumbnail && !thumbnailUrl) {
        return message.reply("The thumbnail must be a valid HTTP or HTTPS URL.");
      }

      const publishedAt = new Date();

      const newsPost = {
        headline: headline.slice(0, 256),
        article: article.slice(0, 10000),
        author: author.slice(0, 256),
        link: articleUrl || "",
        thumbnail: thumbnailUrl || "",
        publishedAt,
        publishedBy: message.author.tag
      };

      const embed = new EmbedBuilder()
        .setColor("#3498DB")
        .setTitle(newsPost.headline)
        .setDescription(newsPost.article.slice(0, 4000))
        .setAuthor({ name: newsPost.author })
        .setFooter({ text: "Club Penguin 24/7 News" })
        .setTimestamp(publishedAt);

      if (articleUrl) embed.setURL(articleUrl);
      if (thumbnailUrl) embed.setThumbnail(thumbnailUrl);

      try {
        const result = await newsCollection.insertOne(newsPost);

        try {
          await message.channel.send({ embeds: [embed] });
        } catch (publishError) {
          await newsCollection.deleteOne({ _id: result.insertedId });
          throw publishError;
        }

        await log({
          content: `News published by ${message.author.tag}`,
          embeds: [embed]
        });

        await message.reply("News published and saved for the website!");
      } catch (error) {
        console.error("News publishing error:", error);
        await message.reply(
          "I couldn't save or publish the news. Check the bot logs for details."
        ).catch(() => {});
      }

      return;
    }

    // End of command handling.
  } catch (error) {
    console.error("Command handler error:", error);

    if (message.guild) {
      await message.reply(
        "An unexpected error occurred while processing that command."
      ).catch(() => {});
    }
  }
});

/* =========================
   START WEB SERVER
========================= */

const PORT = process.env.PORT || 3000;

app.listen(PORT, "0.0.0.0", () => {
  console.log(`CP 24/7 website API listening on port ${PORT}`);
});

/* =========================
   START BOT AND DATABASE
========================= */

async function startBot() {
  try {
    await connectDatabase();

    if (!process.env.DISCORD_TOKEN) {
      throw new Error("DISCORD_TOKEN is missing from environment variables.");
    }

    await client.login(process.env.DISCORD_TOKEN);

    console.log("CP 24/7 bot startup complete.");
  } catch (error) {
    console.error("Bot startup failed:", error);
    process.exit(1);
  }
}

startBot();
