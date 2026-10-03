const {
    Client,
    GatewayIntentBits,
    EmbedBuilder,
    PermissionsBitField,
    ActivityType
} = require("discord.js");

const express = require("express");
const fs = require("fs");


// ==========================================
// WEB SERVER
// ==========================================

const app = express();

app.get("/", (req, res) => {
    res.send("CPA Bot Online");
});

app.listen(process.env.PORT || 3000, () => {
    console.log("Web server online.");
});


// ==========================================
// DISCORD CLIENT
// ==========================================

const client = new Client({
    intents: [
        GatewayIntentBits.Guilds,
        GatewayIntentBits.GuildMessages,
        GatewayIntentBits.MessageContent,
        GatewayIntentBits.GuildMembers,
        GatewayIntentBits.GuildMessageReactions
    ]
});


// ==========================================
// SETTINGS
// ==========================================

const PREFIX = "!";

const HEAD_OFFICER_ROLE_ID = "1554986440302133268";

const STAFF_ROLE_ID = "1554986440302133268";

const EDITOR_ROLE_ID = "1554994344560164865";


// ==========================================
// CP 24/7 WORLD MAP
// ==========================================

const MAP_FILE = "./mapData.json";

const MAP_SERVERS = [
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
        console.error(
            "Could not load mapData.json. Creating a new map."
        );

        mapData = {};
    }
}


// Make every unowned server Freeland
for (const server of MAP_SERVERS) {
    if (!mapData[server]) {
        mapData[server] = "Freeland";
    }
}


function saveMap() {
    fs.writeFileSync(
        MAP_FILE,
        JSON.stringify(mapData, null, 4)
    );
}

saveMap();


function findServer(serverName) {
    return MAP_SERVERS.find(
        server =>
            server.toLowerCase() ===
            serverName.trim().toLowerCase()
    );
}


// ==========================================
// ARMY REGISTRY
// ==========================================

const ARMY_FILE = "./armyData.json";

let armyData = {};

if (fs.existsSync(ARMY_FILE)) {
    try {
        armyData = JSON.parse(
            fs.readFileSync(ARMY_FILE, "utf8")
        );
    } catch (error) {
        console.error(
            "Could not load armyData.json. Creating a new registry."
        );

        armyData = {};
    }
}


function saveArmies() {
    fs.writeFileSync(
        ARMY_FILE,
        JSON.stringify(armyData, null, 4)
    );
}


function findArmy(armyName) {
    const key = Object.keys(armyData).find(
        name =>
            name.toLowerCase() ===
            armyName.trim().toLowerCase()
    );

    return key || null;
}


// ==========================================
// PERMISSION CHECK
// ==========================================

function isHeadOfficer(member) {
    return member.roles.cache.has(
        HEAD_OFFICER_ROLE_ID
    );
}


// ==========================================
// BOT READY
// ==========================================

client.once("ready", () => {

    console.log(`${client.user.tag} is online!`);

    updatePresence();

    setInterval(
        updatePresence,
        60 * 60 * 1000
    );
});


// ==========================================
// HALLOWEEN COUNTDOWN
// ==========================================

function updatePresence() {

    const now = new Date();

    const halloween = new Date(
        now.getFullYear(),
        9,
        31
    );

    if (now > halloween) {
        halloween.setFullYear(
            halloween.getFullYear() + 1
        );
    }

    const difference =
        halloween - now;

    const days = Math.ceil(
        difference /
        (1000 * 60 * 60 * 24)
    );

    client.user.setActivity(
        `${days} days until Halloween`,
        {
            type: ActivityType.Watching
        }
    );
}


// ==========================================
// COMMAND HANDLER
// ==========================================

client.on("messageCreate", async message => {

    if (message.author.bot) return;

    if (!message.content.startsWith(PREFIX)) {
        return;
    }

    const args = message.content
        .slice(PREFIX.length)
        .trim()
        .split(/\s+/);

    const command =
        args.shift().toLowerCase();


    // ======================================
    // INVASION
    // ======================================

    if (command === "invasion") {

        const army = args[0];
        const timestamp = args[1];
        const server = args.slice(2).join(" ");

        if (!army || !timestamp || !server) {

            return message.reply(
                "Usage: `!invasion ARMY TIMESTAMP SERVER`"
            );
        }

        const embed = new EmbedBuilder()
            .setColor("Red")
            .setTitle("⚔️ Invasion Notice")
            .setDescription(
                `**Army:** ${army}\n` +
                `**Time:** ${timestamp}\n` +
                `**Server:** ${server}`
            )
            .setTimestamp();

        const sent =
            await message.channel.send({
                content:
                    `<@&${STAFF_ROLE_ID}>`,
                embeds: [embed]
            });

        await sent.react("✅");
        await sent.react("❌");

        return;
    }


    // ======================================
    // BATTLE
    // ======================================

    if (command === "battle") {

        const army = args[0];
        const timestamp = args[1];
        const opponent =
            args.slice(2).join(" ");

        if (!army || !timestamp || !opponent) {

            return message.reply(
                "Usage: `!battle ARMY TIMESTAMP OPPONENT`"
            );
        }

        const embed = new EmbedBuilder()
            .setColor("Blue")
            .setTitle("⚔️ Battle Notice")
            .setDescription(
                `**Army:** ${army}\n` +
                `**Time:** ${timestamp}\n` +
                `**Opponent:** ${opponent}`
            )
            .setTimestamp();

        const sent =
            await message.channel.send({
                content:
                    `<@&${STAFF_ROLE_ID}>`,
                embeds: [embed]
            });

        await sent.react("✅");
        await sent.react("❌");

        return;
    }


    // ======================================
    // WARN
    // ======================================

    if (command === "warn") {

        if (
            !message.member.permissions.has(
                PermissionsBitField.Flags.ModerateMembers
            )
        ) {
            return message.reply(
                "You don't have permission to warn members."
            );
        }

        const member =
            message.mentions.members.first();

        if (!member) {

            return message.reply(
                "Usage: `!warn @member [reason]`"
            );
        }

        const reason =
            args.slice(1).join(" ") ||
            "No reason provided.";

        await message.reply(
            `⚠️ ${member} has been warned.\n` +
            `**Reason:** ${reason}`
        );

        return;
    }


    // ======================================
    // KICK
    // ======================================

    if (command === "kick") {

        if (
            !message.member.permissions.has(
                PermissionsBitField.Flags.KickMembers
            )
        ) {
            return message.reply(
                "You don't have permission to kick members."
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

        return message.reply(
            `👢 ${member.user.tag} has been kicked.`
        );
    }


    // ======================================
    // BAN
    // ======================================

    if (command === "ban") {

        if (
            !message.member.permissions.has(
                PermissionsBitField.Flags.BanMembers
            )
        ) {
            return message.reply(
                "You don't have permission to ban members."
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

        return message.reply(
            `🔨 ${member.user.tag} has been banned.`
        );
    }


    // ======================================
    // PROMOTE
    // ======================================

    if (command === "promote") {

        const member =
            message.mentions.members.first();

        if (!member) {

            return message.reply(
                "Usage: `!promote @member`"
            );
        }

        return message.reply(
            `⬆️ ${member} has been promoted.`
        );
    }


    // ======================================
    // DEMOTE
    // ======================================

    if (command === "demote") {

        const member =
            message.mentions.members.first();

        if (!member) {

            return message.reply(
                "Usage: `!demote @member`"
            );
        }

        return message.reply(
            `⬇️ ${member} has been demoted.`
        );
    }


    // ======================================
    // NEWS
    // ======================================

    if (command === "news") {

        if (
            !message.member.roles.cache.has(
                EDITOR_ROLE_ID
            )
        ) {
            return message.reply(
                "Only the Editor in Chief can publish news."
            );
        }

        const content =
            args.join(" ");

        const parts =
            content
                .split("|")
                .map(part => part.trim());

        const title = parts[0];
        const article = parts[1];
        const author = parts[2];
        const link = parts[3];

        if (!title || !article || !author) {

            return message.reply(
                "Usage: `!news HEADLINE | ARTICLE | AUTHOR | LINK`"
            );
        }

        const embed =
            new EmbedBuilder()
                .setColor("Blue")
                .setTitle(`📰 ${title}`)
                .setDescription(article)
                .addFields(
                    {
                        name: "✍️ Written By",
                        value: author
                    },
                    {
                        name: "🧑‍💼 Published By",
                        value:
                            message.author.toString()
                    }
                )
                .setTimestamp()
                .setFooter({
                    text: "CPA News"
                });

        if (link) {

            embed.addFields({
                name: "🔗 Source",
                value:
                    `[Read More](${link})`
            });
        }

        await message.channel.send({
            embeds: [embed]
        });

        await message.delete()
            .catch(() => {});

        return;
    }


    // ======================================
    // WORLD MAP
    // ======================================

    if (command === "map") {

        const embed =
            new EmbedBuilder()
                .setColor("Blue")
                .setTitle("🌎 CP 24/7 World Map")
                .setDescription(
                    "Current ownership of all CP 24/7 territories."
                )
                .setTimestamp();

        let mapText = "";

        for (
            let i = 0;
            i < MAP_SERVERS.length;
            i++
        ) {

            const server =
                MAP_SERVERS[i];

            const owner =
                mapData[server] ||
                "Freeland";

            mapText +=
                `**${i + 1}. ${server}** — ${owner}\n`;
        }


        if (mapText.length <= 4096) {

            embed.setDescription(
                "Current ownership of all CP 24/7 territories.\n\n" +
                mapText
            );

        } else {

            const chunks = [];

            let current = "";

            for (
                const line of mapText.split("\n")
            ) {

                if (
                    (current + line + "\n").length >
                    1024
                ) {

                    chunks.push(current);

                    current = "";
                }

                current += line + "\n";
            }

            if (current) {
                chunks.push(current);
            }

            embed.setDescription(
                "Current ownership of all CP 24/7 territories."
            );

            chunks.forEach(
                (chunk, index) => {

                    embed.addFields({
                        name:
                            index === 0
                                ? "🗺️ Territories"
                                : "🗺️ Territories Continued",

                        value: chunk
                    });

                }
            );
        }

        return message.channel.send({
            embeds: [embed]
        });
    }


    // ======================================
    // LAND COMMAND
    // ======================================

    if (command === "land") {

        const action =
            args.shift()?.toLowerCase();


        // ==================================
        // ADD LAND
        // ==================================

        if (action === "add") {

            if (
                !isHeadOfficer(
                    message.member
                )
            ) {

                return message.reply(
                    "❌ Only **Head Officers** can add land."
                );
            }

            const input =
                args.join(" ");

            const parts =
                input.split("|");

            if (parts.length < 2) {

                return message.reply(
                    "Usage: `!land add | SERVER | ARMY`"
                );
            }

            const serverInput =
                parts[0].trim();

            const army =
                parts
                    .slice(1)
                    .join("|")
                    .trim();

            const server =
                findServer(serverInput);

            if (!server) {

                return message.reply(
                    `❌ **${serverInput}** is not a valid CP 24/7 server.`
                );
            }

            if (!army) {

                return message.reply(
                    "❌ You must provide an army name."
                );
            }

            const previousOwner =
                mapData[server] ||
                "Freeland";

            mapData[server] = army;

            saveMap();

            const embed =
                new EmbedBuilder()
                    .setColor("Green")
                    .setTitle(
                        "🏴 Territory Captured"
                    )
                    .addFields(
                        {
                            name: "🌎 Territory",
                            value: server
                        },
                        {
                            name: "🏴 New Owner",
                            value: army
                        },
                        {
                            name: "🔄 Previous Owner",
                            value: previousOwner
                        },
                        {
                            name: "👤 Changed By",
                            value:
                                message.author.toString()
                        }
                    )
                    .setTimestamp();

            return message.channel.send({
                embeds: [embed]
            });
        }


        // ==================================
        // REMOVE LAND
        // ==================================

        if (action === "remove") {

            if (
                !isHeadOfficer(
                    message.member
                )
            ) {

                return message.reply(
                    "❌ Only **Head Officers** can remove land."
                );
            }

            const serverInput =
                args.join(" ").trim();

            const server =
                findServer(serverInput);

            if (!server) {

                return message.reply(
                    `❌ **${serverInput}** is not a valid CP 24/7 server.`
                );
            }

            const previousOwner =
                mapData[server] ||
                "Freeland";

            if (
                previousOwner ===
                "Freeland"
            ) {

                return message.reply(
                    `🌲 **${server}** is already Freeland.`
                );
            }

            mapData[server] =
                "Freeland";

            saveMap();

            const embed =
                new EmbedBuilder()
                    .setColor("Red")
                    .setTitle(
                        "🏳️ Territory Released"
                    )
                    .addFields(
                        {
                            name: "🌎 Territory",
                            value: server
                        },
                        {
                            name: "🔄 Previous Owner",
                            value: previousOwner
                        },
                        {
                            name: "🏳️ New Owner",
                            value: "Freeland"
                        },
                        {
                            name: "👤 Changed By",
                            value:
                                message.author.toString()
                        }
                    )
                    .setTimestamp();

            return message.channel.send({
                embeds: [embed]
            });
        }

        return;
    }


    // ======================================
    // REGISTER / REMOVE ARMIES
    // ======================================

    if (command === "army") {

        const action =
            args.shift()?.toLowerCase();


        // ==================================
        // REGISTER ARMY
        // ==================================

        if (action === "register") {

            if (
                !isHeadOfficer(
                    message.member
                )
            ) {

                return message.reply(
                    "❌ Only **Head Officers** can register armies."
                );
            }


            /*
                FORMAT:

                !army register | Army Name | #HEX | Discord Server Link | Leaders
            */

            const input =
                args.join(" ");

            const parts =
                input
                    .split("|")
                    .map(part => part.trim());


            if (parts.length < 4) {

                return message.reply(
                    "❌ Incorrect format.\n\n" +
                    "**Use:*