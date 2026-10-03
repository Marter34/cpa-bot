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
app.get("/", (req, res) => res.send("CPA Bot Online"));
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
const HEAD_OFFICER_ROLE_ID = "1554986440302133268";
const STAFF_ROLE_ID = "1554986440302133268";
const EDITOR_ROLE_ID = "1554994344560164865";


// =============================
// WORLD MAP
// =============================

const MAP_FILE = "./mapData.json";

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
        mapData = JSON.parse(fs.readFileSync(MAP_FILE, "utf8"));
    } catch {
        mapData = {};
    }
}

for (const server of SERVERS) {
    if (!mapData[server]) mapData[server] = "Freeland";
}

function saveMap() {
    fs.writeFileSync(MAP_FILE, JSON.stringify(mapData, null, 2));
}

function findServer(name) {
    return SERVERS.find(
        s => s.toLowerCase() === name.trim().toLowerCase()
    );
}


// =============================
// ARMY REGISTRY
// =============================

const ARMY_FILE = "./armyData.json";
let armies = {};

if (fs.existsSync(ARMY_FILE)) {
    try {
        armies = JSON.parse(fs.readFileSync(ARMY_FILE, "utf8"));
    } catch {
        armies = {};
    }
}

function saveArmies() {
    fs.writeFileSync(ARMY_FILE, JSON.stringify(armies, null, 2));
}

function findArmy(name) {
    return Object.keys(armies).find(
        a => a.toLowerCase() === name.trim().toLowerCase()
    );
}

function isHeadOfficer(member) {
    return member.roles.cache.has(HEAD_OFFICER_ROLE_ID);
}


// =============================
// READY
// =============================

client.once("ready", () => {
    console.log(`${client.user.tag} is online!`);
    updatePresence();
    setInterval(updatePresence, 3600000);
});

function updatePresence() {
    const now = new Date();
    let halloween = new Date(now.getFullYear(), 9, 31);

    if (now > halloween) {
        halloween = new Date(now.getFullYear() + 1, 9, 31);
    }

    const days = Math.ceil(
        (halloween - now) / 86400000
    );

    client.user.setActivity(
        `${days} days until Halloween`,
        { type: ActivityType.Watching }
    );
}


// =============================
// COMMANDS
// =============================

client.on("messageCreate", async message => {
    if (message.author.bot) return;
    if (!message.content.startsWith(PREFIX)) return;

    const text = message.content.slice(PREFIX.length).trim();
    const parts = text.split(/\s+/);
    const command = parts.shift().toLowerCase();
    const args = parts;


// =============================
// INVASION
// =============================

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
                `**Server:** ${server}`
            )
            .setTimestamp();

        const msg = await message.channel.send({
            content: `<@&${STAFF_ROLE_ID}>`,
            embeds: [embed]
        });

        await msg.react("✅");
        await msg.react("❌");
        return;
    }


// =============================
// BATTLE
// =============================

    if (command === "battle") {
        const army = args[0];
        const time = args[1];
        const opponent = args.slice(2).join(" ");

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

        const msg = await message.channel.send({
            content: `<@&${STAFF_ROLE_ID}>`,
            embeds: [embed]
        });

        await msg.react("✅");
        await msg.react("❌");
        return;
    }


// =============================
// WARN
// =============================

    if (command === "warn") {
        if (!message.member.permissions.has(
            PermissionsBitField.Flags.ModerateMembers
        )) {
            return message.reply("❌ No permission.");
        }

        const member = message.mentions.members.first();

        if (!member) {
            return message.reply(
                "Usage: `!warn @member reason`"
            );
        }

        const reason =
            args.slice(1).join(" ") || "No reason provided.";

        return message.reply(
            `⚠️ ${member} warned.\n**Reason:** ${reason}`
        );
    }


// =============================
// KICK
// =============================

    if (command === "kick") {
        if (!message.member.permissions.has(
            PermissionsBitField.Flags.KickMembers
        )) {
            return message.reply("❌ No permission.");
        }

        const member = message.mentions.members.first();

        if (!member) {
            return message.reply("Usage: `!kick @member`");
        }

        await member.kick();
        return message.reply(`👢 ${member.user.tag} kicked.`);
    }


// =============================
// BAN
// =============================

    if (command === "ban") {
        if (!message.member.permissions.has(
            PermissionsBitField.Flags.BanMembers
        )) {
            return message.reply("❌ No permission.");
        }

        const member = message.mentions.members.first();

        if (!member) {
            return message.reply("Usage: `!ban @member`");
        }

        await member.ban();
        return message.reply(`🔨 ${member.user.tag} banned.`);
    }


// =============================
// PROMOTE
// =============================

    if (command === "promote") {
        const member = message.mentions.members.first();

        if (!member) {
            return message.reply("Usage: `!promote @member`");
        }

        return message.reply(`⬆️ ${member} promoted.`);
    }


// =============================
// DEMOTE
// =============================

    if (command === "demote") {
        const member = message.mentions.members.first();

        if (!member) {
            return message.reply("Usage: `!demote @member`");
        }

        return message.reply(`⬇️ ${member} demoted.`);
    }


// =============================
// NEWS
// =============================

    if (command === "news") {
        if (!message.member.roles.cache.has(EDITOR_ROLE_ID)) {
            return message.reply(
                "❌ Only the Editor in Chief can publish news."
            );
        }

        const p = args.join(" ")
            .split("|")
            .map(x => x.trim());

        if (!p[0] || !p[1] || !p[2]) {
            return message.reply(
                "Usage: `!news HEADLINE | ARTICLE | AUTHOR | LINK`"
            );
        }

        const embed = new EmbedBuilder()
            .setColor("#3498DB")
            .setTitle(`📰 ${p[0]}`)
            .setDescription(p[1])
            .addFields(
                { name: "✍️ Written By", value: p[2] },
                {
                    name: "🧑‍💼 Published By",
                    value: message.author.toString()
                }
            )
            .setTimestamp()
            .setFooter({ text: "CPA News" });

        if (p[3]) {
            embed.addFields({
                name: "🔗 Source",
                value: `[Read More](${p[3]})`
            });
        }

        await message.channel.send({ embeds: [embed] });
        await message.delete().catch(() => {});
        return;
    }


// =============================
// MAP
// =============================

    if (command === "map") {
        const embed = new EmbedBuilder()
            .setColor("#3498DB")
            .setTitle("🌎 CP 24/7 World Map")
            .setDescription(
                "Current ownership of all CP 24/7 territories."
            );

        let field = "";
        let number = 1;

        for (let i = 0; i < SERVERS.length; i++) {
            const server = SERVERS[i];
            const owner = mapData[server] || "Freeland";
            const line =
                `**${i + 1}. ${server}** — ${owner}\n`;

            if (field.length + line.length > 1000) {
                embed.addFields({
                    name: `🗺️ Territories ${number}`,
                    value: field
                });
                number++;
                field = "";
            }

            field += line;
        }

        if (field) {
            embed.addFields({
                name: `🗺️ Territories ${number}`,
                value: field
            });
        }

        return message.channel.send({ embeds: [embed] });
    }


// =============================
// LAND
// =============================

    if (command === "land") {
        const action = args[0]?.toLowerCase();

        if (!isHeadOfficer(message.member)) {
            return message.reply(
                "❌ Only Head Officers can change land."
            );
        }

        if (action === "add") {
            const input = args.slice(1).join(" ")
                .split("|")
                .map(x => x.trim());

            if (!input[0] || !input[1]) {
                return message.reply(
                    "Usage: `!land add SERVER | ARMY`"
                );
            }

            const server = findServer(input[0]);

            if (!server) {
                return message.reply("❌ Invalid CP 24/7 server.");
            }

            const previous = mapData[server] || "Freeland";
            mapData[server] = input[1];
            saveMap();

            const embed = new EmbedBuilder()
                .setColor("#2ECC71")
                .setTitle("🏴 Territory Captured")
                .addFields(
                    { name: "🌎 Territory", value: server },
                    { name: "🏴 New Owner", value: input[1] },
                    { name: "🔄 Previous Owner", value: previous },
                    {
                        name: "👤 Changed By",
                        value: message.author.toString()
                    }
                )
                .setTimestamp();

            return message.channel.send({ embeds: [embed] });
        }

        if (action === "remove") {
            const server = findServer(
                args.slice(1).join(" ")
            );

            if (!server) {
                return message.reply("❌ Invalid CP 24/7 server.");
            }

            const previous = mapData[server] || "Freeland";

            if (previous === "Freeland") {
                return message.reply(
                    `🌲 **${server}** is already Freeland.`
                );
            }

            mapData[server] = "Freeland";
            saveMap();

            const embed = new EmbedBuilder()
                .setColor("#E74C3C")
                .setTitle("🏳️ Territory Released")
                .addFields(
                    { name: "🌎 Territory", value: server },
                    { name: "🔄 Previous Owner", value: previous },
                    { name: "🏳️ New Owner", value: "Freeland" },
                    {
                        name: "👤 Changed By",
                        value: message.author.toString()
                    }
                )
                .setTimestamp();

            return message.channel.send({ embeds: [embed] });
        }

        return message.reply(
            "Usage: `!land add SERVER | ARMY` or `!land remove SERVER`"
        );
    }


// =============================
// ARMY REGISTER
// =============================

    if (command === "army") {
        const action = args[0]?.toLowerCase();

        if (!isHeadOfficer(message.member)) {
            return message.reply(
                "❌ Only Head Officers can manage armies."
            );
        }

        if (action === "register") {
            const p = args.slice(1)
                .join(" ")
                .split("|")
                .map(x => x.trim());

            if (p.length < 4) {
                return message.reply(
                    "Usage:\n" +
                    "`!army register Army Name | #HEX | Discord Link | Leaders`"
                );
            }

            const name = p[0];
            const hex = p[1];
            const link = p[2];
            const leaders = p.slice(3).join(" | ");

            if (findArmy(name)) {
                return message.reply(
                    `❌ **${name}** is already registered.`
                );
            }

            if (!/^#[0-9A-Fa-f]{6}$/.test(hex)) {
                return message.reply(
                    "❌ HEX must look like `#3498DB`."
                );
            }

            if (!link.startsWith("http")) {
                return message.reply(
                    "❌ Please provide a valid Discord server link."
                );
            }

            armies[name] = {
                hex,
                discord: link,
                leaders,
                registeredBy: message.author.id,
                registeredAt: new Date().toISOString()
            };

            saveArmies();

            const embed = new EmbedBuilder()
                .setColor(hex)
                .setTitle("🏴 Army Registered")
                .addFields(
                    { name: "🏴 Army", value: name },
                    { name: "🎨 HEX", value: hex },
                    {
                        name: "💬 Discord Server",
                        value: `[Join Server](${link})`
                    },
                    { name: "👑 Leaders", value: leaders },
                    {
                        name: "👤 Registered By",
                        value: message.author.toString()
                    }
                )
                .setTimestamp()
                .setFooter({
                    text: "CP 24/7 Army Registry"
                });

            return message.channel.send({ embeds: [embed] });
        }

        if (action === "remove") {
            const name = findArmy(
                args.slice(1).join(" ")
            );

            if (!name) {
                return message.reply(
                    "❌ That army is not registered."
                );
            }

            delete armies[name];
            saveArmies();

            return message.channel.send(
                `🗑️ **${name}** has been removed from the Army Registry.`
            );
        }

        return message.reply(
            "Usage: `!army register Army | #HEX | Discord Link | Leaders`\n" +
            "`!army remove Army`"
        );
    }
// =============================
// !ARMIES
// =============================

    if (command === "armies") {
        const names = Object.keys(armies);

        if (names.length === 0) {
            return message.channel.send(
                "🏴 No armies are currently registered."
            );
        }

        const embed = new EmbedBuilder()
            .setColor("#3498DB")
            .setTitle("🏴 CP 24/7 Army Registry")
            .setDescription(
                "All currently registered CP 24/7 armies."
            )
            .setTimestamp();

        let field = "";
        let number = 1;

        for (const name of names) {
            const army = armies[name];

            const entry =
                `**${name}**\n` +
                `🎨 ${army.hex}\n` +
                `👑 ${army.leaders}\n` +
                `💬 [Discord Server](${army.discord})\n\n`;

            if (field.length + entry.length > 1000) {
                embed.addFields({
                    name: `🏴 Armies ${number}`,
                    value: field
                });

                number++;
                field = "";
            }

            field += entry;
        }

        if (field) {
            embed.addFields({
                name: `🏴 Armies ${number}`,
                value: field
            });
        }

        return message.channel.send({
            embeds: [embed]
        });
    }
});


// =============================
// APPROVAL REACTIONS
// =============================

client.on("messageReactionAdd", async (reaction, user) => {
    if (user.bot) return;

    if (
        reaction.emoji.name !== "✅" &&
        reaction.emoji.name !== "❌"
    ) {
        return;
    }

    const guild = reaction.message.guild;
    if (!guild) return;

    const member = await guild.members
        .fetch(user.id)
        .catch(() => null);

    if (!member) return;

    if (!member.roles.cache.has(STAFF_ROLE_ID)) {
        return;
    }

    if (reaction.emoji.name === "✅") {
        await reaction.message.reply(
            `✅ Approved by ${user}.`
        );
    }

    if (reaction.emoji.name === "❌") {
        await reaction.message.reply(
            `❌ Denied by ${user}.`
        );
    }
});


// =============================
// LOGIN
// =============================

if (!process.env.TOKEN) {
    console.error("ERROR: TOKEN environment variable is missing.");
} else {
    client.login(process.env.TOKEN);
}