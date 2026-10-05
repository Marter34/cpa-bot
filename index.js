const {
    Client,
    GatewayIntentBits,
    Partials,
    ActivityType
} = require("discord.js");

const express = require("express");
const fs = require("fs");

const app = express();

app.get("/", (req, res) => {
    res.send("CPA Bot Online");
});

app.listen(process.env.PORT || 3000, () => {
    console.log("Web server online.");
});

const client = new Client({
    intents: [
        GatewayIntentBits.Guilds,
        GatewayIntentBits.GuildMessages,
        GatewayIntentBits.MessageContent,
        GatewayIntentBits.GuildMembers,
        GatewayIntentBits.GuildMessageReactions,
        GatewayIntentBits.DirectMessages
    ],

    partials: [
        Partials.Channel
    ]
});

const PREFIX = "!";

/* =========================
   ROLE IDs
   ========================= */

const HEAD_OFFICER_ROLE_ID = "1554986440302133268";
const STAFF_ROLE_ID = "1554986440302133268";
const EDITOR_ROLE_ID = "1554994344560164865";

/* =========================
   DATA FILES
   ========================= */

const MAP_FILE = "./mapData.json";
const ARMY_FILE = "./armyData.json";

/* =========================
   BOT INVITE
   ========================= */

const INVITE_LINK = "https://discord.gg/dy26j5aqvA";

/* =========================
   REPORT SYSTEM
   ========================= */

let reportSessions = {};

/* =========================
   STARTUP MESSAGE
   ========================= */

console.log("================================");
console.log("      CP 24/7 BOT STARTING");
console.log("================================");

/* =========================
   SERVERS / MAP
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

let mapData = {};

if (fs.existsSync(MAP_FILE)) {
    try {
        mapData = JSON.parse(
            fs.readFileSync(MAP_FILE, "utf8")
        );
    } catch (error) {
        console.error("Could not read mapData.json:", error);
        mapData = {};
    }
}

for (const server of SERVERS) {
    if (!mapData[server]) {
        mapData[server] = "Freeland";
    }
}

function saveMap() {
    try {
        fs.writeFileSync(
            MAP_FILE,
            JSON.stringify(mapData, null, 2)
        );
    } catch (error) {
        console.error("Could not save map data:", error);
    }
}

function findServer(name) {
    if (!name) return null;

    return SERVERS.find(
        server =>
            server.toLowerCase() ===
            name.trim().toLowerCase()
    );
}

saveMap();

/* =========================
   ARMIES
   ========================= */

let armies = {};

if (fs.existsSync(ARMY_FILE)) {
    try {
        armies = JSON.parse(
            fs.readFileSync(ARMY_FILE, "utf8")
        );
    } catch (error) {
        console.error("Could not read armyData.json:", error);
        armies = {};
    }
}

for (const army in armies) {
    if (army !== "_system") {
        if (typeof armies[army] !== "object" || armies[army] === null) {
            armies[army] = {};
        }

        if (typeof armies[army].points !== "number") {
            armies[army].points = 1000;
        }
    }
}

function saveArmies() {
    try {
        fs.writeFileSync(
            ARMY_FILE,
            JSON.stringify(armies, null, 2)
        );
    } catch (error) {
        console.error("Could not save army data:", error);
    }
}

function findArmy(name) {
    if (!name) return null;

    return Object.keys(armies).find(
        army =>
            army !== "_system" &&
            army.toLowerCase() === name.trim().toLowerCase()
    );
}

function addPoints(name, pointsToAdd) {
    const army = findArmy(name);

    if (!army) return false;

    if (typeof armies[army].points !== "number") {
        armies[army].points = 1000;
    }

    armies[army].points += pointsToAdd;

    saveArmies();

    return true;
}

/* =========================
   SCORE SYSTEM
   ========================= */

const SCORE = {
    win: 10,
    loss: -5,
    tie: 3,

    part: 10,
    twin: 30,
    runner: 15,

    invasion: 15,
    defense: 10,

    noshow: -10,
    rule: -15,
    fake: -25
};

function points(type, result) {
    if (type === "battle") {
        return SCORE[result] ?? 0;
    }

    if (type === "tournament") {
        return (
            SCORE.part +
            (
                result === "win"
                    ? SCORE.twin
                    : result === "runner"
                        ? SCORE.runner
                        : 0
            )
        );
    }

    if (type === "invasion") {
        return SCORE.invasion;
    }

    if (type === "defense") {
        return SCORE.defense;
    }

    if (type === "noshow") {
        return SCORE.noshow;
    }

    if (type === "rule") {
        return SCORE.rule;
    }

    if (type === "fake") {
        return SCORE.fake;
    }

    return 0;
}

function award(army, type, result) {
    const amount = points(type, result);

    if (!amount) {
        return false;
    }

    return addPoints(army, amount);
}

/* =========================
   REPORT PARSER
   ========================= */

function parseReport(text) {
    const lines = text
        .split("\n")
        .map(line => line.trim())
        .filter(Boolean);

    const events = [];
    let current = null;

    for (const line of lines) {
        if (/^\d+\./.test(line)) {
            if (current) {
                events.push(current);
            }

            current = {
                name: line.replace(/^\d+\.\s*/, ""),
                text: []
            };
        } else if (current) {
            current.text.push(line);
        }
    }

    if (current) {
        events.push(current);
    }

    return events.map(event => ({
        name: event.name,
        text: event.text.join("\n")
    }));
}

function reportHelp() {
    return "Send your normal weekly reports. I will read the numbered events and ask what type each event was.";
}

/* =========================
   REPORT START
   ========================= */

client.on("messageCreate", async message => {
    if (message.author.bot) return;

    // !report in DMs
    if (
        !message.guild &&
        message.content.toLowerCase().trim() === `${PREFIX}report`
    ) {
        reportSessions[message.author.id] = {
            step: "report"
        };

        return message.author.send(
            "📋 Send your weekly report now.\n" +
            "Paste it exactly like you normally do."
        );
    }

    // Receive report in DM
    if (!message.guild && reportSessions[message.author.id]) {
        const session = reportSessions[message.author.id];

        if (session.step === "report") {
            session.events = parseReport(message.content);

            if (!session.events.length) {
                return message.author.send(
                    "❌ I couldn't find any numbered events. " +
                    "Please send the report again."
                );
            }

            session.index = 0;
            session.step = "type";

            return message.author.send(
                `Event 1: **${session.events[0].name}**\n` +
                "Type: battle, tournament, invasion, defense, " +
                "noshow, rule, or fake"
            );
        }
    }
});

/* =========================
   REPORT PROCESSING
   ========================= */

client.on("messageCreate", async message => {
    if (message.author.bot || message.guild) return;

    const session = reportSessions[message.author.id];

    if (!session || session.step !== "type") return;

    const type = message.content.toLowerCase().trim();

    const types = [
        "battle",
        "tournament",
        "invasion",
        "defense",
        "noshow",
        "rule",
        "fake"
    ];

    if (!types.includes(type)) {
        return message.author.send(
            "❌ Use: battle, tournament, invasion, defense, noshow, rule, or fake."
        );
    }

    session.type = type;

    if (type === "battle") {
        session.step = "result";

        return message.author.send(
            "Battle result? **win, loss, or tie**"
        );
    }

    await finishEvent(message, session, type, null);
});

/* =========================
   BATTLE RESULT PROCESSING
   ========================= */

client.on("messageCreate", async message => {
    if (message.author.bot || message.guild) return;

    const session = reportSessions[message.author.id];

    if (!session || session.step !== "result") return;

    const result = message.content.toLowerCase().trim();

    const validResults = [
        "win",
        "loss",
        "tie"
    ];

    if (!validResults.includes(result)) {
        return message.author.send(
            "❌ Use: **win**, **loss**, or **tie**."
        );
    }

    await finishEvent(
        message,
        session,
        "battle",
        result
    );
});

/* =========================
   FINISH REPORT EVENT
   ========================= */

async function finishEvent(message, session, type, result) {
    const event = session.events[session.index];

    /*
     * Assumes the army name is the final line/word
     * of the event text.
     */
    const armyMatch = event.text.match(
        /#?\s*([A-Za-z0-9 _-]+)\s*$/
    );

    const army = armyMatch?.[1]?.trim();

    if (!army || !findArmy(army)) {
        return message.author.send(
            "⚠️ I couldn't find the army name. " +
            "Make sure the army is registered."
        );
    }

    const success = award(
        army,
        type,
        result
    );

    if (!success) {
        return message.author.send(
            "⚠️ I couldn't award points for this event."
        );
    }

    session.index++;

    if (session.index >= session.events.length) {
        delete reportSessions[message.author.id];

        return message.author.send(
            "✅ Report processed!"
        );
    }

    session.step = "type";

    await message.author.send(
        `Event ${session.index + 1}: **${session.events[session.index].name}**\n` +
        "Type: battle, tournament, invasion, defense, " +
        "noshow, rule, or fake"
    );
}

/* =========================
   GUILD COMMANDS
   ========================= */

client.on("messageCreate", async message => {
    if (
        message.author.bot ||
        !message.guild ||
        !message.content.startsWith(PREFIX)
    ) {
        return;
    }

    const args = message.content
        .slice(PREFIX.length)
        .trim()
        .split(/\s+/);

    const command = args.shift()?.toLowerCase();

    if (!command) return;

    /* =========================
       HELP
       ========================= */

    if (command === "help") {
        return message.reply(
            "`!report` `!rules` `!map` `!armies` `!top10`\n" +
            "`!lastmonth` `!promote` `!demote` `!news`\n" +
            "`!army` `!land` `!battle` `!invasion`"
        );
    }

    /* =========================
       RULES
       ========================= */

    if (command === "rules") {
        return message.reply(
            "**📜 RULES**\n" +
            "Respect others. No cheating, spam, harassment, " +
            "fake attendance, or exploiting."
        );
    }

    /* =========================
       MAP
       ========================= */

    if (command === "map") {
        return message.reply(
            SERVERS
                .map(server =>
                    `**${server}** — ${mapData[server]}`
                )
                .join("\n")
        );
    }

    /* =========================
       ARMIES
       ========================= */

    if (command === "armies") {
        const armyList = Object.keys(armies)
            .filter(army => army !== "_system")
            .map(
                army =>
                    `**${army}** — ${armies[army].points}`
            );

        return message.reply(
            armyList.join("\n") ||
            "No armies registered."
        );
    }

    /* =========================
       TOP 10
       ========================= */

    if (command === "top10") {
        const top = Object.keys(armies)
            .filter(army => army !== "_system")
            .sort(
                (a, b) =>
                    armies[b].points -
                    armies[a].points
            )
            .slice(0, 10);

        return message.reply(
            top
                .map(
                    (name, index) =>
                        `**${index + 1}. ${name}** — ${armies[name].points}`
                )
                .join("\n") ||
            "No scores."
        );
    }
});

/* =========================
   BOT STATUS
   ========================= */

const statusMessages = [
    "🎃 Halloween is coming!",
    "🟢 Join CP 24/7 now!",
    INVITE_LINK
];

setInterval(() => {
    if (!client.user) return;

    const status =
        statusMessages[
            Math.floor(Date.now() / 30000) %
            statusMessages.length
        ];

    client.user.setActivity(
        status,
        {
            type: ActivityType.Playing
        }
    );
}, 30000);

/* =========================
   READY
   ========================= */

client.once("ready", () => {
    console.log(
        `Logged in as ${client.user.tag}`
    );

    console.log(
        `Serving ${client.guilds.cache.size} server(s).`
    );
});

/* =========================
   LOGIN
   ========================= */

if (!process.env.TOKEN) {
    console.error(
        "❌ TOKEN environment variable is missing."
    );
    process.exit(1);
}

client.login(process.env.TOKEN);
