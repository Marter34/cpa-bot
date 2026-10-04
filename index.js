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

const HEAD_OFFICER_ROLE_ID = "1554986440302133268";
const STAFF_ROLE_ID = "1554986440302133268";
const EDITOR_ROLE_ID = "1554994344560164865";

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
const INVITE_LINK =
    "https://discord.gg/YOURINVITE";

let statusIndex = 0;

client.once("ready", () => {
    console.log(`${client.user.tag} is online!`);

    updatePresence();

    setInterval(() => {
        statusIndex++;

        if (statusIndex > 2) {
            statusIndex = 0;
        }

        updatePresence();
    }, 30000);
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

    if (statusIndex === 0) {

        client.user.setActivity(
            `${days} days until Halloween`,
            {
                type: ActivityType.Watching
            }
        );

    } else if (statusIndex === 1) {

        client.user.setActivity(
            "Join now!",
            {
                type: ActivityType.Playing
            }
        );

    } else {

        client.user.setActivity(
            INVITE_LINK,
            {
                type: ActivityType.Playing
            }
        );
    }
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
            .setTitle("📖 CP 24/7 Bot Help")
            .setDescription(
                "**⚔️ Military**\n" +
                "`!invasion ARMY TIMESTAMP SERVER`\n" +
                "`!battle ARMY TIMESTAMP OPPONENT`\n\n" +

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
        const e = new EmbedBuilder()
            .setColor("#3498DB")
            .setTitle("📜 CP 24/7 Rules")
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
                "15. Follow server and map rules.\n" +
                "16. Results are recorded.\n" +
                "17. No manipulating results.\n" +
                "18. Special events may have different rules.\n\n" +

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
                "• Update map status after battles.\n" +
                "• No harassment over map control.\n" +
                "• Follow server rules.\n" +
                "• Staff may add temporary rules.\n\n" +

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
    if (
        command === "invasion" ||
        command === "battle"
    ) {
        const army = args[0];
        const timestamp = Number(args[1]);
        const target = args.slice(2).join(" ");

        if (!army || !timestamp || !target) {
            return message.reply(
                `Usage: \`!${command} ARMY TIMESTAMP TARGET\``
            );
        }

        if (!Number.isInteger(timestamp)) {
            return message.reply(
                "❌ Invalid timestamp."
            );
        }

        const date = new Date(
            timestamp * 1000
        );

        if (date <= new Date()) {
            return message.reply(
                "❌ Event must be in the future."
            );
        }

        const e = new EmbedBuilder()
            .setColor(
                command === "invasion"
                    ? "#FF0000"
                    : "#3498DB"
            )
            .setTitle(
                command === "invasion"
                    ? "⚔️ Invasion Notice"
                    : "⚔️ Battle Notice"
            )
            .setDescription(
                `**Army:** ${army}\n` +
                `**Time:** <t:${timestamp}:F>\n` +
                `**Target:** ${target}`
            )
            .setFooter({
                text: "React ✅ for staff approval"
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
                PermissionsBitField.Flags.KickMembers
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
                PermissionsBitField.Flags.BanMembers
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
                PermissionsBitField.Flags.ManageRoles
            )
        ) {
            return message.reply(
                "❌ No permission."
            );
        }

        const member =
            message.mentions.members.first();

        const d = args
            .slice(1)
            .join(" ")
            .split("|")
            .map(x => x.trim());

        if (!member || !d[0] || !d[1]) {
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

        await member.roles.add(newRole);
        await member.roles.remove(oldRole);

        if (command === "promote") {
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

        const d = args
            .join(" ")
            .split("|")
            .map(x => x.trim());

        if (!d[0] || !d[1] || !d[2]) {
            return message.reply(
                "Usage: `!news HEADLINE | ARTICLE | AUTHOR | LINK`"
            );
        }

        const e = new EmbedBuilder()
            .setColor("#3498DB")
            .setTitle(d[0])
            .setDescription(d[1])
            .setAuthor({
                name: d[2]
            })
            .setTimestamp();

        if (d[3]?.startsWith("http")) {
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
        const e = new EmbedBuilder()
            .setColor("#3498DB")
            .setTitle(
                "🌎 CP 24/7 World Map"
            );

        let text = "";

        for (const server of SERVERS) {
            const line =
                `**${server}** — ${mapData[server]}\n`;

            if (
                text.length + line.length > 1000
            ) {
                e.addFields({
                    name: "Territories",
                    value: text
                });

                text = "";
            }

            text += line;
        }

        if (text) {
            e.addFields({
                name: "Territories",
                value: text
            });
        }

        return message.channel.send({
            embeds: [e]
        });
    }

    if (command === "land") {
        if (!isHeadOfficer(message.member)) {
            return message.reply(
                "❌ Head Officers only."
            );
        }

        const action = args[0];

        if (action === "add") {
            const d = args
                .slice(1)
                .join(" ")
                .split("|")
                .map(x => x.trim());

            const server = findServer(d[0]);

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

            mapData[server] = d[1];
            saveMap();

            return message.channel.send(
                `🏴 **${d[1]}** captured **${server}**!`
            );
        }

        if (action === "remove") {
            const server = findServer(
                args.slice(1).join(" ")
            );

            if (!server) {
                return message.reply(
                    "❌ Server not found."
                );
            }

            mapData[server] = "Freeland";
            saveMap();

            return message.channel.send(
                `🏳️ **${server}** returned to Freeland.`
            );
        }
    }
    if (command === "army") {
        const action = args[0];

        if (!isHeadOfficer(message.member)) {
            return message.reply(
                "❌ Head Officers only."
            );
        }

        const d = args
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

            armies[d[0]] = {
                color: d[1],
                link: d[2],
                leaders: d[3]
            };

            saveArmies();

            return message.reply(
                `🏴 **${d[0]}** registered!`
            );
        }

        if (action === "remove") {
            const name =
                args.slice(1).join(" ");

            const army = findArmy(name);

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
            Object.keys(armies);

        if (!list.length) {
            return message.channel.send(
                "🏴 No armies registered."
            );
        }

        return message.channel.send(
            `🏴 **Armies:**\n${list
                .map(x => `• ${x}`)
                .join("\n")}`
        );
    }
});

client.on(
    "messageReactionAdd",
    async (reaction, user) => {

        if (user.bot) return;

        if (
            reaction.emoji.name !== "✅"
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

        const lines =
            embed.description?.split("\n") ||
            [];

        const army =
            lines[0]?.replace(
                "**Army:** ",
                ""
            );

        const target =
            lines[2]?.replace(
                "**Target:** ",
                ""
            );

        const match =
            lines[1]?.match(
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
                Number(timestamp) * 1000
            );

        const end =
            new Date(
                start.getTime() +
                60 * 60 * 1000
            );

        try {

            await guild.scheduledEvents.create({
                name:
                    `${embed.title
                        ?.replace("⚔️ ", "") ||
                    "CPA Event"} - ${army}`,

                scheduledStartTime: start,

                scheduledEndTime: end,

                privacyLevel: 2,

                entityType: 3,

                entityMetadata: {
                    location: target
                },

                description:
                    `Army: ${army}\n` +
                    `Target: ${target}`
            });

            await reaction.message.reply(
                "📅 **Discord Event created!**"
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

if (!process.env.TOKEN) {

    console.error(
        "❌ TOKEN environment variable is missing!"
    );

} else {

    client.login(
        process.env.TOKEN
    );
}