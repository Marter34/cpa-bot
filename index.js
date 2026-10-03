const {
    Client,
    GatewayIntentBits,
    EmbedBuilder,
    PermissionsBitField,
    ActivityType
} = require("discord.js");

const express = require("express");


// ==============================
// WEB SERVER
// ==============================

const app = express();

app.get("/", (req, res) => {
    res.send("CPA Bot Online");
});

app.listen(process.env.PORT || 3000, () => {
    console.log("Web server running.");
});


// ==============================
// DISCORD CLIENT
// ==============================

const client = new Client({
    intents: [
        GatewayIntentBits.Guilds,
        GatewayIntentBits.GuildMessages,
        GatewayIntentBits.MessageContent,
        GatewayIntentBits.GuildMembers,
        GatewayIntentBits.GuildMessageReactions
    ]
});


// ==============================
// CONFIGURATION
// ==============================

const PREFIX = "!";

// Staff role
const STAFF_ROLE_ID = "1554986440302133268";

// IMPORTANT:
// Replace this with the actual Discord Role ID
// for the Editor in Chief role.
const EDITOR_IN_CHIEF_ROLE_ID = "YOUR_EDITOR_IN_CHIEF_ROLE_ID";


// ==============================
// BOT READY
// ==============================

client.once("clientReady", () => {

    console.log(`${client.user.tag} is online!`);

    const updateHalloweenStatus = () => {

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

        const diff = halloween - now;

        const days = Math.ceil(
            diff / (1000 * 60 * 60 * 24)
        );

        client.user.setPresence({
            activities: [{
                name: `🎃 ${days} days until Halloween`,
                type: ActivityType.Watching
            }],
            status: "online"
        });
    };

    updateHalloweenStatus();

    setInterval(
        updateHalloweenStatus,
        60 * 60 * 1000
    );
});


// ==============================
// COMMAND HANDLER
// ==============================

client.on("messageCreate", async message => {

    if (message.author.bot) return;

    if (!message.content.startsWith(PREFIX)) return;


    // ==============================
    // COMMAND PARSING
    // ==============================

    const args = message.content
        .slice(PREFIX.length)
        .trim()
        .split(/ +/);

    const command = args
        .shift()
        .toLowerCase();


    // ==============================
    // INVASION
    // ==============================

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
            .setTitle("⚔️ Invasion Request")
            .addFields(
                {
                    name: "Army",
                    value: army
                },
                {
                    name: "Server",
                    value: server
                },
                {
                    name: "Time",
                    value: `<t:${timestamp}:F>`
                },
                {
                    name: "Requested By",
                    value: `${message.author}`
                }
            );

        const msg = await message.channel.send({
            content: `<@&${STAFF_ROLE_ID}>`,

            allowedMentions: {
                roles: [STAFF_ROLE_ID]
            },

            embeds: [embed]
        });

        await msg.react("✅");
        await msg.react("❌");

        return;
    }


    // ==============================
    // BATTLE
    // ==============================

    if (command === "battle") {

        const army = args[0];
        const timestamp = args[1];
        const opponent = args.slice(2).join(" ");

        if (!army || !timestamp || !opponent) {

            return message.reply(
                "Usage: `!battle ARMY TIMESTAMP OPPONENT`"
            );
        }

        const embed = new EmbedBuilder()
            .setColor("Blue")
            .setTitle("🏆 Battle Request")
            .addFields(
                {
                    name: "Army",
                    value: army
                },
                {
                    name: "Opponent",
                    value: opponent
                },
                {
                    name: "Time",
                    value: `<t:${timestamp}:F>`
                },
                {
                    name: "Requested By",
                    value: `${message.author}`
                }
            );

        const msg = await message.channel.send({
            content: `<@&${STAFF_ROLE_ID}>`,

            allowedMentions: {
                roles: [STAFF_ROLE_ID]
            },

            embeds: [embed]
        });

        await msg.react("✅");
        await msg.react("❌");

        return;
    }


    // ==============================
    // WARN
    // ==============================

    if (command === "warn") {

        const member =
            message.mentions.members.first();

        if (!member) {

            return message.reply(
                "Mention a member."
            );
        }

        const reason =
            args.slice(1).join(" ") ||
            "No reason provided.";

        return message.channel.send(
            `⚠️ ${member} warned.\nReason: ${reason}`
        );
    }


    // ==============================
    // KICK
    // ==============================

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
                "Mention a member."
            );
        }

        try {

            await member.kick();

            return message.channel.send(
                `👢 ${member.user.tag} kicked.`
            );

        } catch (error) {

            console.error(error);

            return message.reply(
                "❌ I couldn't kick that member."
            );
        }
    }


    // ==============================
    // BAN
    // ==============================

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
                "Mention a member."
            );
        }

        try {

            await member.ban();

            return message.channel.send(
                `🔨 ${member.user.tag} banned.`
            );

        } catch (error) {

            console.error(error);

            return message.reply(
                "❌ I couldn't ban that member."
            );
        }
    }


    // ==============================
    // PROMOTE
    // ==============================

    if (command === "promote") {

        const member =
            message.mentions.members.first();

        if (!member) {

            return message.reply(
                "Mention a member."
            );
        }

        return message.channel.send(
            `📈 ${member} has been promoted.`
        );
    }


    // ==============================
    // DEMOTE
    // ==============================

    if (command === "demote") {

        const member =
            message.mentions.members.first();

        if (!member) {

            return message.reply(
                "Mention a member."
            );
        }

        return message.channel.send(
            `📉 ${member} has been demoted.`
        );
    }


    // ==============================
    // NEWS REPORT
    // ==============================

    if (command === "news") {

        // Check Editor in Chief role
        if (
            !message.member.roles.cache.has(
                1554994344560164865
            )
        ) {

            return message.reply(
                "📰 Only the **Editor in Chief** can publish news reports."
            );
        }


        /*
            NEWS FORMAT

            !news HEADLINE | REPORT

            Example:

            !news CPA Announces New Alliance | The CPA has officially announced a new alliance with XYZ.
        */

        const input =
            args.join(" ");

        if (!input) {

            return message.reply(
                "📰 Usage:\n`!news HEADLINE | REPORT`"
            );
        }


        // Split headline and report
        const parts =
            input.split("|");


        if (parts.length < 2) {

            return message.reply(
                "❌ You must separate the headline and report using `|`.\n\n" +
                "Example:\n" +
                "`!news CPA Announces New Alliance | The CPA has officially announced a new alliance.`"
            );
        }


        const title =
            parts[0].trim();

        const report =
            parts
                .slice(1)
                .join("|")
                .trim();


        if (!title || !report) {

            return message.reply(
                "❌ You must provide both a headline and a report."
            );
        }


        // Create news embed
        const newsEmbed =
            new EmbedBuilder()

                .setColor("DarkBlue")

                .setTitle(`📰 ${title}`)

                .setDescription(report)

                .addFields({
                    name: "Reporter",
                    value: `${message.author}`,
                    inline: true
                })

                .addFields({
                    name: "Position",
                    value: "Editor in Chief",
                    inline: true
                })

                .setTimestamp()

                .setFooter({
                    text: "CPA News"
                });


        // Publish the report
        await message.channel.send({
            embeds: [newsEmbed]
        });


        // Delete the command message
        await message.delete().catch(() => {});

        return;
    }

});


// ==============================
// REACTION HANDLER
// ==============================

client.on(
    "messageReactionAdd",
    async (reaction, user) => {

        if (user.bot) return;


        if (
            reaction.emoji.name !== "✅" &&
            reaction.emoji.name !== "❌"
        ) {
            return;
        }


        const guild =
            reaction.message.guild;

        if (!guild) return;


        const member =
            await guild.members
                .fetch(user.id);


        // Only staff can approve/deny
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

            reaction.message.reply(
                `✅ Request approved by ${user}`
            );

        } else {

            reaction.message.reply(
                `❌ Request denied by ${user}`
            );
        }
    }
);


// ==============================
// LOGIN
// ==============================

client.login(process.env.TOKEN);