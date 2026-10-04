const {
    Client,
    GatewayIntentBits,
    Partials,
    EmbedBuilder,
    PermissionsBitField,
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

const HEAD_OFFICER_ROLE_ID =
    "1554986440302133268";

const STAFF_ROLE_ID =
    "1554986440302133268";

const EDITOR_ROLE_ID =
    "1554994344560164865";

const MAP_FILE = "./mapData.json";
const ARMY_FILE = "./armyData.json";

const INVITE_LINK =
    "https://discord.gg/DdUT2FDCQh";

console.log("CPA Bot starting...");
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
    return SERVERS.find(
        server =>
            server.toLowerCase() ===
            name.trim().toLowerCase()
    );
}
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

function saveArmies() {
    fs.writeFileSync(
        ARMY_FILE,
        JSON.stringify(armies, null, 2)
    );
}

function getCurrentMonth() {
    const now = new Date();

    return (
        now.getFullYear() +
        "-" +
        String(now.getMonth() + 1).padStart(2, "0")
    );
}

if (!armies._system) {
    armies._system = {
        currentMonth: getCurrentMonth(),
        history: {}
    };
}

if (!armies._system.history) {
    armies._system.history = {};
}

for (const name of Object.keys(armies)) {
    if (name === "_system") continue;

    if (
        typeof armies[name].points !==
        "number"
    ) {
        armies[name].points = 1000;
    }

    if (
        typeof armies[name].monthlyChange !==
        "number"
    ) {
        armies[name].monthlyChange = 0;
    }
}

function checkMonthlyReset() {
    const currentMonth =
        getCurrentMonth();

    if (!armies._system) {
        armies._system = {
            currentMonth: currentMonth,
            history: {}
        };

        saveArmies();
        return;
    }

    if (
        armies._system.currentMonth ===
        currentMonth
    ) {
        return;
    }

    const oldMonth =
        armies._system.currentMonth;

    const rankings =
        Object.entries(armies)
            .filter(
                ([name]) =>
                    name !== "_system"
            )
            .map(([name, army]) => ({
                name,
                points:
                    typeof army.points ===
                    "number"
                        ? army.points
                        : 1000
            }))
            .sort(
                (a, b) =>
                    b.points - a.points
            );

    armies._system.history[oldMonth] =
        rankings;

    for (const name of Object.keys(armies)) {
        if (name === "_system") continue;

        armies[name].points = 1000;
        armies[name].monthlyChange = 0;
    }

    armies._system.currentMonth =
        currentMonth;

    saveArmies();

    console.log(
        `📅 Monthly reset completed for ${currentMonth}.`
    );
}

function findArmy(name) {
    return Object.keys(armies).find(
        army =>
            army !== "_system" &&
            army.toLowerCase() ===
            name.trim().toLowerCase()
    );
}

function isHeadOfficer(member) {
    return member.roles.cache.has(
        HEAD_OFFICER_ROLE_ID
    );
}

function addPoints(armyName, amount) {
    const army = findArmy(armyName);

    if (!army) {
        return false;
    }

    if (
        typeof armies[army].points !==
        "number"
    ) {
        armies[army].points = 1000;
    }

    if (
        typeof armies[army].monthlyChange !==
        "number"
    ) {
        armies[army].monthlyChange = 0;
    }

    armies[army].points += amount;
    armies[army].monthlyChange += amount;

    saveArmies();

    return true;
}

const SCORING = {
    battleWin: 10,
    battleLoss: -5,
    battleTie: 3,

    tournamentParticipation: 10,
    tournamentWin: 30,
    tournamentRunnerUp: 15,

    successfulInvasion: 15,
    defendInvasion: 10,

    eventNoShow: -10,
    ruleViolation: -15,
    fakeAttendance: -25
};

checkMonthlyReset();

setInterval(() => {
    checkMonthlyReset();
}, 60 * 60 * 1000);
let reportSessions = {};

function parseReport(text) {
    const lines = text
        .split("\n")
        .map(x => x.trim())
        .filter(x => x.length);

    if (!lines.length) {
        return null;
    }

    let armyName =
        lines[0]
            .replace(/^#+\s*/, "")
            .replace(/<:[^>]+>/g, "")
            .trim();

    const events = [];

    let current = null;

    for (const line of lines.slice(1)) {

        const numberMatch =
            line.match(/^(\d+)\.\s+(.+)$/);

        if (numberMatch) {

            if (current) {
                events.push(current);
            }

            current = {
                number:
                    Number(numberMatch[1]),

                title:
                    numberMatch[2].trim(),

                details: [],
                max: null,
                link: null
            };

            continue;
        }

        if (!current) continue;

        if (
            line.startsWith("http://") ||
            line.startsWith("https://")
        ) {
            current.link = line;
            continue;
        }

        const maxMatch =
            line.match(
                /max\s*:?\s*(\d+)/i
            );

        if (maxMatch) {
            current.max =
                Number(maxMatch[1]);
        }

        current.details.push(line);
    }

    if (current) {
        events.push(current);
    }

    return {
        army: armyName,
        events
    };
}

function reportPoints(session) {
    let total = 0;

    for (const event of session.events) {

        if (event.type === "battle") {

            if (event.result === "win") {
                total += SCORING.battleWin;
            }

            if (event.result === "loss") {
                total += SCORING.battleLoss;
            }

            if (event.result === "tie") {
                total += SCORING.battleTie;
            }
        }

        if (event.type === "tournament") {

            total +=
                SCORING.tournamentParticipation;

            if (event.result === "win") {
                total +=
                    SCORING.tournamentWin;
            }

            if (
                event.result ===
                "runner"
            ) {
                total +=
                    SCORING.tournamentRunnerUp;
            }
        }

        if (event.type === "invasion") {
            total +=
                SCORING.successfulInvasion;
        }

        if (event.type === "defense") {
            total +=
                SCORING.defendInvasion;
        }

        if (event.type === "penalty") {

            if (
                event.penalty ===
                "noshow"
            ) {
                total +=
                    SCORING.eventNoShow;
            }

            if (
                event.penalty ===
                "rule"
            ) {
                total +=
                    SCORING.ruleViolation;
            }

            if (
                event.penalty ===
                "fake"
            ) {
                total +=
                    SCORING.fakeAttendance;
            }
        }
    }

    return total;
}

function formatEventList(session) {
    return session.events
        .map(
            (event, index) =>
                `${index + 1}. **${event.title}**`
        )
        .join("\n");
}
client.on(
    "messageCreate",
    async message => {

        if (message.author.bot) return;

        /*
         * =========================
         * DM REPORT SYSTEM
         * =========================
         */

        if (!message.guild) {

            const userId =
                message.author.id;

            const content =
                message.content.trim();

            if (
                content.toLowerCase() ===
                "!report"
            ) {

                reportSessions[userId] = {
                    step: "waiting_report"
                };

                return message.author.send(
                    "📊 **Weekly Army Report**\n\n" +
                    "Paste your full weekly report now.\n\n" +
                    "Example:\n" +
                    "`# Army Name`\n" +
                    "`1. Event Name`\n" +
                    "`US - Solo`\n" +
                    "`Max: 25`\n" +
                    "`https://example.com/report`"
                );
            }

            const session =
                reportSessions[userId];

            if (!session) return;

            /*
             * WAITING FOR REPORT
             */

            if (
                session.step ===
                "waiting_report"
            ) {

                const parsed =
                    parseReport(content);

                if (
                    !parsed ||
                    !parsed.army ||
                    !parsed.events.length
                ) {

                    return message.author.send(
                        "❌ I couldn't read that report.\n\n" +
                        "Make sure it starts with the army name and numbered events."
                    );
                }

                const army =
                    findArmy(parsed.army);

                if (!army) {

                    delete reportSessions[userId];

                    return message.author.send(
                        `❌ **${parsed.army}** is not registered with the bot.`
                    );
                }

                session.army = army;
                session.events =
                    parsed.events;
                session.index = 0;
                session.step = "event_type";

                return message.author.send(
                    `📋 Report received for **${army}**!\n\n` +
                    `${formatEventList(session)}\n\n` +
                    `Let's classify event **1**:\n\n` +
                    `**${session.events[0].title}**\n\n` +
                    "Reply with one of:\n" +
                    "`battle`\n" +
                    "`tournament`\n" +
                    "`invasion`\n" +
                    "`defense`\n" +
                    "`regular`"
                );
            }

            /*
             * EVENT TYPE
             */

            if (
                session.step ===
                "event_type"
            ) {

                const answer =
                    content.toLowerCase();

                const valid = [
                    "battle",
                    "tournament",
                    "invasion",
                    "defense",
                    "regular"
                ];

                if (!valid.includes(answer)) {

                    return message.author.send(
                        "❌ Please reply with:\n" +
                        "`battle`, `tournament`, `invasion`, `defense`, or `regular`."
                    );
                }

                const event =
                    session.events[
                        session.index
                    ];

                event.type = answer;

                if (answer === "battle") {

                    session.step =
                        "battle_result";

                    return message.author.send(
                        "⚔️ **Battle detected.**\n\n" +
                        "Did you **win, lose, or tie**?\n\n" +
                        "Reply with:\n" +
                        "`win`\n" +
                        "`loss`\n" +
                        "`tie`"
                    );
                }

                if (
                    answer ===
                    "tournament"
                ) {

                    session.step =
                        "tournament_result";

                    return message.author.send(
                        "🏆 **Tournament detected.**\n\n" +
                        "What was the result?\n\n" +
                        "`participation`\n" +
                        "`win`\n" +
                        "`runner`"
                    );
                }

                return finishCurrentEvent(
                    message,
                    session
                );
            }

            /*
             * BATTLE RESULT
             */

            if (
                session.step ===
                "battle_result"
            ) {

                const answer =
                    content.toLowerCase();

                if (
                    ![
                        "win",
                        "loss",
                        "tie"
                    ].includes(answer)
                ) {

                    return message.author.send(
                        "❌ Reply with `win`, `loss`, or `tie`."
                    );
                }

                session.events[
                    session.index
                ].result = answer;

                return finishCurrentEvent(
                    message,
                    session
                );
            }

            /*
             * TOURNAMENT RESULT
             */

            if (
                session.step ===
                "tournament_result"
            ) {

                const answer =
                    content.toLowerCase();

                if (
                    ![
                        "participation",
                        "win",
                        "runner"
                    ].includes(answer)
                ) {

                    return message.author.send(
                        "❌ Reply with `participation`, `win`, or `runner`."
                    );
                }

                session.events[
                    session.index
                ].result = answer;

                return finishCurrentEvent(
                    message,
                    session
                );
            }

            return;
        }

        /*
         * =========================
         * NORMAL GUILD COMMANDS
         * =========================
         */

        if (
            !message.content.startsWith(
                PREFIX
            )
        ) return;

        checkMonthlyReset();

        const parts =
            message.content
                .slice(PREFIX.length)
                .trim()
                .split(/\s+/);

        const command =
            parts.shift().toLowerCase();

        const args = parts;

        if (command === "help") {

            const e =
                new EmbedBuilder()
                    .setColor("#3498DB")
                    .setTitle(
                        "📖 CPA Bot Help"
                    )
                    .setDescription(
                        "**⚔️ Military**\n" +
                        "`!invasion ARMY TIMESTAMP SERVER`\n" +
                        "`!battle ARMY TIMESTAMP OPPONENT`\n\n" +

                        "**🏆 Rankings**\n" +
                        "`!top10`\n" +
                        "`!lastmonth`\n\n" +

                        "**📊 Reports**\n" +
                        "DM the bot `!report`\n\n" +

                        "**🛡️ Moderation**\n" +
                        "`!warn @member reason`\n" +
                        "`!kick @member`\n" +
                        "`!ban @member`\n\n" +

                        "**👮 Staff**\n" +
                        "`!promote @member NEW | OLD`\n" +
                        "`!demote @member NEW | OLD`\n\n" +

                        "**📰 News**\n" +
                        "`!news HEADLINE | ARTICLE | AUTHOR | LINK`\n\n" +

                        "**🌎 Map**\n" +
                        "`!map`\n" +
                        "`!land add SERVER | ARMY`\n" +
                        "`!land remove SERVER`\n\n" +

                        "**🏴 Armies**\n" +
                        "`!army register NAME | #HEX | LINK | LEADERS`\n" +
                        "`!army remove NAME`\n" +
                        "`!armies`\n\n" +

                        "**📜 Rules**\n" +
                        "`!rules`"
                    );

            return message.channel.send({
                embeds: [e]
            });
        }

        if (command === "rules") {

            const e =
                new EmbedBuilder()
                    .setColor("#3498DB")
                    .setTitle(
                        "📜 CP 24/7 Rules"
                    )
                    .setDescription(
                        "**⚔️ BATTLE RULES**\n" +
                        "1. Battles must be scheduled.\n" +
                        "2. Use valid Discord timestamps.\n" +
                        "3. Staff approval is required.\n" +
                        "4. No early attacks.\n" +
                        "5. Respect the scheduled map.\n" +
                        "6. No unscheduled reinforcements.\n" +
                        "7. No exploiting.\n" +
                        "8. No battle interference.\n" +
                        "9. Follow battle objectives.\n" +
                        "10. No fake results.\n" +
                        "11. Results must be reported.\n" +
                        "12. Staff may pause or cancel battles.\n" +
                        "13. No spam scheduling.\n" +
                        "14. Respect participants.\n" +
                        "15. Follow server and map rules.\n\n" +

                        "**🌎 MAP RULES**\n" +
                        "• No unscheduled battles.\n" +
                        "• Respect map ownership.\n" +
                        "• No instant takeovers.\n" +
                        "• One battle per map.\n" +
                        "• Battle location must be clear.\n" +
                        "• No map spamming.\n" +
                        "• Respect battle times.\n" +
                        "• Staff decisions are final.\n" +
                        "• No map exploits.\n" +
                        "• Keep battles fair.\n" +
                        "• No fake map announcements.\n" +
                        "• Update map status after battles.\n\n" +

                        "**🛡️ SERVER RULES**\n" +
                        "1. Respect everyone.\n" +
                        "2. No spam.\n" +
                        "3. Keep chats appropriate.\n" +
                        "4. No advertising.\n" +
                        "5. Use channels correctly.\n" +
                        "6. Listen to staff.\n" +
                        "7. No toxic behavior.\n" +
                        "8. Protect privacy.\n" +
                        "9. No impersonation.\n" +
                        "10. Fair play during events.\n" +
                        "11. English in main chats.\n" +
                        "12. No exploits or malicious content.\n" +
                        "13. Keep usernames appropriate.\n" +
                        "14. Report problems properly.\n" +
                        "15. Have fun!"
                    );

            return message.channel.send({
                embeds: [e]
            });
        }
async function finishCurrentEvent(
    message,
    session
) {

    session.index++;

    if (
        session.index >=
        session.events.length
    ) {

        const total =
            reportPoints(session);

        addPoints(
            session.army,
            total
        );

        const army =
            findArmy(session.army);

        const newScore =
            armies[army].points;

        const breakdown =
            session.events
                .map(event => {

                    let points = 0;

                    if (
                        event.type ===
                        "battle"
                    ) {
                        if (
                            event.result ===
                            "win"
                        ) {
                            points =
                                SCORING.battleWin;
                        }

                        if (
                            event.result ===
                            "loss"
                        ) {
                            points =
                                SCORING.battleLoss;
                        }

                        if (
                            event.result ===
                            "tie"
                        ) {
                            points =
                                SCORING.battleTie;
                        }
                    }

                    if (
                        event.type ===
                        "tournament"
                    ) {

                        points =
                            SCORING
                                .tournamentParticipation;

                        if (
                            event.result ===
                            "win"
                        ) {
                            points +=
                                SCORING
                                    .tournamentWin;
                        }

                        if (
                            event.result ===
                            "runner"
                        ) {
                            points +=
                                SCORING
                                    .tournamentRunnerUp;
                        }
                    }

                    if (
                        event.type ===
                        "invasion"
                    ) {
                        points =
                            SCORING
                                .successfulInvasion;
                    }

                    if (
                        event.type ===
                        "defense"
                    ) {
                        points =
                            SCORING
                                .defendInvasion;
                    }

                    return (
                        `• ${event.title}: ` +
                        `${points >= 0 ? "+" : ""}` +
                        `${points}`
                    );
                })
                .join("\n");

        delete reportSessions[
            message.author.id
        ];

        return message.author.send(
            `✅ **Report calculated!**\n\n` +
            `🏴 **Army:** ${army}\n\n` +
            `**Event Breakdown:**\n` +
            `${breakdown}\n\n` +
            `📊 **Report Total:** ` +
            `${total >= 0 ? "+" : ""}${total}\n` +
            `🏆 **New Monthly Score:** ${newScore}\n\n` +
            `Your score has been saved.`
        );
    }

    session.step =
        "event_type";

    const event =
        session.events[
            session.index
        ];

    return message.author.send(
        `📋 **Event ${session.index + 1} of ${session.events.length}**\n\n` +
        `**${event.title}**\n\n` +
        "What type of event was this?\n\n" +
        "`battle`\n" +
        "`tournament`\n" +
        "`invasion`\n" +
        "`defense`\n" +
        "`regular`"
    );
}

if (
    typeof message !==
    "undefined"
) {
    // Prevent editor confusion.
}
async function finishCurrentEvent(
    message,
    session
) {

    session.index++;

    if (
        session.index >=
        session.events.length
    ) {

        const total =
            reportPoints(session);

        addPoints(
            session.army,
            total
        );

        const army =
            findArmy(session.army);

        const newScore =
            armies[army].points;

        const breakdown =
            session.events
                .map(event => {

                    let points = 0;

                    if (
                        event.type ===
                        "battle"
                    ) {
                        if (
                            event.result ===
                            "win"
                        ) {
                            points =
                                SCORING.battleWin;
                        }

                        if (
                            event.result ===
                            "loss"
                        ) {
                            points =
                                SCORING.battleLoss;
                        }

                        if (
                            event.result ===
                            "tie"
                        ) {
                            points =
                                SCORING.battleTie;
                        }
                    }

                    if (
                        event.type ===
                        "tournament"
                    ) {

                        points =
                            SCORING
                                .tournamentParticipation;

                        if (
                            event.result ===
                            "win"
                        ) {
                            points +=
                                SCORING
                                    .tournamentWin;
                        }

                        if (
                            event.result ===
                            "runner"
                        ) {
                            points +=
                                SCORING
                                    .tournamentRunnerUp;
                        }
                    }

                    if (
                        event.type ===
                        "invasion"
                    ) {
                        points =
                            SCORING
                                .successfulInvasion;
                    }

                    if (
                        event.type ===
                        "defense"
                    ) {
                        points =
                            SCORING
                                .defendInvasion;
                    }

                    return (
                        `• ${event.title}: ` +
                        `${points >= 0 ? "+" : ""}` +
                        `${points}`
                    );
                })
                .join("\n");

        delete reportSessions[
            message.author.id
        ];

        return message.author.send(
            `✅ **Report calculated!**\n\n` +
            `🏴 **Army:** ${army}\n\n` +
            `**Event Breakdown:**\n` +
            `${breakdown}\n\n` +
            `📊 **Report Total:** ` +
            `${total >= 0 ? "+" : ""}${total}\n` +
            `🏆 **New Monthly Score:** ${newScore}\n\n` +
            `Your score has been saved.`
        );
    }

    session.step =
        "event_type";

    const event =
        session.events[
            session.index
        ];

    return message.author.send(
        `📋 **Event ${session.index + 1} of ${session.events.length}**\n\n` +
        `**${event.title}**\n\n` +
        "What type of event was this?\n\n" +
        "`battle`\n" +
        "`tournament`\n" +
        "`invasion`\n" +
        "`defense`\n" +
        "`regular`"
    );
}

if (
    typeof message !==
    "undefined"
) {
    // Prevent editor confusion.
}
    if (
        command === "invasion" ||
        command === "battle"
    ) {

        const army =
            args[0];

        const timestamp =
            Number(args[1]);

        const target =
            args.slice(2).join(" ");

        if (
            !army ||
            !timestamp ||
            !target
        ) {

            return message.reply(
                `Usage: \`!${command} ARMY TIMESTAMP TARGET\``
            );
        }

        if (
            !Number.isInteger(timestamp)
        ) {

            return message.reply(
                "❌ Invalid timestamp."
            );
        }

        const date =
            new Date(
                timestamp * 1000
            );

        if (
            date <= new Date()
        ) {

            return message.reply(
                "❌ Event must be in the future."
            );
        }

        const e =
            new EmbedBuilder()
                .setColor(
                    command ===
                    "invasion"
                        ? "#FF0000"
                        : "#3498DB"
                )
                .setTitle(
                    command ===
                    "invasion"
                        ? "⚔️ Invasion Notice"
                        : "⚔️ Battle Notice"
                )
                .setDescription(
                    `**Army:** ${army}\n` +
                    `**Time:** <t:${timestamp}:F>\n` +
                    `**Target:** ${target}`
                )
                .setFooter({
                    text:
                        "React ✅ for staff approval"
                });

        const msg =
            await message.channel.send({
                content:
                    `<@&${STAFF_ROLE_ID}>`,
                embeds: [e]
            });

        await msg.react("✅");
        await msg.react("❌");

        return;
    }

    if (command === "warn") {

        if (
            !message.member.permissions.has(
                PermissionsBitField.Flags
                    .ModerateMembers
            )
        ) {
            return message.reply(
                "❌ No permission."
            );
        }

        const member =
            message.mentions.members.first();

        if (!member) {
            return message.reply(
                "Usage: `!warn @member reason`"
            );
        }

        const reason =
            args.slice(1).join(" ") ||
            "No reason.";

        return message.channel.send(
            `⚠️ ${member} warned.\nReason: ${reason}`
        );
    }

    if (command === "kick") {

        if (
            !message.member.permissions.has(
                PermissionsBitField.Flags
                    .KickMembers
            )
        ) {
            return message.reply(
                "❌ No permission."
            );
        }

        const member =
            message.mentions.members.first();

        if (!member) {
            return message.reply(
                "Usage: `!kick @member`"
            );
        }

        await member.kick();

        return message.channel.send(
            `👢 ${member.user.tag} was kicked.`
        );
    }

    if (command === "ban") {

        if (
            !message.member.permissions.has(
                PermissionsBitField.Flags
                    .BanMembers
            )
        ) {
            return message.reply(
                "❌ No permission."
            );
        }

        const member =
            message.mentions.members.first();

        if (!member) {
            return message.reply(
                "Usage: `!ban @member`"
            );
        }

        await member.ban();

        return message.channel.send(
            `🔨 ${member.user.tag} was banned.`
        );
    }
    if (
        command === "promote" ||
        command === "demote"
    ) {

        if (
            !message.member.permissions.has(
                PermissionsBitField.Flags
                    .ManageRoles
            )
        ) {

            return message.reply(
                "❌ No permission."
            );
        }

        const member =
            message.mentions.members.first();

        const d =
            args
                .slice(1)
                .join(" ")
                .split("|")
                .map(x => x.trim());

        if (
            !member ||
            !d[0] ||
            !d[1]
        ) {

            return message.reply(
                `Usage: \`!${command} @member NEW ROLE | OLD ROLE\``
            );
        }

        const newRole =
            message.guild.roles.cache.find(
                role =>
                    role.name.toLowerCase() ===
                    d[0].toLowerCase()
            );

        const oldRole =
            message.guild.roles.cache.find(
                role =>
                    role.name.toLowerCase() ===
                    d[1].toLowerCase()
            );

        if (!newRole) {

            return message.reply(
                `❌ Role **${d[0]}** not found.`
            );
        }

        if (!oldRole) {

            return message.reply(
                `❌ Role **${d[1]}** not found.`
            );
        }

        await member.roles.add(
            newRole
        );

        await member.roles.remove(
            oldRole
        );

        if (
            command === "promote"
        ) {

            return message.channel.send(
                `⬆️ ${member} promoted to **${newRole.name}**.`
            );
        }

        return message.channel.send(
            `⬇️ ${member} demoted to **${newRole.name}**.`
        );
    }
    if (command === "news") {

        if (
            !message.member.roles.cache.has(
                EDITOR_ROLE_ID
            )
        ) {

            return message.reply(
                "❌ No permission."
            );
        }

        const d =
            args
                .join(" ")
                .split("|")
                .map(x => x.trim());

        if (
            !d[0] ||
            !d[1] ||
            !d[2]
        ) {

            return message.reply(
                "Usage: `!news HEADLINE | ARTICLE | AUTHOR | LINK`"
            );
        }

        const e =
            new EmbedBuilder()
                .setColor("#3498DB")
                .setTitle(d[0])
                .setDescription(d[1])
                .setAuthor({
                    name: d[2]
                })
                .setTimestamp();

        if (
            d[3] &&
            d[3].startsWith("http")
        ) {

            e.setURL(d[3]);
        }

        await message.channel.send({
            embeds: [e]
        });

        await message.delete()
            .catch(() => {});

        return;
    }

    if (command === "map") {

        const e =
            new EmbedBuilder()
                .setColor("#3498DB")
                .setTitle(
                    "🌎 CP 24/7 World Map"
                );

        let text = "";

        for (
            const server of SERVERS
        ) {

            const line =
                `**${server}** — ` +
                `${mapData[server]}\n`;

            if (
                text.length +
                line.length >
                1000
            ) {

                e.addFields({
                    name:
                        "Territories",
                    value:
                        text
                });

                text = "";
            }

            text += line;
        }

        if (text) {

            e.addFields({
                name:
                    "Territories",
                value:
                    text
            });
        }

        return message.channel.send({
            embeds: [e]
        });
    }

    if (command === "land") {

        if (
            !isHeadOfficer(
                message.member
            )
        ) {

            return message.reply(
                "❌ Head Officers only."
            );
        }

        const action =
            args[0];

        if (action === "add") {

            const d =
                args
                    .slice(1)
                    .join(" ")
                    .split("|")
                    .map(x => x.trim());

            const server =
                findServer(d[0]);

            if (!server) {

                return message.reply(
                    "❌ Server not found."
                );
            }

            if (!d[1]) {

                return message.reply(
                    "Usage: `!land add SERVER | ARMY`"
                );
            }

            mapData[server] =
                d[1];

            saveMap();

            return message.channel.send(
                `🏴 **${d[1]}** captured **${server}**!`
            );
        }

        if (action === "remove") {

            const server =
                findServer(
                    args
                        .slice(1)
                        .join(" ")
                );

            if (!server) {

                return message.reply(
                    "❌ Server not found."
                );
            }

            mapData[server] =
                "Freeland";

            saveMap();

            return message.channel.send(
                `🏳️ **${server}** returned to Freeland.`
            );
        }
    }
    if (command === "army") {

        const action =
            args[0];

        if (
            !isHeadOfficer(
                message.member
            )
        ) {

            return message.reply(
                "❌ Head Officers only."
            );
        }

        const d =
            args
                .slice(1)
                .join(" ")
                .split("|")
                .map(x => x.trim());

        if (action === "register") {

            if (
                !d[0] ||
                !d[1] ||
                !d[2] ||
                !d[3]
            ) {

                return message.reply(
                    "Usage: `!army register NAME | #HEX | LINK | LEADERS`"
                );
            }

            if (findArmy(d[0])) {

                return message.reply(
                    "❌ That army is already registered."
                );
            }

            armies[d[0]] = {
                color: d[1],
                link: d[2],
                leaders: d[3],
                points: 1000,
                monthlyChange: 0
            };

            saveArmies();

            return message.reply(
                `🏴 **${d[0]}** registered with **1,000 points**!`
            );
        }

        if (action === "remove") {

            const name =
                args
                    .slice(1)
                    .join(" ");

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
                `🗑️ **${army}** removed!`
            );
        }
    }

    if (command === "armies") {

        const list =
            Object.keys(armies)
                .filter(
                    x => x !== "_system"
                );

        if (!list.length) {

            return message.channel.send(
                "🏴 No armies registered."
            );
        }

        const sorted =
            list.sort(
                (a, b) =>
                    armies[b].points -
                    armies[a].points
            );

        return message.channel.send(
            `🏴 **Registered Armies**\n\n` +
            sorted
                .map(
                    (x, i) =>
                        `**${i + 1}.** ${x} — ` +
                        `**${armies[x].points}** points`
                )
                .join("\n")
        );
    }

    if (command === "top10") {

        checkMonthlyReset();

        const list =
            Object.keys(armies)
                .filter(
                    x => x !== "_system"
                )
                .sort(
                    (a, b) =>
                        armies[b].points -
                        armies[a].points
                )
                .slice(0, 10);

        if (!list.length) {

            return message.channel.send(
                "🏆 No armies are registered yet."
            );
        }

        const medals = [
            "🥇",
            "🥈",
            "🥉"
        ];

        const text =
            list
                .map(
                    (name, index) => {

                        const medal =
                            medals[index] ||
                            `**${index + 1}.**`;

                        const change =
                            armies[name]
                                .monthlyChange ||
                            0;

                        return (
                            `${medal} ` +
                            `**${name}** — ` +
                            `**${armies[name].points}** points ` +
                            `(${change >= 0 ? "+" : ""}${change})`
                        );
                    }
                )
                .join("\n");

        const e =
            new EmbedBuilder()
                .setColor("#F1C40F")
                .setTitle(
                    "🏆 CP 24/7 — Top 10"
                )
                .setDescription(
                    `**Month:** ${getCurrentMonth()}\n\n` +
                    text
                )
                .setFooter({
                    text:
                        "All armies start each month at 1,000 points."
                });

        return message.channel.send({
            embeds: [e]
        });
    }

    if (command === "lastmonth") {

        const history =
            armies._system.history;

        const months =
            Object.keys(history);

        if (!months.length) {

            return message.channel.send(
                "📊 No previous month has been recorded yet."
            );
        }

        const month =
            months[months.length - 1];

        const rankings =
            history[month];

        const text =
            rankings
                .slice(0, 10)
                .map(
                    (army, index) =>
                        `**${index + 1}.** ` +
                        `${army.name} — ` +
                        `**${army.points}** points`
                )
                .join("\n");

        const e =
            new EmbedBuilder()
                .setColor("#9B59B6")
                .setTitle(
                    `📊 Previous Month — ${month}`
                )
                .setDescription(
                    text ||
                    "No rankings available."
                );

        return message.channel.send({
            embeds: [e]
        });
    }
    }
);

let statusIndex = 0;

client.once(
    "ready",
    () => {

        console.log(
            `${client.user.tag} is online!`
        );

        updatePresence();

        setInterval(
            () => {

                statusIndex++;

                if (
                    statusIndex > 2
                ) {
                    statusIndex = 0;
                }

                updatePresence();

            },
            30000
        );
    }
);

function updatePresence() {

    const now =
        new Date();

    let halloween =
        new Date(
            now.getFullYear(),
            9,
            31
        );

    if (
        now > halloween
    ) {

        halloween =
            new Date(
                now.getFullYear() + 1,
                9,
                31
            );
    }

    const days =
        Math.ceil(
            (
                halloween -
                now
            ) /
            86400000
        );

    if (
        statusIndex === 0
    ) {

        client.user.setActivity(
            `${days} days until Halloween`,
            {
                type:
                    ActivityType.Watching
            }
        );

    } else if (
        statusIndex === 1
    ) {

        client.user.setActivity(
            "Join now!",
            {
                type:
                    ActivityType.Playing
            }
        );

    } else {

        client.user.setActivity(
            INVITE_LINK,
            {
                type:
                    ActivityType.Playing
            }
        );
    }
}

client.on(
    "messageReactionAdd",
    async (
        reaction,
        user
    ) => {

        if (user.bot) return;

        if (
            reaction.emoji.name !==
            "✅"
        ) return;

        const guild =
            reaction.message.guild;

        if (!guild) return;

        const member =
            await guild.members
                .fetch(user.id)
                .catch(() => null);

        if (!member) return;

        if (
            !member.roles.cache.has(
                STAFF_ROLE_ID
            )
        ) return;

        const embed =
            reaction.message.embeds[0];

        if (!embed) return;

        if (
            reaction.message
                .scheduledEventCreated
        ) return;

        const lines =
            embed.description
                ?.split("\n") ||
            [];

        const army =
            lines[0]
                ?.replace(
                    "**Army:** ",
                    ""
                );

        const target =
            lines[2]
                ?.replace(
                    "**Target:** ",
                    ""
                );

        const match =
            lines[1]
                ?.match(
                    /<t:(\d+):F>/
                );

        const timestamp =
            match?.[1];

        if (
            !army ||
            !target ||
            !timestamp
        ) return;

        const start =
            new Date(
                Number(timestamp) *
                1000
            );

        const end =
            new Date(
                start.getTime() +
                60 * 60 * 1000
            );

        try {

            const event =
                await guild
                    .scheduledEvents
                    .create({

                        name:
                            `${
                                embed.title
                                    ?.replace(
                                        "⚔️ ",
                                        ""
                                    ) ||
                                "CPA Event"
                            } - ${army}`,

                        scheduledStartTime:
                            start,

                        scheduledEndTime:
                            end,

                        privacyLevel:
                            2,

                        entityType:
                            3,

                        entityMetadata: {
                            location:
                                target
                        },

                        description:
                            `Army: ${army}\n` +
                            `Target: ${target}`
                    });

            await reaction.message.reply(
                `📅 **Discord Event created!**\n` +
                `**${event.name}**`
            );

        } catch (error) {

            console.error(
                "Could not create event:",
                error
            );

            await reaction.message.reply(
                "❌ I couldn't create the Discord event. Make sure I have **Manage Events** permission."
            );
        }
    }
);

if (
    !process.env.TOKEN
) {

    console.error(
        "❌ TOKEN environment variable is missing!"
    );

} else {

    client.login(
        process.env.TOKEN
    );
}