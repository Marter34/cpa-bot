const {
    Client,
    GatewayIntentBits,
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
        GatewayIntentBits.GuildMessageReactions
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

function findArmy(name) {
    return Object.keys(armies).find(
        army =>
            army.toLowerCase() ===
            name.trim().toLowerCase()
    );
}

function isHeadOfficer(member) {
    return member.roles.cache.has(
        HEAD_OFFICER_ROLE_ID
    );
}

client.once("ready", () => {
    console.log(
        `${client.user.tag} is online!`
    );

    updatePresence();

    setInterval(
        updatePresence,
        3600000
    );
});

function updatePresence() {
    const now = new Date();

    let halloween = new Date(
        now.getFullYear(),
        9,
        31
    );

    if (now > halloween) {
        halloween = new Date(
            now.getFullYear() + 1,
            9,
            31
        );
    }

    const days = Math.ceil(
        (halloween - now) / 86400000
    );

    client.user.setActivity(
        `${days} days until Halloween`,
        {
            type: ActivityType.Watching
        }
    );
}
client.on(
    "messageCreate",
    async message => {

        if (message.author.bot) {
            return;
        }

        if (!message.content.startsWith(PREFIX)) {
            return;
        }

        const text = message.content
            .slice(PREFIX.length)
            .trim();

        const parts = text.split(/\s+/);

        const command = parts
            .shift()
            .toLowerCase();

        const args = parts;

        if (command === "help") {

            const embed = new EmbedBuilder()
                .setColor("#3498DB")
                .setTitle("📖 CPA Bot Help")
                .setDescription(
                    "Here are all of the commands currently available."
                )
                .addFields(
                    {
                        name: "⚔️ Military Commands",
                        value:
                            "`!invasion ARMY TIME SERVER`\n" +
                            "Create an invasion notice.\n\n" +
                            "`!battle ARMY TIME OPPONENT`\n" +
                            "Create a battle notice."
                    },
                    {
                        name: "🛡️ Moderation Commands",
                        value:
                            "`!warn @member reason`\n" +
                            "Warn a member.\n\n" +
                            "`!kick @member`\n" +
                            "Kick a member.\n\n" +
                            "`!ban @member`\n" +
                            "Ban a member."
                    },
                    {
                        name: "👮 Staff Commands",
                        value:
                            "`!promote @member`\n" +
                            "Promote a member.\n\n" +
                            "`!demote @member`\n" +
                            "Demote a member."
                    }
                )
                .setFooter({
                    text: "CPA Bot • Prefix: !"
                })
                .setTimestamp();

            return message.channel.send({
                embeds: [embed]
            });
        }
        if (
            command === "help"
        ) {
            // Help command continues from Part 4.
        }

        if (command === "invasion") {

            const army = args[0];
            const time = args[1];
            const server = args.slice(2).join(" ");

            if (!army || !time || !server) {
                return message.reply(
                    "Usage: `!invasion ARMY TIME SERVER`"
                );
            }

            const embed = new EmbedBuilder()
                .setColor("#FF0000")
                .setTitle("⚔️ Invasion Notice")
                .setDescription(
                    `**Army:** ${army}\n` +
                    `**Time:** ${time}\n` +
                    `**Target:** ${server}`
                )
                .setTimestamp();

            const sent = await message.channel.send({
                content: `<@&${STAFF_ROLE_ID}>`,
                embeds: [embed]
            });

            await sent.react("✅");
            await sent.react("❌");

            return;
        }

        if (command === "battle") {

            const army = args[0];
            const time = args[1];
            const opponent =
                args.slice(2).join(" ");

            if (!army || !time || !opponent) {
                return message.reply(
                    "Usage: `!battle ARMY TIME OPPONENT`"
                );
            }

            const embed = new EmbedBuilder()
                .setColor("#3498DB")
                .setTitle("⚔️ Battle Notice")
                .setDescription(
                    `**Army:** ${army}\n` +
                    `**Time:** ${time}\n` +
                    `**Opponent:** ${opponent}`
                )
                .setTimestamp();

            const sent = await message.channel.send({
                content: `<@&${STAFF_ROLE_ID}>`,
                embeds: [embed]
            });

            await sent.react("✅");
            await sent.react("❌");

            return;
        }
        if (command === "warn") {

            if (
                !message.member.permissions.has(
                    PermissionsBitField.Flags.ModerateMembers
                )
            ) {
                return message.reply(
                    "❌ You do not have permission to warn members."
                );
            }

            const member =
                message.mentions.members.first();

            const reason =
                args.slice(1).join(" ") ||
                "No reason provided.";

            if (!member) {
                return message.reply(
                    "Usage: `!warn @member reason`"
                );
            }

            return message.channel.send(
                `⚠️ ${member} has been warned.\nReason: ${reason}`
            );
        }

        if (command === "kick") {

            if (
                !message.member.permissions.has(
                    PermissionsBitField.Flags.KickMembers
                )
            ) {
                return message.reply(
                    "❌ You do not have permission to kick members."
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
                    PermissionsBitField.Flags.BanMembers
                )
            ) {
                return message.reply(
                    "❌ You do not have permission to ban members."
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

        if (command === "promote") {

            const member =
                message.mentions.members.first();

            if (!member) {
                return message.reply(
                    "Usage: `!promote @member`"
                );
            }

            return message.channel.send(
                `⬆️ ${member} promoted.`
            );
        }

        if (command === "demote") {

            const member =
                message.mentions.members.first();

            if (!member) {
                return message.reply(
                    "Usage: `!demote @member`"
                );
            }

            return message.channel.send(
                `⬇️ ${member} demoted.`
            );
        }
        if (command === "news") {

            if (
                !message.member.roles.cache.has(
                    EDITOR_ROLE_ID
                )
            ) {
                return message.reply(
                    "❌ You do not have permission to publish news."
                );
            }

            const data =
                args.join(" ").split("|");

            const headline =
                data[0]?.trim();

            const article =
                data[1]?.trim();

            const author =
                data[2]?.trim();

            const link =
                data[3]?.trim();

            if (!headline || !article || !author) {
                return message.reply(
                    "Usage: `!news HEADLINE | ARTICLE | AUTHOR | LINK`"
                );
            }

            const embed =
                new EmbedBuilder()
                    .setColor("#3498DB")
                    .setTitle(headline)
                    .setDescription(article)
                    .setAuthor({
                        name: author
                    })
                    .setTimestamp();

            if (link && link.startsWith("http")) {
                embed.setURL(link);
            }

            await message.channel.send({
                embeds: [embed]
            });

            await message.delete().catch(() => {});

            return;
        }

        if (command === "map") {

            const embed =
                new EmbedBuilder()
                    .setColor("#3498DB")
                    .setTitle("🌎 CP 24/7 World Map");

            let fieldText = "";

            for (const server of SERVERS) {

                const line =
                    `**${server}** — ${mapData[server]}\n`;

                if (
                    fieldText.length +
                    line.length > 1000
                ) {
                    embed.addFields({
                        name: "Territories",
                        value: fieldText
                    });

                    fieldText = "";
                }

                fieldText += line;
            }

            if (fieldText) {
                embed.addFields({
                    name: "Territories",
                    value: fieldText
                });
            }

            return message.channel.send({
                embeds: [embed]
            });
        }

        if (command === "land") {

            if (!isHeadOfficer(message.member)) {
                return message.reply(
                    "❌ Only Head Officers can manage territories."
                );
            }

            const action = args[0];

            if (action === "add") {

                const data =
                    args.slice(1)
                        .join(" ")
                        .split("|");

                const server =
                    data[0]?.trim();

                const army =
                    data[1]?.trim();

                const realServer =
                    findServer(server);

                if (!realServer) {
                    return message.reply(
                        "❌ That server does not exist."
                    );
                }

                if (!army) {
                    return message.reply(
                        "Usage: `!land add SERVER | ARMY`"
                    );
                }

                mapData[realServer] = army;

                saveMap();

                return message.channel.send(
                    `🏴 **${army}** has captured **${realServer}**!`
                );
            }

            if (action === "remove") {

                const server =
                    args.slice(1).join(" ");

                const realServer =
                    findServer(server);

                if (!realServer) {
                    return message.reply(
                        "❌ That server does not exist."
                    );
                }

                mapData[realServer] =
                    "Freeland";

                saveMap();

                return message.channel.send(
                    `🏳️ **${realServer}** has been returned to Freeland.`
                );
            }
        }
        if (
            command === "army" &&
            args[0] === "register"
        ) {

            if (!isHeadOfficer(message.member)) {
                return message.reply(
                    "❌ Only Head Officers can register armies."
                );
            }

            const data =
                args.slice(1)
                    .join(" ")
                    .split("|")
                    .map(x => x.trim());

            if (data.length < 4) {
                return message.reply(
                    "Usage: `!army register Army Name | #HEX | Discord Link | Leaders`"
                );
            }

            const name = data[0];
            const hex = data[1];
            const discord = data[2];
            const leaders = data[3];

            if (findArmy(name)) {
                return message.reply(
                    "❌ That army is already registered."
                );
            }

            if (!/^#[0-9A-Fa-f]{6}$/.test(hex)) {
                return message.reply(
                    "❌ Invalid HEX color."
                );
            }

            if (!discord.startsWith("http")) {
                return message.reply(
                    "❌ The Discord link must start with `http`."
                );
            }

            armies[name] = {
                hex,
                discord,
                leaders,
                registeredBy:
                    message.author.tag,
                registeredAt:
                    new Date().toISOString()
            };

            saveArmies();

            return message.channel.send({
                embeds: [
                    new EmbedBuilder()
                        .setColor(hex)
                        .setTitle("🏴 Army Registered")
                        .setDescription(
                            `**${name}** has been registered.`
                        )
                        .addFields(
                            {
                                name: "Leaders",
                                value: leaders
                            },
                            {
                                name: "Discord",
                                value: discord
                            }
                        )
                        .setTimestamp()
                ]
            });
        }

        if (
            command === "army" &&
            args[0] === "remove"
        ) {

            if (!isHeadOfficer(message.member)) {
                return message.reply(
                    "❌ Only Head Officers can remove armies."
                );
            }

            const name =
                args.slice(1).join(" ");

            const army =
                findArmy(name);

            if (!army) {
                return message.reply(
                    "❌ Army not found."
                );
            }

            delete armies[army];

            saveArmies();

            return message.channel.send(
                `🗑️ **${army}** has been removed from the army registry.`
            );
        }

        if (command === "armies") {

            const embed =
                new EmbedBuilder()
                    .setColor("#3498DB")
                    .setTitle("🏴 Registered Armies");

            let text = "";

            for (const name of Object.keys(armies)) {

                const army = armies[name];

                const line =
                    `**${name}**\n` +
                    `Leaders: ${army.leaders}\n` +
                    `Discord: ${army.discord}\n\n`;

                if (
                    text.length +
                    line.length > 1000
                ) {
                    embed.addFields({
                        name: "Armies",
                        value: text
                    });

                    text = "";
                }

                text += line;
            }

            if (!text) {
                text = "No armies are currently registered.";
            }

            embed.addFields({
                name: "Armies",
                value: text
            });

            return message.channel.send({
                embeds: [embed]
            });
        }
    }
);


// =============================
// REACTION APPROVALS
// =============================

client.on(
    "messageReactionAdd",
    async (reaction, user) => {

        if (user.bot) {
            return;
        }

        if (
            reaction.emoji.name !== "✅" &&
            reaction.emoji.name !== "❌"
        ) {
            return;
        }

        const guild =
            reaction.message.guild;

        if (!guild) {
            return;
        }

        const member =
            await guild.members
                .fetch(user.id)
                .catch(() => null);

        if (!member) {
            return;
        }

        if (
            !member.roles.cache.has(
                STAFF_ROLE_ID
            )
        ) {
            return;
        }

        if (
            reaction.emoji.name === "✅"
        ) {
            await reaction.message.channel.send(
                `✅ Approved by ${user}.`
            );
        } else {
            await reaction.message.channel.send(
                `❌ Denied by ${user}.`
            );
        }
    }
);


// =============================
// LOGIN
// =============================

if (!process.env.TOKEN) {

    console.error(
        "❌ TOKEN environment variable is missing."
    );

} else {

    client.login(
        process.env.TOKEN
    );
}