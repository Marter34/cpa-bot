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
    partials: [Partials.Channel]
});

const PREFIX = "!";

const HEAD_OFFICER_ROLE_ID = "1554986440302133268";
const STAFF_ROLE_ID = "1554986440302133268";
const EDITOR_ROLE_ID = "1554994344560164865";

const MAP_FILE = "./mapData.json";
const ARMY_FILE = "./armyData.json";

const INVITE_LINK = "https://discord.gg/dy26j5aqvA";

let reportSessions = {};


/* =========================
   MAP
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
    } catch {
        mapData = {};
    }
}

for (const server of SERVERS) {
    if (!mapData[server]) {
        mapData[server] = "Freeland";
    }
}

function saveMap() {
    fs.writeFileSync(
        MAP_FILE,
        JSON.stringify(mapData, null, 2)
    );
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
    } catch {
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

    if (typeof armies[army].points !== "number") {
        armies[army].points = 1000;
    }
}

function saveArmies() {
    fs.writeFileSync(
        ARMY_FILE,
        JSON.stringify(armies, null, 2)
    );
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

    armies[army].points =
        (armies[army].points || 1000) + amount;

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

function resetMonth() {
    if (armies._system.month === currentMonth()) {
        return;
    }

    const oldMonth = armies._system.month;

    armies._system.history[oldMonth] =
        Object.keys(armies)
            .filter(a => a !== "_system")
            .sort(
                (a, b) =>
                    armies[b].points -
                    armies[a].points
            )
            .map(a => ({
                name: a,
                points: armies[a].points
            }));

    for (const army in armies) {
        if (army !== "_system") {
            armies[army].points = 1000;
        }
    }

    armies._system.month = currentMonth();

    saveArmies();
}

resetMonth();

setInterval(resetMonth, 3600000);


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

    if (
        type === "invasion" ||
        type === "defense"
    ) {
        return 10;
    }

    return SCORE[type] ?? 0;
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

    return events;
}

function findReportArmy(event) {

    const names = Object.keys(armies)
        .filter(a => a !== "_system");

    return names.find(
        army =>
            event.text
                .toLowerCase()
                .includes(
                    army.toLowerCase()
                )
    );
}

async function finishEvent(
    message,
    session,
    type,
    result
) {

    const event =
        session.events[session.index];

    const army = findReportArmy(event);

    if (!army) {

        return message.author.send(
            `⚠️ I couldn't find the army in **${event.name}**.\n` +
            "Make sure the army is registered."
        );
    }

    const success =
        award(
            army,
            type,
            result
        );

    if (!success) {

        return message.author.send(
            "⚠️ I couldn't award points for this event."
        );
    }

    const amount =
        points(type, result);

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
            `${amount >= 0 ? "+" : ""}${amount} points.`
        );
    }

    session.step = "type";

    return message.author.send(
        `✅ **${event.name}** processed.\n\n` +
        `Next event: **${session.events[session.index].name}**\n` +
        "Type: battle, tournament, invasion, " +
        "defense, noshow, rule, or fake"
    );
}


/* =========================
   REPORT DMS
   ========================= */

client.on(
    "messageCreate",
    async message => {

        if (message.author.bot) return;

        if (message.guild) return;

        let session =
            reportSessions[
                message.author.id
            ];

        if (
            message.content
                .toLowerCase()
                .trim() === "!report"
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

        if (!session) return;

        if (session.step === "report") {

            session.events =
                parseReport(
                    message.content
                );

            if (!session.events.length) {

                return message.author.send(
                    "❌ I couldn't find any numbered events.\n" +
                    "Please send the report again."
                );
            }

            session.index = 0;
            session.step = "type";

            return message.author.send(
                `Event 1: **${session.events[0].name}**\n\n` +
                "Type: battle, tournament, invasion, " +
                "defense, noshow, rule, or fake"
            );
        }

        if (session.step === "type") {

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

            if (!validTypes.includes(type)) {

                return message.author.send(
                    "❌ Use: battle, tournament, invasion, " +
                    "defense, noshow, rule, or fake."
                );
            }

            session.type = type;

            if (type === "battle") {

                session.step = "result";

                return message.author.send(
                    "Battle result?\n" +
                    "**win, loss, or tie**"
                );
            }

            return finishEvent(
                message,
                session,
                type,
                null
            );
        }

        if (session.step === "result") {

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
);


/* =========================
   PERMISSION HELPERS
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

function splitParts(args) {

    return args
        .join(" ")
        .split("|")
        .map(x => x.trim());
}


/* =========================
   COMMANDS
   ========================= */

client.on(
    "messageCreate",
    async message => {

        if (message.author.bot) return;

        if (
            !message.guild ||
            !message.content.startsWith(PREFIX)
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

        if (!command) return;


        /* HELP */

        if (command === "help") {

            return message.reply(
                "**CP 24/7 BOT**\n\n" +
                "`!report`\n" +
                "`!rules`\n" +
                "`!map`\n" +
                "`!armies`\n" +
                "`!top10`\n" +
                "`!lastmonth`\n" +
                "`!army register`\n" +
                "`!army remove`\n" +
                "`!land add`\n" +
                "`!land remove`\n" +
                "`!battle`\n" +
                "`!invasion`\n" +
                "`!promote`\n" +
                "`!demote`\n" +
                "`!news`"
            );
        }


        /* RULES */

        if (command === "rules") {

            return message.reply(
                "**📜 MAP RULES**\n" +
                "Respect territory and other armies.\n\n" +

                "**⚔️ BATTLE RULES**\n" +
                "No cheating, exploiting, or fake attendance.\n\n" +

                "**💬 SERVER RULES**\n" +
                "No spam, harassment, or inappropriate content."
            );
        }


        /* MAP */

        if (command === "map") {

            return message.reply(
                SERVERS
                    .map(
                        server =>
                            `**${server}** — ${mapData[server]}`
                    )
                    .join("\n")
            );
        }


        /* ARMIES */

        if (command === "armies") {

            const list =
                Object.keys(armies)
                    .filter(
                        army =>
                            army !== "_system"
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


        /* TOP 10 */

        if (command === "top10") {

            const top =
                Object.keys(armies)
                    .filter(
                        army =>
                            army !== "_system"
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


        /* LAST MONTH */

        if (command === "lastmonth") {

            const history =
                armies._system.history;

            const months =
                Object.keys(history);

            if (!months.length) {

                return message.reply(
                    "❌ No previous month saved yet."
                );
            }

            const last =
                history[
                    months[months.length - 1]
                ];

            return message.reply(
                last
                    .map(
                        (army, index) =>
                            `**${index + 1}. ${army.name}** — ${army.points}`
                    )
                    .join("\n")
            );
        }


        /* ARMY COMMAND */

        if (command === "army") {

            if (!isHeadOfficer(message)) {

                return message.reply(
                    "❌ Head Officers only."
                );
            }

            const subcommand =
                args.shift()?.toLowerCase();


            /* REGISTER */

            if (subcommand === "register") {

                const [
                    name,
                    hex,
                    link,
                    leaders
                ] = splitParts(args);

                if (
                    !name ||
                    !hex ||
                    !link ||
                    !leaders
                ) {

                    return message.reply(
                        "Usage:\n" +
                        "`!army register NAME | HEX | LINK | LEADERS`"
                    );
                }

                if (findArmy(name)) {

                    return message.reply(
                        "❌ That army is already registered."
                    );
                }

                armies[name] = {
                    hex: hex,
                    link: link,
                    leaders: leaders,
                    points: 1000
                };

                saveArmies();

                return message.reply(
                    `✅ **${name}** registered!\n` +
                    `Starting score: **1,000 points**`
                );
            }


            /* REMOVE */

            if (subcommand === "remove") {

                const name =
                    args.join(" ").trim();

                const army =
                    findArmy(name);

                if (!army) {

                    return message.reply(
                        "❌ Army not found."
                    );
                }

                delete armies[army];

                saveArmies();

                return message.reply(
                    `✅ **${army}** removed.`
                );
            }

            return message.reply(
                "Use `!army register` or `!army remove`."
            );
        }


        /* LAND */

        if (command === "land") {

            if (!isHeadOfficer(message)) {

                return message.reply(
                    "❌ Head Officers only."
                );
            }

            const subcommand =
                args.shift()?.toLowerCase();


            if (subcommand === "add") {

                const [
                    serverName,
                    armyName
                ] = splitParts(args);

                const server =
                    findServer(serverName);

                const army =
                    findArmy(armyName);

                if (!server || !army) {

                    return message.reply(
                        "❌ Invalid server or army."
                    );
                }

                mapData[server] = army;

                saveMap();

                return message.reply(
                    `✅ **${server}** is now controlled by **${army}**.`
                );
            }


            if (subcommand === "remove") {

                const server =
                    findServer(
                        args.join(" ")
                    );

                if (!server) {

                    return message.reply(
                        "❌ Server not found."
                    );
                }

                mapData[server] = "Freeland";

                saveMap();

                return message.reply(
                    `✅ **${server}** is now Freeland.`
                );
            }

            return message.reply(
                "Use `!land add` or `!land remove`."
            );
        }


        /* BATTLE */

        if (command === "battle") {

            if (!isStaff(message)) {

                return message.reply(
                    "❌ Staff only."
                );
            }

            const army =
                findArmy(args[0]);

            const timestamp =
                args[1];

            const opponent =
                args.slice(2).join(" ");

            if (
                !army ||
                !timestamp ||
                !opponent
            ) {

                return message.reply(
                    "Usage:\n" +
                    "`!battle ARMY TIMESTAMP OPPONENT`"
                );
            }

            return message.reply(
                `⚔️ Battle created for **${army}** against **${opponent}**.`
            );
        }


        /* INVASION */

        if (command === "invasion") {

            if (!isStaff(message)) {

                return message.reply(
                    "❌ Staff only."
                );
            }

            const army =
                findArmy(args[0]);

            const timestamp =
                args[1];

            const server =
                findServer(
                    args.slice(2).join(" ")
                );

            if (
                !army ||
                !timestamp ||
                !server
            ) {

                return message.reply(
                    "Usage:\n" +
                    "`!invasion ARMY TIMESTAMP SERVER`"
                );
            }

            return message.reply(
                `🚨 Invasion created for **${army}** at **${server}**.`
            );
        }


        /* PROMOTE */

        if (command === "promote") {

            if (!isHeadOfficer(message)) {

                return message.reply(
                    "❌ Head Officers only."
                );
            }

            const member =
                message.mentions.members.first();

            if (!member) {

                return message.reply(
                    "Usage: `!promote @USER NEW | OLD`"
                );
            }

            const text =
                args
                    .filter(
                        x =>
                            !x.includes(
                                member.id
                            )
                    )
                    .join(" ");

            const [
                newRoleName,
                oldRoleName
            ] =
                text
                    .split("|")
                    .map(
                        x => x.trim()
                    );

            const newRole =
                message.guild.roles.cache.find(
                    role =>
                        role.name.toLowerCase() ===
                        newRoleName?.toLowerCase()
                );

            if (!newRole) {

                return message.reply(
                    "❌ New role not found."
                );
            }

            await member.roles.add(newRole);

            if (oldRoleName) {

                const oldRole =
                    message.guild.roles.cache.find(
                        role =>
                            role.name.toLowerCase() ===
                            oldRoleName.toLowerCase()
                    );

                if (oldRole) {
                    await member.roles.remove(
                        oldRole
                    );
                }
            }

            return message.reply(
                `✅ ${member} promoted to **${newRole.name}**.`
            );
        }


        /* DEMOTE */

        if (command === "demote") {

            if (!isHeadOfficer(message)) {

                return message.reply(
                    "❌ Head Officers only."
                );
            }

            const member =
                message.mentions.members.first();

            if (!member) {

                return message.reply(
                    "Usage: `!demote @USER NEW | OLD`"
                );
            }

            const text =
                args
                    .filter(
                        x =>
                            !x.includes(
                                member.id
                            )
                    )
                    .join(" ");

            const [
                newRoleName,
                oldRoleName
            ] =
                text
                    .split("|")
                    .map(
                        x => x.trim()
                    );

            const newRole =
                message.guild.roles.cache.find(
                    role =>
                        role.name.toLowerCase() ===
                        newRoleName?.toLowerCase()
                );

            if (!newRole) {

                return message.reply(
                    "❌ New role not found."
                );
            }

            await member.roles.add(newRole);

            if (oldRoleName) {

                const oldRole =
                    message.guild.roles.cache.find(
                        role =>
                            role.name.toLowerCase() ===
                            oldRoleName.toLowerCase()
                    );

                if (oldRole) {
                    await member.roles.remove(
                        oldRole
                    );
                }
            }

            return message.reply(
                `✅ ${member} demoted to **${newRole.name}**.`
            );
        }


        /* NEWS */

        if (command === "news") {

            if (!isHeadOfficer(message)) {

                return message.reply(
                    "❌ Head Officers only."
                );
            }

            const [
                headline,
                article,
                author,
                link
            ] = splitParts(args);

            if (
                !headline ||
                !article ||
                !author
            ) {

                return message.reply(
                    "Usage:\n" +
                    "`!news HEADLINE | ARTICLE | AUTHOR | LINK`"
                );
            }

            return message.channel.send(
                `📰 **${headline}**\n\n` +
                `${article}\n\n` +
                `— ${author}` +
                (link ? `\n${link}` : "")
            );
        }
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

setInterval(() => {

    if (!client.user) return;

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
            type: ActivityType.Playing
        }
    );

}, 30000);


/* =========================
   READY
   ========================= */

client.once(
    "ready",
    () => {

        console.log(
            `Logged in as ${client.user.tag}`
        );

        console.log(
            `Serving ${client.guilds.cache.size} server(s).`
        );
    }
);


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
