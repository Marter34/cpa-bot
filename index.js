
require("dotenv").config();

const {
  Client,
  GatewayIntentBits,
  Partials,
  EmbedBuilder,
  ActivityType,
  GuildScheduledEventEntityType,
  GuildScheduledEventPrivacyLevel
} = require("discord.js");

const express = require("express");
const { MongoClient } = require("mongodb");

/* =========================
   SETTINGS
========================= */

const PREFIX = "!";
const HEAD_OFFICER_ROLE_ID = "1554986440302133268";
const STAFF_ROLE_ID = "1554986440302133268";
const EDITOR_ROLE_ID = "1554994344560164865";
const LOG_CHANNEL_ID = process.env.LOG_CHANNEL_ID;
const INVITE = "https://discord.gg/dy26j5aqvA";
const MAINTENANCE_MODE = true;

const MAINTENANCE_ANNOUNCEMENT = `📢 PUBLIC SERVICE ANNOUNCEMENT

**Club Penguin 24/7 — Temporary Leave of Absence**

Club Penguin 24/7 is temporarily pausing operations until ongoing leadership issues have been addressed.

Activities may remain paused until further notice. This is a temporary leave, not a permanent closure.

**Questions or concerns?**
Contact contact.cp247@proton.me

Thank you for your patience.

— Club Penguin 24/7 Leadership`;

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
   WEBSITE SERVER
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

app.get("/", (_req, res) => {
  res.send("CP 24/7 Bot Online!");
});

/* =========================
   MONGODB
========================= */

if (!process.env.MONGODB_URI) {
  console.error("MONGODB_URI is missing!");
  process.exit(1);
}

const mongoClient = new MongoClient(
  process.env.MONGODB_URI
);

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
   DATABASE CONNECTION
========================= */

async function connectDatabase() {
  await mongoClient.connect();

  database = mongoClient.db(
    process.env.MONGODB_DB || "cp247"
  );

  stateCollection = database.collection("botState");
  newsCollection = database.collection("news");

  console.log("Connected to MongoDB Atlas!");

  await loadData();

  console.log("CP 24/7 data loaded successfully!");
}

/* =========================
   LOAD SAVED DATA
========================= */

async function loadData() {
  const [mapDocument, armyDocument] =
    await Promise.all([
      stateCollection.findOne({ _id: "map" }),
      stateCollection.findOne({ _id: "armies" })
    ]);

  map = mapDocument?.data
    ? { ...defaultMap, ...mapDocument.data }
    : { ...defaultMap };

  armies = armyDocument?.data
    ? { ...armyDocument.data }
    : { _system: { ...defaultSystem } };

  if (!armies._system) {
    armies._system = { ...defaultSystem };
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
          updatedAt: new Date()
        }
      },
      { upsert: true }
    ),

    stateCollection.updateOne(
      { _id: "armies" },
      {
        $set: {
          data: armies,
          updatedAt: new Date()
        }
      },
      { upsert: true }
    )
  ]);
}

/* =========================
   SAVE FUNCTIONS
========================= */

async function saveMap() {
  if (!stateCollection) {
    throw new Error("Database is not ready.");
  }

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

async function saveArmies() {
  if (!stateCollection) {
    throw new Error("Database is not ready.");
  }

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

async function save() {
  await Promise.all([
    saveMap(),
    saveArmies()
  ]);
}

/* =========================
   WEBSITE API: WORLD MAP
========================= */

app.get("/api/map", async (_req, res) => {
  try {
    if (!stateCollection) {
      return res.status(503).json({
        success: false,
        error: "Database is still starting"
      });
    }

    const document = await stateCollection.findOne({
      _id: "map"
    });

    const currentMap = document?.data || map;

    return res.json({
      success: true,
      servers: SERVERS.map(name => ({
        name,
        owner: currentMap[name] || "Freeland"
      })),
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

/* =========================
   WEBSITE API: ARMIES
========================= */

app.get("/api/armies", async (_req, res) => {
  try {
    if (!stateCollection) {
      return res.status(503).json({
        success: false,
        error: "Database is still starting"
      });
    }

    const document = await stateCollection.findOne({
      _id: "armies"
    });

    const currentArmies = document?.data || armies;

    const list = Object.entries(currentArmies)
      .filter(([name]) => name !== "_system")
      .map(([name, data]) => ({
        name,
        points: Number(data.points) || 0,
        hex: data.hex || "#000000",
        link: data.link || "",
        leaders: data.leaders || "",
        land: Array.isArray(data.land)
          ? data.land
          : []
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

/* =========================
   WEBSITE API: NEWS
========================= */

app.get("/api/news", async (_req, res) => {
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

    return res.json({
      success: true,
      news: posts.map(post => ({
        id: post._id.toString(),
        headline: post.headline || "Untitled",
        article: post.article || "",
        author: post.author || "CP 24/7 News",
        link: post.link || "",
        thumbnail: post.thumbnail || "",
        publishedAt: post.publishedAt || null
      }))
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
   HELPER FUNCTIONS
========================= */

function army(name) {
  if (!name) return null;

  return Object.keys(armies).find(
    item =>
      item !== "_system" &&
      item.toLowerCase() === name.trim().toLowerCase()
  ) || null;
}

function server(name) {
  if (!name) return null;

  return SERVERS.find(
    item =>
      item.toLowerCase() === name.trim().toLowerCase()
  ) || null;
}

function staff(message) {
  return Boolean(
    message.member?.roles.cache.has(STAFF_ROLE_ID)
  );
}

function officer(message) {
  return Boolean(
    message.member?.roles.cache.has(HEAD_OFFICER_ROLE_ID)
  );
}

async function log(payload) {
  if (!LOG_CHANNEL_ID) return;

  try {
    const channel =
      await client.channels.fetch(LOG_CHANNEL_ID);

    if (channel?.isTextBased()) {
      await channel.send(payload);
    }
  } catch (error) {
    console.error("Logging failed:", error.message);
  }
}

async function points(name, amount) {
  const registeredArmy = army(name);

  if (!registeredArmy) return false;

  armies[registeredArmy].points =
    (Number(armies[registeredArmy].points) || 0) +
    amount;

  await saveArmies();

  return true;
}

function validWebUrl(value) {
  if (!value) return null;

  try {
    const url = new URL(value);

    if (
      url.protocol === "https:" ||
      url.protocol === "http:"
    ) {
      return url.href;
    }
  } catch (_) {}

  return null;
}

/* =========================
   BOT READY EVENT
========================= */

client.once("ready", () => {
  console.log(`Logged in as ${client.user.tag}`);

  client.user.setPresence({
    activities: [
      {
        name: "Club Penguin 24/7 is on leave",
        type: ActivityType.Watching
      }
    ],
    status: "dnd"
  });

  console.log("Shutdown status activated.");
});

/* =========================
   MESSAGE HANDLER
   SECTION 2 CONTINUES HERE
========================= */

client.on("messageCreate", async message => {
  try {
    if (message.author.bot) return;
  
    if (MAINTENANCE_MODE && !isOfficer(message.member)) {
      if (message.content.startsWith(PREFIX)) {
        const attemptedCommand = message.content.slice(PREFIX.length).trim().split(/\s+/)[0]?.toLowerCase();

        if (attemptedCommand !== "help") {
          return message.reply(MAINTENANCE_PSA);
        }
      }
    }

    // Send a direct message to all head officers with the current status.
    if (message.content === `${PREFIX}statusreport`) {
      if (!isOfficer(message.member)) {
        return message.reply("You need the Head Officer role to use this command.");
      }

      const report = new EmbedBuilder()
        .setColor(0x3498db)
        .setTitle("CP 24/7 Bot Status")
        .setDescription("Status report requested by staff.")
        .addFields(
          { name: "Maintenance Mode", value: MAINTENANCE_MODE ? "Enabled" : "Disabled", inline: true },
          { name: "MongoDB", value: db ? "Connected" : "Disconnected", inline: true },
          { name: "Registered Armies", value: String(armies.length), inline: true },
          { name: "Registered Servers", value: String(map.length), inline: true },
          { name: "News Reports", value: String(news.length), inline: true }
        )
        .setTimestamp();

      await message.reply({ embeds: [report] });
      return;
    }

    if (!message.content.startsWith(PREFIX)) return;

    const args = message.content.slice(PREFIX.length).trim().split(/\s+/);
    const command = (args.shift() || "").toLowerCase();

    if (!command) return;

    // HELP
    if (command === "help") {
      const embed = new EmbedBuilder()
        .setColor(0x3498db)
        .setTitle("CP 24/7 Bot Commands")
        .setDescription(
          MAINTENANCE_MODE
            ? "The bot is currently on temporary leave. Most public commands are paused."
            : "Available commands for CP 24/7."
        )
        .addFields(
          {
            name: "General",
            value: [
              "`!help` — Show this help menu",
              "`!rules` — View server rules",
              "`!map` — View the CP 24/7 world map",
              "`!armies` — List registered armies",
              "`!top10` — View the current top 10 armies",
              "`!lastmonth` — View the previous month's scores",
              "`!invite` — Get the server invite"
            ].join("\n")
          },
          {
            name: "Army Management",
            value: [
              "`!army register <name>` — Register an army (staff)",
              "`!army remove <name>` — Remove an army (staff)",
              "`!land add <server> <army>` — Assign land (staff)",
              "`!land remove <server>` — Remove land assignment (staff)"
            ].join("\n")
          },
          {
            name: "Staff",
            value: [
              "`!promote @user` — Give a staff role (Head Officers)",
              "`!demote @user` — Remove a staff role (Head Officers)",
              "`!news <headline> | <report>` — Publish a news report (Editors)"
            ].join("\n")
          }
        )
        .setFooter({ text: "CP 24/7 • Use commands responsibly." });

      return message.reply({ embeds: [embed] });
    }

    // INVITE
    if (command === "invite") {
      return message.reply(`Join CP 24/7: ${INVITE}`);
    }

    // RULES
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
          "1. Follow the rules agreed upon before the battle.",
          "2. Do not fake attendance or results.",
          "3. Staff may review disputed results.",
          "",
          "**Map Rules**",
          "1. Only authorized staff may change server ownership.",
          "2. Do not claim servers on behalf of an unregistered army.",
          "3. Report map errors to staff."
        ].join("\n"));

      return message.reply({ embeds: [embed] });
    }

    // MAP
    if (command === "map") {
      const embed = new EmbedBuilder()
        .setColor(0x3498db)
        .setTitle("CP 24/7 World Map")
        .setDescription(
          map.length
            ? map.map(server => {
                const owner = server.owner || "Unclaimed";
                return `**${server.name}** — ${owner}`;
              }).join("\n")
            : "The map has not been loaded yet."
        )
        .setFooter({ text: "CP 24/7 World Map" });

      return message.reply({ embeds: [embed] });
    }

    // ARMIES
    if (command === "armies") {
      const embed = new EmbedBuilder()
        .setColor(0x2ecc71)
        .setTitle("Registered Armies")
        .setDescription(
          armies.length
            ? armies.map(army => `**${army.name}** — ${army.points ?? 1000} points`).join("\n")
            : "No armies are currently registered."
        );

      return message.reply({ embeds: [embed] });
    }

    // TOP 10 ARMIES
    if (command === "top10") {
      const sorted = [...armies]
        .sort((a, b) => (b.points ?? 1000) - (a.points ?? 1000))
        .slice(0, 10);

      const embed = new EmbedBuilder()
        .setColor(0xf1c40f)
        .setTitle("CP 24/7 — Top 10 Armies")
        .setDescription(
          sorted.length
            ? sorted.map((army, index) =>
                `**${index + 1}. ${army.name}** — ${army.points ?? 1000} points`
              ).join("\n")
            : "No armies are registered yet."
        );

      return message.reply({ embeds: [embed] });
    }

    // PREVIOUS MONTH'S SCORES
    if (command === "lastmonth") {
      const previousScores = armies
        .filter(army => typeof army.lastMonthPoints === "number")
        .sort((a, b) => b.lastMonthPoints - a.lastMonthPoints)
        .slice(0, 10);

      const embed = new EmbedBuilder()
        .setColor(0x9b59b6)
        .setTitle("Previous Month's Army Scores")
        .setDescription(
          previousScores.length
            ? previousScores.map((army, index) =>
                `**${index + 1}. ${army.name}** — ${army.lastMonthPoints} points`
              ).join("\n")
            : "No previous-month scores have been saved."
        );

      return message.reply({ embeds: [embed] });
    }

    // REGISTER OR REMOVE AN ARMY
    if (command === "army") {
      if (!isStaff(message.member)) {
        return message.reply("You need the staff role to manage registered armies.");
      }

      const action = (args.shift() || "").toLowerCase();
      const name = args.join(" ").trim();

      if (!["register", "remove"].includes(action)) {
        return message.reply(
          "Usage: `!army register <army name>` or `!army remove <army name>`"
        );
      }

      if (!name) {
        return message.reply("Please provide an army name.");
      }

      if (action === "register") {
        const existing = armies.find(
          army => army.name.toLowerCase() === name.toLowerCase()
        );

        if (existing) {
          return message.reply("That army is already registered.");
        }

        armies.push({
          name,
          points: 1000,
          lastMonthPoints: null,
          registeredBy: message.author.id,
          registeredAt: new Date().toISOString()
        });

        await saveArmies();
        await logAction(`Army registered: **${name}** by ${message.author.tag}`);

        return message.reply(`Successfully registered **${name}** with 1000 points.`);
      }

      const index = armies.findIndex(
        army => army.name.toLowerCase() === name.toLowerCase()
      );

      if (index === -1) {
        return message.reply("I couldn't find an army with that name.");
      }

      const removed = armies.splice(index, 1)[0];

      // Clear any map ownership assigned to the removed army.
      for (const server of map) {
        if (server.owner?.toLowerCase() === removed.name.toLowerCase()) {
          server.owner = null;
        }
      }

      await saveArmies();
      await saveMap();
      await logAction(`Army removed: **${removed.name}** by ${message.author.tag}`);

      return message.reply(`Successfully removed **${removed.name}**.`);
    }
      
    // ADD OR REMOVE SERVER OWNERSHIP
    if (command === "land") {
      if (!isStaff(message.member)) {
        return message.reply("You need the staff role to manage the world map.");
      }

      const action = (args.shift() || "").toLowerCase();

      if (action === "add") {
        const armyName = args.pop();
        const serverName = args.join(" ").trim();

        if (!serverName || !armyName) {
          return message.reply(
            "Usage: `!land add <server name> <army name>`\n" +
            "For names with spaces, use quotes or use a single-word army name."
          );
        }

        const server = map.find(
          item => item.name.toLowerCase() === serverName.toLowerCase()
        );

        const army = armies.find(
          item => item.name.toLowerCase() === armyName.toLowerCase()
        );

        if (!server) {
          return message.reply(
            `Server not found. Available servers:\n${SERVERS.join(", ")}`
          );
        }

        if (!army) {
          return message.reply("That army is not registered.");
        }

        const previousOwner = server.owner || "Unclaimed";
        server.owner = army.name;

        await saveMap();
        await logAction(
          `Map updated: **${server.name}** assigned to **${army.name}** by ${message.author.tag}. Previous owner: ${previousOwner}.`
        );

        return message.reply(
          `**${server.name}** is now owned by **${army.name}**.`
        );
      }

      if (action === "remove") {
        const serverName = args.join(" ").trim();

        if (!serverName) {
          return message.reply("Usage: `!land remove <server name>`");
        }

        const server = map.find(
          item => item.name.toLowerCase() === serverName.toLowerCase()
        );

        if (!server) {
          return message.reply("I couldn't find that server on the map.");
        }

        const previousOwner = server.owner || "Unclaimed";
        server.owner = null;

        await saveMap();
        await logAction(
          `Map updated: **${server.name}** ownership removed by ${message.author.tag}. Previous owner: ${previousOwner}.`
        );

        return message.reply(
          `**${server.name}** is now unclaimed. Previous owner: **${previousOwner}**.`
        );
      }

      return message.reply(
        "Usage:\n`!land add <server name> <army name>`\n`!land remove <server name>`"
      );
    }

    // AWARD OR REMOVE POINTS
    if (command === "points") {
      if (!isStaff(message.member)) {
        return message.reply("You need the staff role to change army points.");
      }

      const action = (args.shift() || "").toLowerCase();
      const amount = Number(args.shift());
      const armyName = args.join(" ").trim();

      if (!["add", "remove", "set"].includes(action)) {
        return message.reply(
          "Usage: `!points <add|remove|set> <amount> <army name>`"
        );
      }

      if (!Number.isFinite(amount) || amount < 0 || !armyName) {
        return message.reply(
          "Please provide a valid non-negative amount and an army name."
        );
      }

      const army = armies.find(
        item => item.name.toLowerCase() === armyName.toLowerCase()
      );

      if (!army) {
        return message.reply("That army is not registered.");
      }

      const oldPoints = Number(army.points ?? 1000);

      if (action === "add") army.points = oldPoints + amount;
      if (action === "remove") army.points = oldPoints - amount;
      if (action === "set") army.points = amount;

      await saveArmies();
      await logAction(
        `Points changed for **${army.name}**: ${oldPoints} → ${army.points}. Action: ${action}, amount: ${amount}. Staff: ${message.author.tag}.`
      );

      return message.reply(
        `**${army.name}** now has **${army.points} points**.`
      );
    }

    // RECORD BATTLE RESULTS
    if (command === "battle") {
      if (!isStaff(message.member)) {
        return message.reply("You need the staff role to record battle results.");
      }

      const result = (args.shift() || "").toLowerCase();
      const armyName = args.join(" ").trim();

      const pointChanges = {
        win: 10,
        loss: -5,
        draw: 3,
        tie: 3
      };

      if (!(result in pointChanges) || !armyName) {
        return message.reply(
          "Usage: `!battle <win|loss|draw> <army name>`\n" +
          "Win: +10 points, loss: -5 points, draw: +3 points."
        );
      }

      const army = armies.find(
        item => item.name.toLowerCase() === armyName.toLowerCase()
      );

      if (!army) {
        return message.reply("That army is not registered.");
      }

      const change = pointChanges[result];
      army.points = Number(army.points ?? 1000) + change;

      await saveArmies();
      await logAction(
        `Battle result recorded for **${army.name}**: ${result}. Points change: ${change > 0 ? "+" : ""}${change}. Staff: ${message.author.tag}.`
      );

      return message.reply(
        `Battle recorded for **${army.name}**. ${change > 0 ? "+" : ""}${change} points. New total: **${army.points}**.`
      );
    }

    // RECORD TOURNAMENT RESULTS
    if (command === "tournament") {
      if (!isStaff(message.member)) {
        return message.reply("You need the staff role to record tournament results.");
      }

      const result = (args.shift() || "").toLowerCase();
      const armyName = args.join(" ").trim();

      const pointChanges = {
        participate: 10,
        win: 30,
        runnerup: 15,
        "runner-up": 15
      };

      if (!(result in pointChanges) || !armyName) {
        return message.reply(
          "Usage: `!tournament <participate|win|runnerup> <army name>`\n" +
          "Participation: +10, winner: +30, runner-up: +15."
        );
      }

      const army = armies.find(
        item => item.name.toLowerCase() === armyName.toLowerCase()
      );

      if (!army) {
        return message.reply("That army is not registered.");
      }

      const change = pointChanges[result];
      army.points = Number(army.points ?? 1000) + change;

      await saveArmies();
      await logAction(
        `Tournament result recorded for **${army.name}**: ${result}. Points change: +${change}. Staff: ${message.author.tag}.`
      );

      return message.reply(
        `Tournament result recorded for **${army.name}**: +${change} points. New total: **${army.points}**.`
      );
    }

    // INVASION OR DEFENSE POINTS
    if (command === "invasion") {
      if (!isStaff(message.member)) {
        return message.reply("You need the staff role to record invasions.");
      }

      const result = (args.shift() || "").toLowerCase();
      const armyName = args.join(" ").trim();

      const pointChanges = {
        success: 15,
        defend: 10,
        defense: 10
      };

      if (!(result in pointChanges) || !armyName) {
        return message.reply(
          "Usage: `!invasion <success|defend> <army name>`\n" +
          "Successful invasion: +15 points, successful defense: +10 points."
        );
      }

      const army = armies.find(
        item => item.name.toLowerCase() === armyName.toLowerCase()
      );

      if (!army) {
        return message.reply("That army is not registered.");
      }

      const change = pointChanges[result];
      army.points = Number(army.points ?? 1000) + change;

      await saveArmies();
      await logAction(
        `Invasion/defense recorded for **${army.name}**: ${result}. Points change: +${change}. Staff: ${message.author.tag}.`
      );

      return message.reply(
        `Recorded **${result}** for **${army.name}**: +${change} points. New total: **${army.points}**.`
      );
    }

    // PROMOTE A MEMBER TO STAFF
    if (command === "promote") {
      if (!isOfficer(message.member)) {
        return message.reply("Only Head Officers can promote staff.");
      }

      const target = message.mentions.members.first();

      if (!target) {
        return message.reply("Usage: `!promote @user`");
      }

      const role = message.guild.roles.cache.get(STAFF_ROLE_ID);

      if (!role) {
        return message.reply("The configured staff role could not be found.");
      }

      if (target.roles.cache.has(role.id)) {
        return message.reply(`${target.user.tag} already has the staff role.`);
      }

      await target.roles.add(role);
      await logAction(
        `${target.user.tag} was promoted to staff by ${message.author.tag}.`
      );

      return message.reply(`${target} has been promoted to staff.`);
    }

    // DEMOTE A MEMBER FROM STAFF
    if (command === "demote") {
      if (!isOfficer(message.member)) {
        return message.reply("Only Head Officers can demote staff.");
      }

      const target = message.mentions.members.first();

      if (!target) {
        return message.reply("Usage: `!demote @user`");
      }

      const role = message.guild.roles.cache.get(STAFF_ROLE_ID);

      if (!role) {
        return message.reply("The configured staff role could not be found.");
      }

      if (!target.roles.cache.has(role.id)) {
        return message.reply(`${target.user.tag} does not have the staff role.`);
      }

      if (target.id === message.author.id) {
        return message.reply("You cannot demote yourself using this command.");
      }

      await target.roles.remove(role);
      await logAction(
        `${target.user.tag} was demoted from staff by ${message.author.tag}.`
      );

      return message.reply(`${target} has been demoted from staff.`);
          }
      
    // PUBLISH A NEWS REPORT
    if (command === "news") {
      if (!isEditor(message.member)) {
        return message.reply("You need the Editor role to publish news reports.");
      }

      const input = args.join(" ").trim();
      const separator = input.indexOf("|");

      if (separator === -1) {
        return message.reply(
          "Usage: `!news <headline> | <report>`\n" +
          "Example: `!news Server Update | A new update is available.`"
        );
      }

      const headline = input.slice(0, separator).trim();
      const report = input.slice(separator + 1).trim();

      if (!headline || !report) {
        return message.reply("Please provide both a headline and a report.");
      }

      const newsItem = {
        headline,
        report,
        author: message.author.tag,
        authorId: message.author.id,
        createdAt: new Date().toISOString()
      };

      news.unshift(newsItem);

      // Keep the newest 100 reports in memory.
      if (news.length > 100) {
        news.length = 100;
      }

      await saveNews();

      const embed = new EmbedBuilder()
        .setColor(0x3498db)
        .setTitle(headline.slice(0, 256))
        .setDescription(report.slice(0, 4000))
        .addFields({
          name: "Reported by",
          value: message.author.tag.slice(0, 1024)
        })
        .setTimestamp(new Date(newsItem.createdAt))
        .setFooter({ text: "CP 24/7 News" });

      await message.reply({
        content: "News report published:",
        embeds: [embed]
      });

      await logAction(
        `News report published by ${message.author.tag}: **${headline}**`
      );

      return;
    }

    // VIEW RECENT NEWS
    if (command === "latestnews") {
      if (!news.length) {
        return message.reply("There are no news reports yet.");
      }

      const embed = new EmbedBuilder()
        .setColor(0x3498db)
        .setTitle("Latest CP 24/7 News")
        .setDescription(
          news.slice(0, 10).map((item, index) => {
            const date = item.createdAt
              ? new Date(item.createdAt).toLocaleDateString()
              : "Unknown date";

            return `**${index + 1}. ${item.headline}**\n${item.report}\n*${date}*`;
          }).join("\n\n").slice(0, 4000)
        );

      return message.reply({ embeds: [embed] });
    }

    // WARN A MEMBER
    if (command === "warn") {
      if (!isStaff(message.member)) {
        return message.reply("You need the staff role to warn members.");
      }

      const target = message.mentions.members.first();
      const reason = args.slice(1).join(" ").trim() || "No reason provided.";

      if (!target) {
        return message.reply("Usage: `!warn @user <reason>`");
      }

      if (target.user.bot) {
        return message.reply("You cannot warn a bot.");
      }

      try {
        await target.send(
          `You have received a warning in **${message.guild.name}**.\nReason: ${reason}`
        );
      } catch {
        // Continue if the member's DMs are closed.
      }

      await logAction(
        `Member warned: ${target.user.tag}. Reason: ${reason}. Staff: ${message.author.tag}.`
      );

      return message.reply(
        `${target} has been warned. Reason: ${reason}`
      );
    }

    // KICK A MEMBER
    if (command === "kick") {
      if (!isStaff(message.member)) {
        return message.reply("You need the staff role to kick members.");
      }

      const target = message.mentions.members.first();
      const reason = args.slice(1).join(" ").trim() || "No reason provided.";

      if (!target) {
        return message.reply("Usage: `!kick @user <reason>`");
      }

      if (
        target.id === message.author.id ||
        target.id === message.guild.ownerId ||
        !target.kickable
      ) {
        return message.reply(
          "That member cannot be kicked. Check role hierarchy and permissions."
        );
      }

      await target.kick(reason);

      await logAction(
        `Member kicked: ${target.user.tag}. Reason: ${reason}. Staff: ${message.author.tag}.`
      );

      return message.reply(`${target.user.tag} has been kicked.`);
    }

    // BAN A MEMBER
    if (command === "ban") {
      if (!isStaff(message.member)) {
        return message.reply("You need the staff role to ban members.");
      }

      const target = message.mentions.members.first();
      const reason = args.slice(1).join(" ").trim() || "No reason provided.";

      if (!target) {
        return message.reply("Usage: `!ban @user <reason>`");
      }

      if (
        target.id === message.author.id ||
        target.id === message.guild.ownerId ||
        !target.bannable
      ) {
        return message.reply(
          "That member cannot be banned. Check role hierarchy and permissions."
        );
      }

      await target.ban({ reason });

      await logAction(
        `Member banned: ${target.user.tag}. Reason: ${reason}. Staff: ${message.author.tag}.`
      );

      return message.reply(`${target.user.tag} has been banned.`);
    }

    // UNKNOWN COMMAND
    return message.reply(
      `Unknown command: \`${command}\`. Use \`${PREFIX}help\` to see available commands.`
    );
  } catch (error) {
    console.error("Command error:", error);

    try {
      await message.reply(
        "Something went wrong while running that command. Check the bot logs."
      );
    } catch (replyError) {
      console.error("Could not send error reply:", replyError);
    }
  }
});


/* =========================
   START SERVER AND DATABASE
========================= */

const PORT = process.env.PORT || 3000;

app.listen(PORT, "0.0.0.0", () => {
  console.log(`HTTP server listening on port ${PORT}`);
});

// IMPORTANT: Actually start the MongoDB connection.
connectDatabase()
  .then(() => {
    console.log("MongoDB startup completed successfully.");
  })
  .catch(error => {
    console.error("MongoDB startup failed:", error);
  });


if (!process.env.DISCORD_TOKEN) {
  console.error("ERROR: DISCORD_TOKEN is missing from environment variables.");
} else {
  client.login(process.env.DISCORD_TOKEN).catch(error => {
    console.error("Discord login failed:", error);
  });
}
