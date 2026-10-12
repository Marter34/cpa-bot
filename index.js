
require("dotenv").config();

const {
  Client,
  GatewayIntentBits,
  Partials,
  EmbedBuilder,
  ActivityType,
} = require("discord.js");

const express = require("express");
const { MongoClient } = require("mongodb");

/* =====================================
   CONFIGURATION
===================================== */

const PREFIX = "!";
const PORT = Number(process.env.PORT) || 3000;
const DB_NAME = process.env.MONGODB_DB || "cp247";

const HEAD_OFFICER_ROLE_ID = "1554986440302133268";
const STAFF_ROLE_ID = "1554986440302133268";
const EDITOR_ROLE_ID = "1554994344560164865";

const LOG_CHANNEL_ID = process.env.LOG_CHANNEL_ID || "";
const INVITE = "https://discord.gg/dy26j5aqvA";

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
  "Polar Point",
];

if (!process.env.MONGODB_URI) {
  console.error("Missing MONGODB_URI environment variable.");
  process.exit(1);
}

if (!process.env.DISCORD_TOKEN) {
  console.error("Missing DISCORD_TOKEN environment variable.");
  process.exit(1);
}

/* =====================================
   CLIENTS
===================================== */

const app = express();

const mongoClient = new MongoClient(
  process.env.MONGODB_URI,
  { serverSelectionTimeoutMS: 15000 }
);

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent,
    GatewayIntentBits.GuildMembers,
    GatewayIntentBits.DirectMessages,
  ],
  partials: [Partials.Channel],
});

/* =====================================
   DATABASE STATE
===================================== */

let database = null;
let stateCollection = null;
let newsCollection = null;
let databaseReady = false;

const defaultMap = Object.fromEntries(
  SERVERS.map(name => [name, "Freeland"])
);

let map = { ...defaultMap };

let armies = {
  _system: {
    month: new Date().getMonth(),
    history: {},
  },
};

/* =====================================
   HTTP API
===================================== */

app.use((req, res, next) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");

  if (req.method === "OPTIONS") {
    return res.sendStatus(204);
  }

  next();
});

app.get("/", (_req, res) => {
  res.json({
    success: true,
    service: "Club Penguin 24/7 API",
    database: databaseReady ? "connected" : "starting",
  });
});

/* WORLD MAP API */

app.get("/api/map", async (_req, res) => {
  if (!databaseReady) {
    return res.status(503).json({
      success: false,
      error: "Database is still starting",
    });
  }

  try {
    const document = await stateCollection.findOne({
      _id: "map",
    });

    const savedMap = document?.data || map;

    const servers = SERVERS.map(name => {
      const value = savedMap[name];

      // Support older map values stored as objects.
      const owner =
        typeof value === "string"
          ? value
          : value?.owner || "Freeland";

      return { name, owner };
    });

    return res.json({
      success: true,
      servers,
      updatedAt: document?.updatedAt || null,
    });
  } catch (error) {
    console.error("Map API error:", error);

    return res.status(500).json({
      success: false,
      error: "Unable to load the world map",
    });
  }
});

/* ARMIES API */

app.get("/api/armies", async (_req, res) => {
  if (!databaseReady) {
    return res.status(503).json({
      success: false,
      error: "Database is still starting",
    });
  }

  try {
    const document = await stateCollection.findOne({
      _id: "armies",
    });

    const savedArmies = document?.data || armies;

    const list = Object.entries(savedArmies)
      .filter(([name, value]) =>
        name !== "_system" &&
        value &&
        typeof value === "object"
      )
      .map(([name, data]) => ({
        name,
        points: Number(data.points ?? 1000),
        hex: data.hex || "#000000",
        link: data.link || "",
        leaders: data.leaders || "",
        land: Array.isArray(data.land) ? data.land : [],
      }))
      .sort((a, b) => b.points - a.points);

    return res.json({
      success: true,
      armies: list,
      updatedAt: document?.updatedAt || null,
    });
  } catch (error) {
    console.error("Armies API error:", error);

    return res.status(500).json({
      success: false,
      error: "Unable to load army rankings",
    });
  }
});

/* NEWS API */

app.get("/api/news", async (_req, res) => {
  if (!databaseReady) {
    return res.status(503).json({
      success: false,
      error: "News database is still starting",
    });
  }

  try {
    const posts = await newsCollection
      .find({})
      .sort({ publishedAt: -1, createdAt: -1 })
      .limit(100)
      .toArray();

    return res.json({
      success: true,
      news: posts.map(post => ({
        id: String(post._id),
        headline: post.headline || "Untitled",
        article: post.article || post.report || "",
        author: post.author || "CP 24/7 News",
        link: post.link || "",
        thumbnail: post.thumbnail || "",
        publishedAt:
          post.publishedAt || post.createdAt || null,
      })),
    });
  } catch (error) {
    console.error("News API error:", error);

    return res.status(500).json({
      success: false,
      error: "Unable to load news",
    });
  }
});

/* =====================================
   DATABASE FUNCTIONS
===================================== */

async function loadData() {
  const [mapDocument, armyDocument] =
    await Promise.all([
      stateCollection.findOne({ _id: "map" }),
      stateCollection.findOne({ _id: "armies" }),
    ]);

  map = {
    ...defaultMap,
    ...(mapDocument?.data || {}),
  };

  const savedArmies = armyDocument?.data || {};

  // Convert an older array format to the object format.
  if (Array.isArray(savedArmies)) {
    armies = {};

    for (const item of savedArmies) {
      if (item?.name) {
        const { name, ...data } = item;
        armies[name] = data;
      }
    }
  } else {
    armies = { ...savedArmies };
  }

  if (!armies._system) {
    armies._system = {
      month: new Date().getMonth(),
      history: {},
    };
  }

  if (!armies._system.history) {
    armies._system.history = {};
  }

  await Promise.all([
    stateCollection.updateOne(
      { _id: "map" },
      {
        $set: {
          data: map,
          updatedAt: new Date(),
        },
      },
      { upsert: true }
    ),

    stateCollection.updateOne(
      { _id: "armies" },
      {
        $set: {
          data: armies,
          updatedAt: new Date(),
        },
      },
      { upsert: true }
    ),
  ]);

  console.log("Map and army data loaded.");
}

async function connectDatabase() {
  await mongoClient.connect();

  database = mongoClient.db(DB_NAME);
  stateCollection = database.collection("botState");
  newsCollection = database.collection("news");

  await loadData();

  databaseReady = true;

  console.log("MongoDB connected and data loaded.");
}

async function saveMap() {
  if (!databaseReady) {
    throw new Error("Database is not ready.");
  }

  await stateCollection.updateOne(
    { _id: "map" },
    {
      $set: {
        data: map,
        updatedAt: new Date(),
      },
    },
    { upsert: true }
  );
}

async function saveArmies() {
  if (!databaseReady) {
    throw new Error("Database is not ready.");
  }

  await stateCollection.updateOne(
    { _id: "armies" },
    {
      $set: {
        data: armies,
        updatedAt: new Date(),
      },
    },
    { upsert: true }
  );
}

/* =====================================
   HELPER FUNCTIONS
===================================== */

function isOfficer(member) {
  return Boolean(
    member?.roles?.cache?.has(HEAD_OFFICER_ROLE_ID)
  );
}

function isStaff(member) {
  return Boolean(
    member?.roles?.cache?.has(STAFF_ROLE_ID) ||
    isOfficer(member)
  );
}

function isEditor(member) {
  return Boolean(
    member?.roles?.cache?.has(EDITOR_ROLE_ID) ||
    isOfficer(member)
  );
}

function findArmy(name) {
  if (!name) return null;

  return Object.keys(armies).find(
    key =>
      key !== "_system" &&
      key.toLowerCase() === name.trim().toLowerCase()
  ) || null;
}

function findServer(name) {
  if (!name) return null;

  return SERVERS.find(
    item => item.toLowerCase() === name.trim().toLowerCase()
  ) || null;
}

function armyList() {
  return Object.entries(armies)
    .filter(([name, data]) =>
      name !== "_system" &&
      data &&
      typeof data === "object"
    )
    .map(([name, data]) => ({
      name,
      ...data,
      points: Number(data.points ?? 1000),
    }));
}

async function logAction(content) {
  if (!LOG_CHANNEL_ID) return;

  try {
    const channel =
      await client.channels.fetch(LOG_CHANNEL_ID);

    if (channel?.isTextBased()) {
      await channel.send({
        content: String(content).slice(0, 1900),
      });
    }
  } catch (error) {
    console.error("Logging error:", error.message);
  }
}

function requireDatabase(message) {
  if (databaseReady) return false;

  message.reply(
    "The database is still connecting. Please try again shortly."
  ).catch(console.error);

  return true;
}

function helpEmbed() {
  return new EmbedBuilder()
    .setColor(0x3498db)
    .setTitle("CP 24/7 Bot Commands")
    .setDescription("Available commands for Club Penguin 24/7.")
    .addFields(
      {
        name: "General",
        value:
          "`!help` `!rules` `!map` `!armies` `!top10` `!lastmonth` `!invite` `!latestnews`",
      },
      {
        name: "Army and Map — Staff",
        value:
          "`!army register <name>`\n" +
          "`!army remove <name>`\n" +
          "`!land add <server> | <army>`\n" +
          "`!land remove <server>`\n" +
          "`!points <add|remove|set> <amount> <army>`",
      },
      {
        name: "Results — Staff",
        value:
          "`!battle <win|loss|draw> <army>`\n" +
          "`!tournament <participate|win|runnerup> <army>`\n" +
          "`!invasion <success|defend> <army>`",
      },
      {
        name: "Moderation and Staff",
        value:
          "`!promote @user` `!demote @user`\n" +
          "`!warn @user <reason>`\n" +
          "`!kick @user <reason>`\n" +
          "`!ban @user <reason>`\n" +
          "`!news <headline> | <report>` (Editors)\n" +
          "`!statusreport` (Head Officers)",
      }
    )
    .setFooter({
      text: "CP 24/7 • Use commands responsibly.",
    });
}

/* =====================================
   DISCORD READY
===================================== */

client.once("ready", () => {
  console.log(`Logged in as ${client.user.tag}`);

  client.user.setPresence({
    activities: [
      {
        name: "Club Penguin 24/7",
        type: ActivityType.Watching,
      },
    ],
    status: "online",
  });
});

/* =====================================
   COMMAND HANDLER
===================================== */

client.on("messageCreate", async message => {
  if (message.author.bot || !message.guild) return;
  if (!message.content.startsWith(PREFIX)) return;

  const args = message.content
    .slice(PREFIX.length)
    .trim()
    .split(/\s+/);

  const command = (args.shift() || "").toLowerCase();
  if (!command) return;

  try {
    /* HELP */

    if (command === "help") {
      return message.reply({
        embeds: [helpEmbed()],
      });
    }

    /* INVITE */

    if (command === "invite") {
      return message.reply(`Join CP 24/7: ${INVITE}`);
    }

    /* RULES */

    if (command === "rules") {
      const embed = new EmbedBuilder()
        .setColor(0xe74c3c)
        .setTitle("CP 24/7 Rules")
        .setDescription([
          "**Server Rules**",
          "1. Treat everyone respectfully.",
          "2. No harassment, threats, or discrimination.",
          "3. No spam or malicious links.",
          "4. Follow staff instructions and Discord's Terms of Service.",
          "",
          "**Battle Rules**",
          "1. Follow rules agreed upon before a battle.",
          "2. Do not fake attendance or results.",
          "3. Staff may review disputed results.",
          "",
          "**Map Rules**",
          "1. Only authorized staff may change ownership.",
          "2. Do not claim servers for an unregistered army.",
          "3. Report map errors to staff.",
        ].join("\n"));

      return message.reply({ embeds: [embed] });
    }

    /* STATUS REPORT */

    if (command === "statusreport") {
      if (!isOfficer(message.member)) {
        return message.reply(
          "Only Head Officers can use this command."
        );
      }

      const newsCount = databaseReady
        ? await newsCollection.countDocuments({})
        : 0;

      const embed = new EmbedBuilder()
        .setColor(0x3498db)
        .setTitle("CP 24/7 Bot Status")
        .addFields(
          {
            name: "MongoDB",
            value: databaseReady ? "Connected" : "Disconnected",
            inline: true,
          },
          {
            name: "Registered Armies",
            value: String(armyList().length),
            inline: true,
          },
          {
            name: "Registered Servers",
            value: String(SERVERS.length),
            inline: true,
          },
          {
            name: "News Reports",
            value: String(newsCount),
            inline: true,
          }
        )
        .setTimestamp();

      return message.reply({ embeds: [embed] });
    }

    /* COMMANDS BELOW REQUIRE DATABASE */

    if (
      [
        "map", "armies", "top10", "lastmonth",
        "army", "land", "points", "battle",
        "tournament", "invasion", "news", "latestnews",
      ].includes(command) &&
      requireDatabase(message)
    ) {
      return;
    }

    /* WORLD MAP */

    if (command === "map") {
      const description = SERVERS.map(
        name => `**${name}** — ${map[name] || "Freeland"}`
      ).join("\n");

      return message.reply({
        embeds: [
          new EmbedBuilder()
            .setColor(0x3498db)
            .setTitle("CP 24/7 World Map")
            .setDescription(description.slice(0, 4000)),
        ],
      });
    }

    /* ARMY LISTS */

    if (
      command === "armies" ||
      command === "top10" ||
      command === "lastmonth"
    ) {
      let list = armyList();
      let title = "Registered Armies";

      if (command === "top10") {
        title = "CP 24/7 — Top 10 Armies";
        list = list
          .sort((a, b) => b.points - a.points)
          .slice(0, 10);
      } else if (command === "lastmonth") {
        title = "Previous Month's Army Scores";
        list = list
          .filter(item =>
            typeof item.lastMonthPoints === "number"
          )
          .sort(
            (a, b) => b.lastMonthPoints - a.lastMonthPoints
          )
          .slice(0, 10);
      } else {
        list.sort((a, b) => b.points - a.points);
      }

      const description = list.length
        ? list.map((item, index) => {
            const score = command === "lastmonth"
              ? item.lastMonthPoints
              : item.points;

            return `**${index + 1}. ${item.name}** — ${score} points`;
          }).join("\n")
        : "No armies are currently registered.";

      return message.reply({
        embeds: [
          new EmbedBuilder()
            .setColor(0x2ecc71)
            .setTitle(title)
            .setDescription(description.slice(0, 4000)),
        ],
      });
    }

    /* REGISTER / REMOVE ARMY */

    if (command === "army") {
      if (!isStaff(message.member)) {
        return message.reply(
          "You need the staff role to manage armies."
        );
      }

      const action = (args.shift() || "").toLowerCase();
      const name = args.join(" ").trim();

      if (!["register", "remove"].includes(action) || !name) {
        return message.reply(
          "Usage: `!army register <name>` or `!army remove <name>`"
        );
      }

      const existing = findArmy(name);

      if (action === "register") {
        if (existing) {
          return message.reply("That army is already registered.");
        }

        armies[name] = {
          points: 1000,
          lastMonthPoints: null,
          hex: "#000000",
          link: "",
          leaders: "",
          land: [],
          registeredBy: message.author.id,
          registeredAt: new Date().toISOString(),
        };

        await saveArmies();
        await logAction(
          `Army registered: **${name}** by ${message.author.tag}`
        );

        return message.reply(
          `Successfully registered **${name}** with 1000 points.`
        );
      }

      if (!existing) {
        return message.reply("I couldn't find that army.");
      }

      delete armies[existing];

      for (const serverName of SERVERS) {
        if (
          String(map[serverName]).toLowerCase() ===
          existing.toLowerCase()
        ) {
          map[serverName] = "Freeland";
        }
      }

      await Promise.all([saveArmies(), saveMap()]);
      await logAction(`Army removed: **${existing}**`);

      return message.reply(
        `Successfully removed **${existing}**.`
      );
    }

    /* MAP OWNERSHIP */

    if (command === "land") {
      if (!isStaff(message.member)) {
        return message.reply(
          "You need the staff role to manage the world map."
        );
      }

      const action = (args.shift() || "").toLowerCase();
      const input = args.join(" ").trim();

      if (action === "add") {
        const parts = input.split("|");

        if (parts.length !== 2) {
          return message.reply(
            "Usage: `!land add <server name> | <army name>`"
          );
        }

        const serverName = findServer(parts[0]);
        const armyName = findArmy(parts[1]);

        if (!serverName) {
          return message.reply(
            `Server not found. Available servers: ${SERVERS.join(", ")}`
          );
        }

        if (!armyName) {
          return message.reply("That army is not registered.");
        }

        const previous = map[serverName] || "Freeland";
        map[serverName] = armyName;

        await saveMap();
        await logAction(
          `Map updated: ${serverName} assigned to ${armyName}. Previous owner: ${previous}.`
        );

        return message.reply(
          `**${serverName}** is now owned by **${armyName}**.`
        );
      }

      if (action === "remove") {
        const serverName = findServer(input);

        if (!serverName) {
          return message.reply(
            "Server not found. Check `!map` for the server list."
          );
        }

        map[serverName] = "Freeland";
        await saveMap();

        return message.reply(
          `**${serverName}** is now unclaimed.`
        );
      }

      return message.reply(
        "Usage: `!land add <server> | <army>` or `!land remove <server>`"
      );
    }

    /* POINTS AND RESULTS */

    if (
      ["points", "battle", "tournament", "invasion"].includes(command)
    ) {
      if (!isStaff(message.member)) {
        return message.reply(
          "You need the staff role to record results."
        );
      }

      let targetName;
      let change;

      if (command === "points") {
        const action = (args.shift() || "").toLowerCase();
        const amount = Number(args.shift());
        targetName = findArmy(args.join(" "));

        if (
          !["add", "remove", "set"].includes(action) ||
          !Number.isFinite(amount) ||
          amount < 0 ||
          !targetName
        ) {
          return message.reply(
            "Usage: `!points <add|remove|set> <amount> <army name>`"
          );
        }

        const oldPoints = Number(
          armies[targetName].points ?? 1000
        );

        const newPoints =
          action === "add" ? oldPoints + amount :
          action === "remove" ? oldPoints - amount :
          amount;

        armies[targetName].points = newPoints;
        change = newPoints - oldPoints;
      } else {
        const result = (args.shift() || "").toLowerCase();
        targetName = findArmy(args.join(" "));

        const changes =
          command === "battle"
            ? { win: 10, loss: -5, draw: 3, tie: 3 }
            : command === "tournament"
              ? {
                  participate: 10,
                  win: 30,
                  runnerup: 15,
                  "runner-up": 15,
                }
              : {
                  success: 15,
                  defend: 10,
                  defense: 10,
                };

        if (!(result in changes) || !targetName) {
          return message.reply(
            `Invalid result or army. Check \`!help\` for usage.`
          );
        }

        change = changes[result];

        armies[targetName].points =
          Number(armies[targetName].points ?? 1000) + change;
      }

      await saveArmies();
      await logAction(
        `${command}: ${targetName}, ${change >= 0 ? "+" : ""}${change} points. Staff: ${message.author.tag}`
      );

      return message.reply(
        `**${targetName}** now has **${armies[targetName].points} points** (${change >= 0 ? "+" : ""}${change}).`
      );
    }

    /* PROMOTE / DEMOTE */

    if (command === "promote" || command === "demote") {
      if (!isOfficer(message.member)) {
        return message.reply(
          "Only Head Officers can promote or demote staff."
        );
      }

      const target = message.mentions.members.first();

      if (!target) {
        return message.reply(`Usage: \`!${command} @user\``);
      }

      if (command === "demote" && target.id === message.author.id) {
        return message.reply("You cannot demote yourself.");
      }

      const role = message.guild.roles.cache.get(STAFF_ROLE_ID);

      if (!role) {
        return message.reply(
          "The configured staff role could not be found."
        );
      }

      if (command === "promote") {
        if (target.roles.cache.has(role.id)) {
          return message.reply("That member already has the staff role.");
        }

        await target.roles.add(role);
      } else {
        if (!target.roles.cache.has(role.id)) {
          return message.reply("That member does not have the staff role.");
        }

        await target.roles.remove(role);
      }

      await logAction(
        `${target.user.tag} ${command}d by ${message.author.tag}.`
      );

      return message.reply(
        `${target} has been ${command === "promote" ? "promoted to" : "removed from"} staff.`
      );
    }

    /* NEWS PUBLISHING */

    if (command === "news") {
      if (!isEditor(message.member)) {
        return message.reply(
          "You need the Editor role to publish news."
        );
      }

      const input = args.join(" ");
      const separator = input.indexOf("|");

      if (separator < 1) {
        return message.reply(
          "Usage: `!news <headline> | <report>`"
        );
      }

      const headline = input.slice(0, separator).trim();
      const article = input.slice(separator + 1).trim();

      if (!headline || !article) {
        return message.reply(
          "Please provide both a headline and report."
        );
      }

      const publishedAt = new Date();

      await newsCollection.insertOne({
        headline,
        article,
        report: article,
        author: message.author.tag,
        authorId: message.author.id,
        link: "",
        thumbnail: "",
        publishedAt,
        createdAt: publishedAt,
      });

      await logAction(
        `News published by ${message.author.tag}: ${headline}`
      );

      return message.reply({
        content: "News report published:",
        embeds: [
          new EmbedBuilder()
            .setColor(0x3498db)
            .setTitle(headline.slice(0, 256))
            .setDescription(article.slice(0, 4000))
            .addFields({
              name: "Reported by",
              value: message.author.tag.slice(0, 1024),
            })
            .setTimestamp(publishedAt)
            .setFooter({ text: "CP 24/7 News" }),
        ],
      });
    }

    /* VIEW NEWS */

    if (command === "latestnews") {
      const posts = await newsCollection
        .find({})
        .sort({ publishedAt: -1, createdAt: -1 })
        .limit(10)
        .toArray();

      if (!posts.length) {
        return message.reply("There are no news reports yet.");
      }

      const description = posts.map((post, index) => {
        const date = post.publishedAt || post.createdAt;
        const dateText = date
          ? new Date(date).toLocaleDateString()
          : "Unknown date";

        return (
          `**${index + 1}. ${post.headline || "Untitled"}**\n` +
          `${post.article || post.report || ""}\n` +
          `*${dateText}*`
        );
      }).join("\n\n").slice(0, 4000);

      return message.reply({
        embeds: [
          new EmbedBuilder()
            .setColor(0x3498db)
            .setTitle("Latest CP 24/7 News")
            .setDescription(description),
        ],
      });
    }

    /* WARN / KICK / BAN */

    if (["warn", "kick", "ban"].includes(command)) {
      if (!isStaff(message.member)) {
        return message.reply(
          "You need the staff role to moderate members."
        );
      }

      const target = message.mentions.members.first();
      const reason = args.slice(1).join(" ").trim() ||
        "No reason provided.";

      if (!target) {
        return message.reply(
          `Usage: \`!${command} @user <reason>\``
        );
      }

      if (
        target.id === message.author.id ||
        target.id === message.guild.ownerId ||
        target.user.bot
      ) {
        return message.reply(
          "That action cannot be used on this member."
        );
      }

      if (command === "warn") {
        try {
          await target.send(
            `You have received a warning in **${message.guild.name}**.\nReason: ${reason}`
          );
        } catch (_) {
          // The member may have direct messages disabled.
        }

        await logAction(
          `Member warned: ${target.user.tag}. Reason: ${reason}. Staff: ${message.author.tag}.`
        );

        return message.reply(
          `${target} has been warned. Reason: ${reason}`
        );
      }

      if (command === "kick") {
        if (!target.kickable) {
          return message.reply(
            "I cannot kick that member. Check my permissions and role hierarchy."
          );
        }

        await target.kick(reason);
      } else {
        if (!target.bannable) {
          return message.reply(
            "I cannot ban that member. Check my permissions and role hierarchy."
          );
        }

        await target.ban({ reason });
      }

      await logAction(
        `${command.toUpperCase()}: ${target.user.tag}. Reason: ${reason}. Staff: ${message.author.tag}.`
      );

      return message.reply(
        `${target.user.tag} has been ${command}ed.`
      );
    }

    /* UNKNOWN COMMAND */

    return message.reply(
      `Unknown command: \`${command}\`. Use \`${PREFIX}help\`.`
    );
  } catch (error) {
    console.error(
      `Command error [${command}] by ${message.author.tag}:`,
      error
    );

    try {
      await message.reply(
        "That command failed. The exact error has been recorded in the Render logs."
      );
    } catch (replyError) {
      console.error("Unable to send error reply:", replyError);
    }
  }
});

/* =====================================
   START SERVICES
===================================== */

// Start HTTP immediately so Render health checks can reach it.
app.listen(PORT, "0.0.0.0", () => {
  console.log(`HTTP server listening on port ${PORT}`);
});

// Connect the database. API and database-dependent commands
// report that the database is starting until loading finishes.
connectDatabase().catch(error => {
  databaseReady = false;
  console.error("MongoDB startup failed:", error);
});

// Connect Discord independently of MongoDB startup.
client.login(process.env.DISCORD_TOKEN).catch(error => {
  console.error("Discord login failed:", error);
});
