const {
    Client,
    GatewayIntentBits,
    EmbedBuilder,
    PermissionsBitField
} = require("discord.js");

const express = require("express");

const app = express();

app.get("/", (req, res) => {
    res.send("CPA Bot Online");
});

app.listen(process.env.PORT || 3000, () => {
    console.log("Web server running.");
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
const STAFF_ROLE = "YOUR_STAFF_ROLE_NAME";

client.once("ready", () => {
    console.log(`${client.user.tag} is online.`);
});

client.on("messageCreate", async (message) => {

    if (message.author.bot) return;
    if (!message.content.startsWith(PREFIX)) return;

    const args = message.content.slice(PREFIX.length).trim().split(/ +/);
    const command = args.shift().toLowerCase();

    // ====================
    // INVASION REQUEST
    // ====================

    if (command === "invasion") {

        const timestamp = args[0];
        const server = args.slice(1).join(" ");

        if (!timestamp || !server) {
            return message.reply(
                "Usage: !invasion 1791586800 Blizzard"
            );
        }

        const embed = new EmbedBuilder()
            .setColor("Red")
            .setTitle("⚔️ Invasion Request")
            .addFields(
                { name: "Requested By", value: `${message.author}`, inline: false },
                { name: "Server", value: server, inline: true },
                { name: "Time", value: `<t:${timestamp}:F>`, inline: true }
            );

        const msg = await message.channel.send({
            embeds: [embed]
        });

        await msg.react("✅");
        await msg.react("❌");
    }

    // ====================
    // BATTLE REQUEST
    // ====================

    if (command === "battle") {

        const timestamp = args[0];
        const opponent = args.slice(1).join(" ");

        if (!timestamp || !opponent) {
            return message.reply(
                "Usage: !battle 1791586800 ACP"
            );
        }

        const embed = new EmbedBuilder()
            .setColor("Blue")
            .setTitle("🏆 Battle Request")
            .addFields(
                { name: "Requested By", value: `${message.author}`, inline: false },
                { name: "Opponent", value: opponent, inline: true },
                { name: "Time", value: `<t:${timestamp}:F>`, inline: true }
            );

        const msg = await message.channel.send({
            embeds: [embed]
        });

        await msg.react("✅");
        await msg.react("❌");
    }

    // ====================
    // WARN
    // ====================

    if (command === "warn") {

        const member = message.mentions.members.first();

        if (!member) return;

        const reason = args.slice(1).join(" ") || "No reason provided";

        message.channel.send(
            `⚠️ ${member} warned.\nReason: ${reason}`
        );
    }

    // ====================
    // KICK
    // ====================

    if (command === "kick") {

        const member = message.mentions.members.first();

        if (!member) return;

        await member.kick();

        message.channel.send(
            `👢 ${member.user.tag} kicked.`
        );
    }

    // ====================
    // BAN
    // ====================

    if (command === "ban") {

        const member = message.mentions.members.first();

        if (!member) return;

        await member.ban();

        message.channel.send(
            `🔨 ${member.user.tag} banned.`
        );
    }

    // ====================
    // PROMOTE
    // ====================

    if (command === "promote") {

        const member = message.mentions.members.first();

        if (!member) return;

        message.channel.send(
            `📈 ${member} has been promoted.`
        );
    }

    // ====================
    // DEMOTE
    // ====================

    if (command === "demote") {

        const member = message.mentions.members.first();

        if (!member) return;

        message.channel.send(
            `📉 ${member} has been demoted.`
        );
    }
});

// ====================
// APPROVAL SYSTEM
// ====================

client.on("messageReactionAdd", async (reaction, user) => {

    if (user.bot) return;

 timestamp = Number(match[0]);

        await reaction.message.guild.scheduledEvents.create({

            name: embed.title.includes("Invasion")
                ? "CPA Invasion"
                : "CPA Battle",

            scheduledStartTime:
                new Date(timestamp * 1000),

            privacyLevel: 2,
            entityType: 3,

            description:
                "Approved by High Command"

        });

        reaction.message.channel.send(
            "✅ Request approved and event created."
        );
    }

    if (reaction.emoji.name === "❌") {

        reaction.message.channel.send(
            "❌ Request denied."
        );
    }
});

client.login(process.env.TOKEN);
