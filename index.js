const {
    Client,
    GatewayIntentBits,
    Partials,
    ActivityType
} = require("discord.js");

const express = require("express");
const fs = require("fs");

/* =========================
   WEB SERVER
   ========================= */

const app = express();

app.get("/", (req, res) => {
    res.send("CPA Bot Online");
});

app.listen(process.env.PORT || 3000, () => {
    console.log("Web server online.");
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
    partials: [
        Partials.Channel
    ]
});

const PREFIX = "!";

/* =========================
   ROLE IDS
   ========================= */

const HEAD_OFFICER_ROLE_ID = "1554986440302133268";
const STAFF_ROLE_ID = "1554986440302133268";
const EDITOR_ROLE_ID = "1554994344560164865";

/* =========================
   ENVIRONMENT VARIABLES
   ========================= */

const LOG_CHANNEL_ID = process.env.LOG_CHANNEL_ID;

/* =========================
   DATA FILES
   ========================= */

const MAP_FILE = "./mapData.json";
const ARMY_FILE = "./armyData.json";

/* =========================
   INVITE
   ========================= */

const INVITE_LINK = "https://discord.gg/dy26j5aqvA";

/* =========================
   REPORT SYSTEM
   ========================= */

let reportSessions = {};

/* =========================
   LOGGING SYSTEM
   ========================= */

async function logAction(guild, title, description) {
    if (!guild || !LOG_CHANNEL_ID) return;

    try {
        const channel = guild.channels.cache.get(LOG_CHANNEL_ID);

        if (!channel) {
            console.log("⚠️ Log channel not found.");
            return;
        }

        await channel.send(
            `**${title}**\n` +
            `${description}\n` +
            `**Time:** <t:${Math.floor(Date.now() / 1000)}:F>`
        );
    } catch (error) {
        console.error("Logging error:", error);
    }
}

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
   MAP SYSTEM
   ========================= */

let mapData = {};

if (fs.existsSync(MAP_FILE)) {
    try {
        mapData = JSON.parse(
            fs.readFileSync(MAP_FILE, "utf8")
        );
    } catch (error) {
        console.error(
            "Could not read mapData.json:",
            error
        );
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
        console.error(
            "Could not save map:",
            error
        );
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
   ARMY SYSTEM
   ========================= */

let armies = {};

if (fs.existsSync(ARMY_FILE)) {
    try {
        armies = JSON.parse(
            fs.readFileSync(ARMY_FILE, "utf8")
        );
    } catch (error) {
        console.error(
            "Could not read armyData.json:",
            error
        );
        armies = {};
    }
}

for (const army in armies) {
    if (army === "_system") continue;

    if (
        typeof armies[army] !== "object" ||
        armies[army] === null
    ) {
        armies[army] = {};
    }

    if (
        typeof armies[army].points !== "number"
    ) {
        armies[army].points = 1000;
    }
}

function saveArmies() {
    try {
        fs.writeFileSync(
            ARMY_FILE,
            JSON.stringify(armies, null, 2)
        );
    } catch (error) {
        console.error(
            "Could not save armies:",
            error
        );
    }
}

function findArmy(name) {
    if (!name) return null;

    return Object.keys(armies).find(
        army =>
            army !== "_system" &&
            army.toLowerCase() ===
            name.trim().toLowerCase()
    );
}

function addPoints(name, amount) {
    const army = findArmy(name);

    if (!army) return false;

    if (
        typeof armies[army].points !== "number"
    ) {
        armies[army].points = 1000;
    }

    armies[army].points += amount;

    saveArmies();

    return true;
}

/* =========================
   MONTHLY RESET
   ========================= */

function currentMonth() {
    const date = new Date();

    return (
        date.getFullYear() +
        "-" +
        (date.getMonth() + 1)
    );
}

if (!armies._system) {
    armies._system = {
        month: currentMonth(),
        history: {}
    };
}

if (!armies._system.history) {
    armies._system.history = {};
}

function resetMonthlyScores() {
    const month = currentMonth();

    if (armies._system.month === month) {
        return;
    }

    const previousMonth =
        armies._system.month;

    const ranking = Object.keys(armies)
        .filter(army => army !== "_system")
        .sort(
            (a, b) =>
                armies[b].points -
                armies[a].points
        )
        .map(army => ({
            name: army,
            points: armies[army].points
        }));

    armies._system.history[previousMonth] =
        ranking;

    for (const army in armies) {
        if (army !== "_system") {
            armies[army].points = 1000;
        }
    }

    armies._system.month = month;

    saveArmies();

    console.log(
        "Monthly army scores have been reset."
    );
}

resetMonthlyScores();

setInterval(
    resetMonthlyScores,
    60 * 60 * 1000
);

/* =========================
   SCORING
   ========================= */

const SCORE = {
    win: 10,
    loss: -5,
    tie: 3,

    part: 10,
    twin: 30,
    runner: 15,

    invasion: 10,
    defense: 10,

    noshow: -10,
    rule: -15,
    fake: -25
};

function calculatePoints(type, result) {

    if (type === "battle") {
        return SCORE[result] ?? 0;
    }

    if (type === "tournament") {
        let total = SCORE.part;

        if (result === "win") {
            total += SCORE.twin;
        }

        if (result === "runner") {
            total += SCORE.runner;
        }

        return total;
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

function awardPoints(
    army,
    type,
    result
) {
    const amount =
        calculatePoints(
            type,
            result
        );

    if (!amount) {
        return false;
    }

    return addPoints(
        army,
        amount
    );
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
                name: line.replace(
                    /^\d+\.\s*/,
                    ""
                ),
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

/* =========================
   FIND ARMY IN REPORT
   ========================= */

function findArmyInReport(event) {

    const availableArmies =
        Object.keys(armies)
            .filter(
                army =>
                    army !== "_system"
            );

    return availableArmies.find(
        army =>
            event.text
                .toLowerCase()
                .includes(
                    army.toLowerCase()
                )
    );
}

/* =========================
   FINISH REPORT EVENT
   ========================= */

async function finishEvent(
    message,
    session,
    type,
    result
) {

    const event =
        session.events[
            session.index
        ];

    const army =
        findArmyInReport(event);

    if (!army) {

        return message.author.send(
            `⚠️ I couldn't find the army in **${event.name}**.\n` +
            `Make sure the army is registered.`
        );
    }

    const amount =
        calculatePoints(
            type,
            result
        );

    const success =
        awardPoints(
            army,
            type,
            result
        );

    if (!success) {

        return message.author.send(
            "⚠️ I couldn't award points for this event."
        );
    }

    await logAction(
        message.guild,
        "📊 Report Event Scored",
        `**Army:** ${army}\n` +
        `**Event:** ${event.name}\n` +
        `**Type:** ${type}\n` +
        `**Result:** ${result || "N/A"}\n` +
        `**Points:** ${amount >= 0 ? "+" : ""}${amount}\n` +
        `**Reported By:** ${message.author.tag}`
    );

    session.index++;

    if (
        session.index >=
        session.events.length
    ) {

        delete reportSessions[
            message.author.id
        ];

        return message.author.send(
            `✅ Report processed!\n` +
            `**${army}** received ` +
            `**${amount >= 0 ? "+" : ""}${amount} points**.`
        );
    }

    session.step = "type";

    await message.author.send(
        `✅ **${event.name}**: ` +
        `${amount >= 0 ? "+" : ""}${amount} points.\n\n` +
        `Next event: **${session.events[session.index].name}**\n` +
        `Type: battle, tournament, invasion, defense, noshow, rule, or fake`
    );
}

/* =========================
   REPORT / DM SYSTEM
   ========================= */

client.on(
    "messageCreate",
    async message => {

        if (message.author.bot) {
            return;
        }

        if (!message.guild) {

            const session =
                reportSessions[
                    message.author.id
                ];

            if (
                message.content
                    .toLowerCase()
                    .trim() ===
                "!report"
            ) {

                reportSessions[
                    message.author.id
                ] = {
                    step: "report"
                };

                return message.author.send(
                    "📋 Send your normal weekly report now."
                );
            }

            if (!session) {
                return;
            }

            if (
                session.step ===
                "report"
            ) {

                session.events =
                    parseReport(
                        message.content
                    );

                if (
                    !session.events.length
                ) {

                    return message.author.send(
                        "❌ I couldn't find any numbered events."
                    );
                }

                session.index = 0;
                session.step = "type";

                return message.author.send(
                    `Event 1: **${session.events[0].name}**\n` +
                    "Type: battle, tournament, invasion, defense, noshow, rule, or fake"
                );
            }

            if (
                session.step ===
                "type"
            ) {

                const type =
                    message.content
                        .toLowerCase()
                        .trim();

                const validTypes = [
                    "battle",
                    "tournament",
                    "invasion",
                    "defense",
                    "noshow",
                    "rule",
                    "fake"
                ];

                if (
                    !validTypes.includes(
                        type
                    )
                ) {

                    return message.author.send(
                        "❌ Invalid type.\n" +
                        "Use: battle, tournament, invasion, defense, noshow, rule, or fake."
                    );
                }

                session.type = type;

                if (
                    type === "battle"
                ) {

                    session.step =
                        "result";

                    return message.author.send(
                        "Battle result? **win, loss, or tie**"
                    );
                }

                return finishEvent(
                    message,
                    session,
                    type,
                    null
                );
            }

            if (
                session.step ===
                "result"
            ) {

                const result =
                    message.content
                        .toLowerCase()
                        .trim();

                if (
                    ![
                        "win",
                        "loss",
                        "tie"
                    ].includes(result)
                ) {

                    return message.author.send(
                        "❌ Use **win**, **loss**, or **tie**."
                    );
                }

                return finishEvent(
                    message,
                    session,
                    "battle",
                    result
                );
            }
        }
    }
);

/* =========================
   PERMISSIONS
   ========================= */

function isHeadOfficer(message) {

    return message.member.roles.cache.has(
        HEAD_OFFICER_ROLE_ID
    );
}

function isStaff(message) {

    return (
        isHeadOfficer(message) ||
        message.member.roles.cache.has(
            STAFF_ROLE_ID
        )
    );
}

/* =========================
   PIPE SPLITTER
   ========================= */

function splitParts(args) {

    return args
        .join(" ")
        .split("|")
        .map(x => x.trim());
}

/* =========================
   GUILD COMMANDS
   ========================= */

client.on(
    "messageCreate",
    async message => {

        if (
            message.author.bot ||
            !message.guild ||
            !message.content.startsWith(
                PREFIX
            )
        ) {
            return;
        }

        const args =
            message.content
                .slice(
                    PREFIX.length
                )
                .trim()
                .split(/\s+/);

        const command =
            args
                .shift()
                ?.toLowerCase();

        if (!command) {
            return;
        }

        /* =========================
           HELP
           ========================= */

        if (
            command ===
            "help"
        ) {

            return message.reply(
                "**📖 CP 24/7 BOT COMMANDS**\n\n" +

                "**General**\n" +
                "`!help`\n" +
                "`!rules`\n" +
                "`!map`\n" +
                "`!armies`\n" +
                "`!top10`\n" +
                "`!lastmonth`\n\n" +

                "**Army Management**\n" +
                "`!army register NAME | HEX | LINK | LEADERS`\n" +
                "`!army remove NAME`\n\n" +

                "**Map Management**\n" +
                "`!land add SERVER | ARMY`\n" +
                "`!land remove SERVER`\n\n" +

                "**Military**\n" +
                "`!battle ARMY TIME OPPONENT`\n" +
                "`!invasion ARMY TIME SERVER`\n\n" +

                "**Staff**\n" +
                "`!promote @USER NEW | OLD`\n" +
                "`!demote @USER NEW | OLD`\n\n" +

                "**News**\n" +
                "`!news HEADLINE | ARTICLE | AUTHOR | LINK`\n\n" +

                "**Reports**\n" +
                "`!report` — Use this in DMs."
            );
        }

        /* =========================
           RULES
           ========================= */

        if (
            command ===
            "rules"
        ) {

            return message.reply(
                "**📜 CP 24/7 RULES**\n\n" +
                "1. Respect everyone.\n" +
                "2. No harassment or bullying.\n" +
                "3. No spam.\n" +
                "4. No cheating.\n" +
                "5. No fake attendance.\n" +
                "6. Follow officer instructions.\n" +
                "7. Keep events organized.\n" +
                "8. Do not exploit bots or systems."
            );
        }

        /* =========================
           MAP
           ========================= */

        if (
            command ===
            "map"
        ) {

            return message.reply(
                SERVERS
                    .map(
                        server =>
                            `**${server}** — ${mapData[server]}`
                    )
                    .join("\n")
            );
        }

        /* =========================
           ARMIES
           ========================= */

        if (
            command ===
            "armies"
        ) {

            const list =
                Object.keys(armies)
                    .filter(
                        army =>
                            army !==
                            "_system"
                    )
                    .map(
                        army =>
                            `**${army}** — ${armies[army].points} pts`
                    );

            return message.reply(
                list.join("\n") ||
                "No armies registered."
            );
        }

        /* =========================
           TOP 10
           ========================= */

        if (
            command ===
            "top10"
        ) {

            const top =
                Object.keys(armies)
                    .filter(
                        army =>
                            army !==
                            "_system"
                    )
                    .sort(
                        (a, b) =>
                            armies[b].points -
                            armies[a].points
                    )
                    .slice(0, 10);

            return message.reply(
                top
                    .map(
                        (army, index) =>
                            `**${index + 1}. ${army}** — ${armies[army].points}`
                    )
                    .join("\n") ||
                "No scores."
            );
        }

        /* =========================
           LAST MONTH
           ========================= */

        if (
            command ===
            "lastmonth"
        ) {

            const history =
                armies._system
                    ?.history || {};

            const months =
                Object.keys(
                    history
                );

            if (!months.length) {

                return message.reply(
                    "No previous month has been saved yet."
                );
            }

            const previous =
                history[
                    months[months.length - 1]
                ];

            return message.reply(
                `**📅 ${months[months.length - 1]} Rankings**\n\n` +
                previous
                    .map(
                        (army, index) =>
                            `**${index + 1}. ${army.name}** — ${army.points}`
                    )
                    .join("\n")
            );
        }

        /* =========================
           ARMY COMMAND
           ========================= */

        if (
            command ===
            "army"
        ) {

            if (
                !isHeadOfficer(
                    message
                )
            ) {

                return message.reply(
                    "❌ Head Officers only."
                );
            }

            const action =
                args
                    .shift()
                    ?.toLowerCase();

            /* REGISTER */

            if (
                action ===
                "register"
            ) {

                const [
                    name,
                    hex,
                    link,
                    ...leaderParts
                ] = splitParts(
                    args
                );

                const leaders =
                    leaderParts.join(
                        " | "
                    );

                if (
                    !name ||
                    !hex ||
                    !link ||
                    !leaders
                ) {

                    return message.reply(
                        "Usage:\n" +
                        "`!army register NAME | #HEX | LINK | LEADERS`"
                    );
                }

                if (
                    findArmy(name)
                ) {

                    return message.reply(
                        "❌ That army is already registered."
                    );
                }

                if (
                    !/^#[0-9A-Fa-f]{6}$/.test(
                        hex
                    )
                ) {

                    return message.reply(
                        "❌ HEX must look like `#3498DB`."
                    );
                }

                if (
                    !link.startsWith(
                        "http"
                    )
                ) {

                    return message.reply(
                        "❌ Please provide a valid Discord link."
                    );
                }

                armies[name] = {
                    hex,
                    link,
                    leaders,
                    points: 1000,
                    registeredBy:
                        message.author.id,
                    registeredAt:
                        new Date().toISOString()
                };

                saveArmies();

                await logAction(
                    message.guild,
                    "🏴 Army Registered",
                    `**Army:** ${name}\n` +
                    `**HEX:** ${hex}\n` +
                    `**Leaders:** ${leaders}\n` +
                    `**Registered By:** ${message.author.tag}`
                );

                return message.reply(
                    `✅ **${name}** registered with **1,000 points**.`
                );
            }

            /* REMOVE */

            if (
                action ===
                "remove"
            ) {

                const army =
                    findArmy(
                        args.join(" ")
                    );

                if (!army) {

                    return message.reply(
                        "❌ Army not found."
                    );
                }

                delete armies[army];

                saveArmies();

                await logAction(
                    message.guild,
                    "🗑️ Army Removed",
                    `**Army:** ${army}\n` +
                    `**Removed By:** ${message.author.tag}`
                );

                return message.reply(
                    `✅ **${army}** removed.`
                );
            }

            return message.reply(
                "Use `!army register` or `!army remove`."
            );
        }

       
        /* =========================
   LAND COMMAND
   ========================= */

if (command === "land") {

    if (!isHeadOfficer(message)) {
        return message.reply(
            "❌ Head Officers only."
        );
    }

    const action = args.shift()?.toLowerCase();

    /* =========================
       ADD LAND
       ========================= */

    if (action === "add") {

        const parts = args
            .join(" ")
            .split("|")
            .map(x => x.trim());

        const serverName = parts[0];
        const armyName = parts.slice(1).join(" | ").trim();

        if (!serverName || !armyName) {
            return message.reply(
                "❌ Use:\n`!land add SERVER | ARMY`\n\n" +
                "Example:\n`!land add Frosty Falls | Army Name`"
            );
        }

        /* Find server */
        const server = SERVERS.find(
            s =>
                s.toLowerCase().trim() ===
                serverName.toLowerCase().trim()
        );

        if (!server) {
            return message.reply(
                `❌ Server **${serverName}** wasn't found.\n\n` +
                `Available servers:\n${SERVERS.join(", ")}`
            );
        }

        /* Find army */
        const army = Object.keys(armies).find(
            name =>
                name !== "_system" &&
                name.toLowerCase().trim() ===
                armyName.toLowerCase().trim()
        );

        if (!army) {
            return message.reply(
                `❌ Army **${armyName}** isn't registered.\n\n` +
                `Registered armies:\n${
                    Object.keys(armies)
                        .filter(name => name !== "_system")
                        .join(", ") ||
                    "None"
                }`
            );
        }

        const previousOwner =
            mapData[server] || "Freeland";

        mapData[server] = army;

        saveMap();

        await logAction(
            message.guild,
            "🗺️ Territory Claimed",
            `**Server:** ${server}\n` +
            `**Previous Owner:** ${previousOwner}\n` +
            `**New Owner:** ${army}\n` +
            `**Changed By:** ${message.author.tag}`
        );

        return message.reply(
            `✅ **${server}** is now controlled by **${army}**.`
        );
    }

    /* =========================
       REMOVE LAND
       ========================= */

    if (action === "remove") {

        const serverName =
            args.join(" ").trim();

        const server = SERVERS.find(
            s =>
                s.toLowerCase().trim() ===
                serverName.toLowerCase().trim()
        );

        if (!server) {
            return message.reply(
                `❌ Server **${serverName}** wasn't found.`
            );
        }

        const previousOwner =
            mapData[server] || "Freeland";

        mapData[server] = "Freeland";

        saveMap();

        await logAction(
            message.guild,
            "🏳️ Territory Released",
            `**Server:** ${server}\n` +
            `**Previous Owner:** ${previousOwner}\n` +
            `**New Owner:** Freeland\n` +
            `**Changed By:** ${message.author.tag}`
        );

        return message.reply(
            `✅ **${server}** has been returned to **Freeland**.`
        );
    }

    return message.reply(
        "Use:\n" +
        "`!land add SERVER | ARMY`\n" +
        "`!land remove SERVER`"
    );
}
        
        /* =========================
           BATTLE
           ========================= */

        if (
            command ===
            "battle"
        ) {

            if (
                !isStaff(
                    message
                )
            ) {

                return message.reply(
                    "❌ Staff only."
                );
            }

            const army =
                args[0];

            const time =
                args[1];

            const opponent =
                args
                    .slice(2)
                    .join(" ");

            if (
                !army ||
                !time ||
                !opponent
            ) {

                return message.reply(
                    "Usage: `!battle ARMY TIME OPPONENT`"
                );
            }

            const embed = {
                color: 0x3498DB,
                title: "⚔️ Battle Notice",
                description:
                    `**Army:** ${army}\n` +
                    `**Time:** ${time}\n` +
                    `**Opponent:** ${opponent}`
            };

            const msg =
                await message.channel.send({
                    content:
                        `<@&${STAFF_ROLE_ID}>`,
                    embeds: [embed]
                });

            await msg.react("✅");
            await msg.react("❌");

            await logAction(
                message.guild,
                "⚔️ Battle Created",
                `**Army:** ${army}\n` +
                `**Time:** ${time}\n` +
                `**Opponent:** ${opponent}\n` +
                `**Created By:** ${message.author.tag}`
            );

            return;
        }

        /* =========================
           INVASION
           ========================= */

        if (
            command ===
            "invasion"
        ) {

            if (
                !isStaff(
                    message
                )
            ) {

                return message.reply(
                    "❌ Staff only."
                );
            }

            const army =
                args[0];

            const time =
                args[1];

            const server =
                args
                    .slice(2)
                    .join(" ");

            if (
                !army ||
                !time ||
                !server
            ) {

                return message.reply(
                    "Usage: `!invasion ARMY TIME SERVER`"
                );
            }

            const embed = {
                color: 0xFF0000,
                title: "⚔️ Invasion Notice",
                description:
                    `**Army:** ${army}\n` +
                    `**Time:** ${time}\n` +
                    `**Server:** ${server}`
            };

            const msg =
                await message.channel.send({
                    content:
                        `<@&${STAFF_ROLE_ID}>`,
                    embeds: [embed]
                });

            await msg.react("✅");
            await msg.react("❌");

            await logAction(
                message.guild,
                "⚔️ Invasion Created",
                `**Army:** ${army}\n` +
                `**Time:** ${time}\n` +
                `**Server:** ${server}\n` +
                `**Created By:** ${message.author.tag}`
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

            if (
                !isHeadOfficer(
                    message
                )
            ) {

                return message.reply(
                    "❌ Head Officers only."
                );
            }

            const member =
                message.mentions.members.first();

            if (!member) {

                return message.reply(
                    `Usage: \`!${command} @USER NEW | OLD\``
                );
            }

            const cleanArgs =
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

            const newRoleName =
                cleanArgs[0];

            const oldRoleName =
                cleanArgs[1];

            const newRole =
                message.guild.roles.cache.find(
                    role =>
                        role.name
                            .toLowerCase() ===
                        newRoleName
                            ?.toLowerCase()
                );

            if (!newRole) {

                return message.reply(
                    "❌ New role not found."
                );
            }

            await member.roles.add(
                newRole
            );

            if (oldRoleName) {

                const oldRole =
                    message.guild.roles.cache.find(
                        role =>
                            role.name
                                .toLowerCase() ===
                            oldRoleName
                                .toLowerCase()
                    );

                if (oldRole) {
                    await member.roles.remove(
                        oldRole
                    );
                }
            }

            await logAction(
                message.guild,
                command === "promote"
                    ? "⬆️ Member Promoted"
                    : "⬇️ Member Demoted",
                `**Member:** ${member.user.tag}\n` +
                `**New Role:** ${newRole.name}\n` +
                `**Changed By:** ${message.author.tag}`
            );

            return message.reply(
                `✅ ${member} ${
                    command === "promote"
                        ? "promoted"
                        : "demoted"
                } to **${newRole.name}**.`
            );
        }

        /* =========================
           NEWS
           ========================= */

        if (
            command ===
            "news"
        ) {

            if (
                !isHeadOfficer(
                    message
                )
            ) {

                return message.reply(
                    "❌ Head Officers only."
                );
            }

            const [
                headline,
                article,
                author,
                link
            ] = splitParts(
                args
            );

            if (
                !headline ||
                !article ||
                !author
            ) {

                return message.reply(
                    "Usage: `!news HEADLINE | ARTICLE | AUTHOR | LINK`"
                );
            }

            const embed = {
                color: 0x3498DB,
                title:
                    `📰 ${headline}`,
                description:
                    article,
                footer: {
                    text:
                        `By ${author}`
                }
            };

            if (link) {
                embed.url = link;
            }

            await message.channel.send({
                embeds: [embed]
            });

            await logAction(
                message.guild,
                "📰 News Published",
                `**Headline:** ${headline}\n` +
                `**Author:** ${author}\n` +
                `**Published By:** ${message.author.tag}`
            );

            return;
        }
    }
);

/* =========================
   COMMAND LOGGING
   ========================= */

client.on(
    "messageCreate",
    async message => {

        if (
            message.author.bot ||
            !message.guild ||
            !message.content.startsWith(
                PREFIX
            )
        ) {
            return;
        }

        await logAction(
            message.guild,
            "🤖 Command Used",
            `**User:** ${message.author.tag}\n` +
            `**Channel:** ${message.channel}\n` +
            `**Command:** \`${message.content}\``
        );
    }
);

/* =========================
   MEMBER JOIN LOGGING
   ========================= */

client.on(
    "guildMemberAdd",
    async member => {

        await logAction(
            member.guild,
            "📥 Member Joined",
            `**User:** ${member.user.tag}\n` +
            `**ID:** ${member.id}`
        );
    }
);

/* =========================
   MEMBER LEAVE LOGGING
   ========================= */

client.on(
    "guildMemberRemove",
    async member => {

        await logAction(
            member.guild,
            "📤 Member Left",
            `**User:** ${member.user.tag}\n` +
            `**ID:** ${member.id}`
        );
    }
);

/* =========================
   MESSAGE DELETE LOGGING
   ========================= */

client.on(
    "messageDelete",
    async message => {

        if (
            !message.guild ||
            message.author?.bot
        ) {
            return;
        }

        await logAction(
            message.guild,
            "🗑️ Message Deleted",
            `**User:** ${
                message.author?.tag ||
                "Unknown"
            }\n` +
            `**Channel:** ${message.channel}\n` +
            `**Message:** ${
                message.content ||
                "Unknown"
            }`
        );
    }
);

/* =========================
   MESSAGE EDIT LOGGING
   ========================= */

client.on(
    "messageUpdate",
    async (
        oldMessage,
        newMessage
    ) => {

        if (
            !newMessage.guild ||
            newMessage.author?.bot
        ) {
            return;
        }

        if (
            oldMessage.content ===
            newMessage.content
        ) {
            return;
        }

        await logAction(
            newMessage.guild,
            "✏️ Message Edited",
            `**User:** ${
                newMessage.author?.tag ||
                "Unknown"
            }\n` +
            `**Channel:** ${newMessage.channel}\n` +
            `**Before:** ${
                oldMessage.content ||
                "Unknown"
            }\n` +
            `**After:** ${
                newMessage.content ||
                "Unknown"
            }`
        );
    }
);

/* =========================
   BOT STATUS
   ========================= */

const statusMessages = [
    "🎃 Halloween is coming!",
    "🟢 Join CP 24/7 now!",
    INVITE_LINK
];

setInterval(
    () => {

        if (!client.user) {
            return;
        }

        const status =
            statusMessages[
                Math.floor(
                    Date.now() / 30000
                ) %
                statusMessages.length
            ];

        client.user.setActivity(
            status,
            {
                type:
                    ActivityType.Playing
            }
        );
    },
    30000
);

/* =========================
   READY
   ========================= */

client.once(
    "ready",
    () => {

        console.log(
            "================================"
        );

        console.log(
            `Logged in as ${client.user.tag}`
        );

        console.log(
            `Servers: ${client.guilds.cache.size}`
        );

        console.log(
            "Logging system enabled."
        );

        console.log(
            "================================"
        );
    }
);

/* =========================
   TOKEN CHECK
   ========================= */

if (!process.env.TOKEN) {

    console.error(
        "❌ TOKEN environment variable is missing."
    );

    process.exit(1);
}

/* =========================
   LOGIN
   ========================= */

client.login(
    process.env.TOKEN
);
