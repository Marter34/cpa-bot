const {
    Client,
    GatewayIntentBits,
    EmbedBuilder,
    PermissionsBitField,
    ActivityType
} = require("discord.js");

const express = require("express");
const fs = require("fs");


// =============================
// WEB SERVER
// =============================

const app = express();

app.get("/", (req, res) => {
    res.send("CPA Bot Online");
});

app.listen(process.env.PORT || 3000, () => {
    console.log("Web server online.");
});


// =============================
// DISCORD CLIENT
// =============================

const client = new Client({
    intents: [
        GatewayIntentBits.Guilds,
        GatewayIntentBits.GuildMessages,
        GatewayIntentBits.MessageContent,
        GatewayIntentBits.GuildMembers,
        GatewayIntentBits.GuildMessageReactions
    ]
});


// =============================
// CONFIGURATION
// =============================

const PREFIX = "!";

const HEAD_OFFICER_ROLE_ID =
    "1554986440302133268";

const STAFF_ROLE_ID =
    "1554986440302133268";

const EDITOR_ROLE_ID =
    "1554994344560164865";

const MAP_FILE =
    "./mapData.json";

const ARMY_FILE =
    "./armyData.json";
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


// =============================
// LOAD MAP DATA
// =============================

if (fs.existsSync(MAP_FILE)) {
    try {
        mapData = JSON.parse(
            fs.readFileSync(
                MAP_FILE,
                "utf8"
            )
        );
    } catch (error) {
        console.error(
            "Could not load mapData.json:",
            error
        );

        mapData = {};
    }
}


// =============================
// INITIALIZE SERVERS
// =============================

for (const server of SERVERS) {
    if (!mapData[server]) {
        mapData[server] = "Freeland";
    }
}


// =============================
// SAVE MAP
// =============================

function saveMap() {
    fs.writeFileSync(
        MAP_FILE,
        JSON.stringify(
            mapData,
            null,
            2
        )
    );
}


// =============================
// FIND SERVER
// =============================

function findServer(name) {
    return SERVERS.find(
        server =>
            server.toLowerCase() ===
            name.trim().toLowerCase()
    );
}
let armies = {};


// =============================
// LOAD ARMY DATA
// =============================

if (fs.existsSync(ARMY_FILE)) {
    try {
        armies = JSON.parse(
            fs.readFileSync(
                ARMY_FILE,
                "utf8"
            )
        );
    } catch (error) {
        console.error(
            "Could not load armyData.json:",
            error
        );

        armies = {};
    }
}


// =============================
// SAVE ARMIES
// =============================

function saveArmies() {
    fs.writeFileSync(
        ARMY_FILE,
        JSON.stringify(
            armies,
            null,
            2
        )
    );
}


// =============================
// FIND ARMY
// =============================

function findArmy(name) {
    return Object.keys(armies).find(
        army =>
            army.toLowerCase() ===
            name.trim().toLowerCase()
    );
}


// =============================
// HEAD OFFICER CHECK
// =============================

function isHeadOfficer(member) {
    return member.roles.cache.has(
        HEAD_OFFICER_ROLE_ID
    );
}
// =============================
// BOT READY
// =============================

client.once("ready", () => {

    console.log(
        `${client.user.tag} is online!`
    );

    updatePresence();

    // Update the bot status every hour
    setInterval(
        updatePresence,
        60 * 60 * 1000
    );
});


// =============================
// BOT STATUS
// =============================

function updatePresence() {

    const now = new Date();

    let halloween = new Date(
        now.getFullYear(),
        9,
        31
    );

    // If Halloween has already passed,
    // use Halloween next year.
    if (now > halloween) {
        halloween = new Date(
            now.getFullYear() + 1,
            9,
            31
        );
    }

    const milliseconds =
        halloween.getTime() -
        now.getTime();

    const days = Math.ceil(
        milliseconds / 86400000
    );

    client.user.setActivity(
        `${days} days until Halloween`,
        {
            type: ActivityType.Watching
        }
    );
}
client.on("messageCreate", async message => {
    if (message.author.bot) return;
    if (!message.content.startsWith(PREFIX)) return;

    const parts = message.content
        .slice(PREFIX.length)
        .trim()
        .split(/\s+/);

    const command = parts.shift().toLowerCase();
    const args = parts;

    if (command === "help") {
        const e = new EmbedBuilder()
            .setColor("#3498DB")
            .setTitle("📖 CPA Bot Help")
            .setDescription(
                [
                    "**⚔️ Military**",
                    "`!invasion ARMY TIME SERVER`",
                    "`!battle ARMY TIME OPPONENT`",
                    "",
                    "**🛡️ Moderation**",
                    "`!warn @member reason`",
                    "`!kick @member`",
                    "`!ban @member`",
                    "",
                    "**👮 Staff**",
                    "`!promote @member ROLE | ROLE`",
                    "`!demote @member ROLE | ROLE`",
                    "",
                    "**📰 News**",
                    "`!news HEADLINE | ARTICLE | AUTHOR | LINK`",
                    "",
                    "**🌎 Map**",
                    "`!map`",
                    "`!land add SERVER | ARMY`",
                    "`!land remove SERVER`",
                    "",
                    "**🏴 Armies**",
                    "`!army register NAME | #HEX | LINK | LEADERS`",
                    "`!army remove NAME`",
                    "`!armies`"
                ].join("\n")
            )
            .setFooter({
                text: "CPA Bot • Prefix: !"
            });

        return message.channel.send({
            embeds: [e]
        });
    }
    if (command === "invasion") {
        const army = args[0];
        const time = args[1];
        const server = args.slice(2).join(" ");

        if (!army || !time || !server)
            return message.reply(
                "Usage: `!invasion ARMY TIME SERVER`"
            );

        const e = new EmbedBuilder()
            .setColor("#FF0000")
            .setTitle("⚔️ Invasion Notice")
            .setDescription(
                `**Army:** ${army}\n` +
                `**Time:** ${time}\n` +
                `**Target:** ${server}`
            );

        const msg = await message.channel.send({
            content: `<@&${STAFF_ROLE_ID}>`,
            embeds: [e]
        });

        await msg.react("✅");
        await msg.react("❌");
        return;
    }

    if (command === "battle") {
        const army = args[0];
        const time = args[1];
        const opponent = args.slice(2).join(" ");

        if (!army || !time || !opponent)
            return message.reply(
                "Usage: `!battle ARMY TIME OPPONENT`"
            );

        const e = new EmbedBuilder()
            .setColor("#3498DB")
            .setTitle("⚔️ Battle Notice")
            .setDescription(
                `**Army:** ${army}\n` +
                `**Time:** ${time}\n` +
                `**Opponent:** ${opponent}`
            );

        const msg = await message.channel.send({
            content: `<@&${STAFF_ROLE_ID}>`,
            embeds: [e]
        });

        await msg.react("✅");
        await msg.react("❌");
        return;
    }

    if (command === "warn") {
        if (!message.member.permissions.has(
            PermissionsBitField.Flags.ModerateMembers
        ))
            return message.reply("❌ No permission.");

        const member = message.mentions.members.first();
        const reason = args.slice(1).join(" ") || "No reason.";

        if (!member)
            return message.reply(
                "Usage: `!warn @member reason`"
            );

        return message.channel.send(
            `⚠️ ${member} warned.\nReason: ${reason}`
        );
    }

    if (command === "kick") {
        if (!message.member.permissions.has(
            PermissionsBitField.Flags.KickMembers
        ))
            return message.reply("❌ No permission.");

        const member = message.mentions.members.first();

        if (!member)
            return message.reply(
                "Usage: `!kick @member`"
            );

        await member.kick();

        return message.channel.send(
            `👢 ${member.user.tag} was kicked.`
        );
    }

    if (command === "ban") {
        if (!message.member.permissions.has(
            PermissionsBitField.Flags.BanMembers
        ))
            return message.reply("❌ No permission.");

        const member = message.mentions.members.first();

        if (!member)
            return message.reply(
                "Usage: `!ban @member`"
            );

        await member.ban();

        return message.channel.send(
            `🔨 ${member.user.tag} was banned.`
        );
    }
    // =============================
    // PROMOTE
    // =============================

    if (command === "promote") {

        if (!message.member.permissions.has(
            PermissionsBitField.Flags.ManageRoles
        ))
            return message.reply("❌ No permission.");

        const member =
            message.mentions.members.first();

        const data =
            args.slice(1)
                .join(" ")
                .split("|")
                .map(x => x.trim());

        if (!member || !data[0] || !data[1])
            return message.reply(
                "Usage: `!promote @member NEW ROLE | OLD ROLE`"
            );

        const newRole =
            message.guild.roles.cache.find(
                r => r.name.toLowerCase() ===
                    data[0].toLowerCase()
            );

        const oldRole =
            message.guild.roles.cache.find(
                r => r.name.toLowerCase() ===
                    data[1].toLowerCase()
            );

        if (!newRole)
            return message.reply(
                `❌ Role **${data[0]}** not found.`
            );

        if (!oldRole)
            return message.reply(
                `❌ Role **${data[1]}** not found.`
            );

        await member.roles.add(newRole);
        await member.roles.remove(oldRole);

        return message.channel.send(
            `⬆️ ${member} promoted to **${newRole.name}**.`
        );
    }


    // =============================
    // DEMOTE
    // =============================

    if (command === "demote") {

        if (!message.member.permissions.has(
            PermissionsBitField.Flags.ManageRoles
        ))
            return message.reply("❌ No permission.");

        const member =
            message.mentions.members.first();

        const data =
            args.slice(1)
                .join(" ")
                .split("|")
                .map(x => x.trim());

        if (!member || !data[0] || !data[1])
            return message.reply(
                "Usage: `!demote @member NEW ROLE | OLD ROLE`"
            );

        const newRole =
            message.guild.roles.cache.find(
                r => r.name.toLowerCase() ===
                    data[0].toLowerCase()
            );

        const oldRole =
            message.guild.roles.cache.find(
                r => r.name.toLowerCase() ===
                    data[1].toLowerCase()
            );

        if (!newRole)
            return message.reply(
                `❌ Role **${data[0]}** not found.`
            );

        if (!oldRole)
            return message.reply(
                `❌ Role **${data[1]}** not found.`
            );

        await member.roles.add(newRole);
        await member.roles.remove(oldRole);

        return message.channel.send(
            `⬇️ ${member} demoted to **${newRole.name}**.`
        );
    }
    if (command === "news") {

        if (!message.member.roles.cache.has(EDITOR_ROLE_ID))
            return message.reply("❌ No permission.");

        const d = args.join(" ").split("|").map(x => x.trim());

        if (!d[0] || !d[1] || !d[2])
            return message.reply(
                "Usage: `!news HEADLINE | ARTICLE | AUTHOR | LINK`"
            );

        const e = new EmbedBuilder()
            .setColor("#3498DB")
            .setTitle(d[0])
            .setDescription(d[1])
            .setAuthor({ name: d[2] })
            .setTimestamp();

        if (d[3] && d[3].startsWith("http"))
            e.setURL(d[3]);

        await message.channel.send({ embeds: [e] });
        await message.delete().catch(() => {});
        return;
    }


    if (command === "map") {

        const e = new EmbedBuilder()
            .setColor("#3498DB")
            .setTitle("🌎 CP 24/7 World Map");

        let text = "";

        for (const server of SERVERS) {
            const line =
                `**${server}** — ${mapData[server]}\n`;

            if (text.length + line.length > 1000) {
                e.addFields({
                    name: "Territories",
                    value: text
                });
                text = "";
            }

            text += line;
        }

        if (text)
            e.addFields({
                name: "Territories",
                value: text
            });

        return message.channel.send({
            embeds: [e]
        });
    }


    if (command === "land") {

        if (!isHeadOfficer(message.member))
            return message.reply("❌ Head Officers only.");

        const action = args[0];

        if (action === "add") {

            const d = args.slice(1)
                .join(" ")
                .split("|")
                .map(x => x.trim());

            const server = findServer(d[0]);

            if (!server)
                return message.reply(
                    "❌ Server not found."
                );

            if (!d[1])
                return message.reply(
                    "Usage: `!land add SERVER | ARMY`"
                );

            mapData[server] = d[1];
            saveMap();

            return message.channel.send(
                `🏴 **${d[1]}** captured **${server}**!`
            );
        }

        if (action === "remove") {

            const server =
                findServer(args.slice(1).join(" "));

            if (!server)
                return message.reply(
                    "❌ Server not found."
                );

            mapData[server] = "Freeland";
            saveMap();

            return message.channel.send(
                `🏳️ **${server}** returned to Freeland.`
            );
        }
    }
        if (command === "army") {
        const action = args[0];
        const d = args.slice(1).join(" ").split("|").map(x => x.trim());

        if (!isHeadOfficer(message.member))
            return message.reply("❌ Head Officers only.");

        if (action === "register") {
            if (!d[0] || !d[1] || !d[2] || !d[3])
                return message.reply("Usage: `!army register NAME | #HEX | LINK | LEADERS`");

            armies[d[0]] = {
                color: d[1],
                link: d[2],
                leaders: d[3]
            };

            saveArmies();
            return message.reply(`🏴 **${d[0]}** registered!`);
        }

        if (action === "remove") {
            const name = args.slice(1).join(" ");

            if (!findArmy(name))
                return message.reply("❌ Army not found.");

            delete armies[findArmy(name)];
            saveArmies();

            return message.reply(`🗑️ **${name}** removed.`);
        }
    }

    if (command === "armies") {
        const list = Object.keys(armies);

        return message.channel.send(
            list.length
                ? `🏴 **Armies:**\n${list.map(x => `• ${x}`).join("\n")}`
                : "🏴 No armies registered."
        );
    }
});

client.on("messageReactionAdd", async (reaction, user) => {
    if (user.bot) return;
    if (!["✅", "❌"].includes(reaction.emoji.name)) return;

    const member = await reaction.message.guild.members
        .fetch(user.id)
        .catch(() => null);

    if (!member?.roles.cache.has(STAFF_ROLE_ID)) return;

    console.log(`${user.tag} reacted ${reaction.emoji.name}`);
});

if (!process.env.TOKEN)
    console.error("❌ TOKEN missing!");
else
    client.login(process.env.TOKEN);