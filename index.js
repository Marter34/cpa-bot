const {
    Client,
    GatewayIntentBits,
    EmbedBuilder,
    PermissionsBitField,
    ChannelType
} = require("discord.js");

const express = require("express");

const app = express();

app.get("/", (req, res) => {
    res.send("CPA Bot Online");
});

app.listen(process.env.PORT || 3000, () => {
    console.log("Web service running.");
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

client.once("ready", () => {
    console.log(`${client.user.tag} is online.`);
});

client.on("messageCreate", async message => {

    if (message.author.bot) return;
    if (!message.content.startsWith(PREFIX)) return;

    const args = message.content.slice(PREFIX.length).trim().split(/ +/);
    const command = args.shift().toLowerCase();

    // INVASION REQUEST

    if (command === "invasion") {

        const date = args[0];
        const time = args[1];
        const server = args.slice(2).join(" ");

        if (!date || !time || !server) {
            return message.reply(
                "Usage: !invasion MM/DD/YYYY TIME SERVER"
            );
        }

        const embed = new EmbedBuilder()
            .setTitle("⚔️ Invasion Request")
            .setColor("Red")
            .addFields(
                { name: "Requested By", value: `${message.author}` },
                { name: "Date", value: date },
                { name: "Time", value: time },
                { name: "Server", value: server }
            );

        const request = await message.channel.send({
            embeds: [embed]
        });

        await request.react("✅");
        await request.react("❌");
    }

    // BATTLE REQUEST

    if (command === "battle") {

        const date = args[0];
        const time = args[1];
        const opponent = args.slice(2).join(" ");

        if (!date || !time || !opponent) {
            return message.reply(
                "Usage: !battle MM/DD/YYYY TIME OPPONENT"
            );
        }

        const embed = new EmbedBuilder()
            .setTitle("🏆 Battle Request")
            .setColor("Blue")
            .addFields(
                { name: "Requested By", value: `${message.author}` },
                { name: "Date", value: date },
                { name: "Time", value: time },
                { name: "Opponent", value: opponent }
            );

        const request = await message.channel.send({
            embeds: [embed]
        });

        await request.react("✅");
        await request.react("❌");
    }

    if (command === "warn") {

        const member = message.mentions.members.first();

        if (!member) return;

        const reason = args.slice(1).join(" ") || "No reason";

        message.channel.send(
            `⚠️ ${member} warned.\nReason: ${reason}`
        );
    }

    if (command === "kick") {

        if (!message.member.permissions.has(
            PermissionsBitField.Flags.KickMembers
        )) return;

        const member = message.mentions.members.first();

        if (!member) return;

        await member.kick();

        message.channel.send(
            `👢 ${member.user.tag} kicked.`
        );
    }

    if (command === "ban") {

        if (!message.member.permissions.has(
            PermissionsBitField.Flags.BanMembers
        )) return;

        const member = message.mentions.members.first();

        if (!member) return;

        await member.ban();

        message.channel.send(
            `🔨 ${member.user.tag} banned.`
        );
    }

    if (command === "promote") {

        const member = message.mentions.members.first();

        if (!member) return;

        message.channel.send(
            `📈 ${member} has been promoted.`
        );
    }

    if (command === "demote") {

        const member = message.mentions.members.first();

        if (!member) return;

        message.channel.send(
            `📉 ${member} has been demoted.`
        );
    }
});

client.on("messageReactionAdd", async (reaction, user) => {

    if (user.bot) return;

    if (reaction.emoji.name !== "✅") return;

    const member = await reaction.message.guild.members.fetch(user.id);

    if (!member.permissions.has(
        PermissionsBitField.Flags.ManageEvents
    )) return;

    const embed = reaction.message.embeds[0];

    if (!embed) return;

    const title = embed.title;

    if (
        title !== "⚔️ Invasion Request" &&
        title !== "🏆 Battle Request"
    ) return;

    try {

        await reaction.message.guild.scheduledEvents.create({

            name: title === "⚔️ Invasion Request"
                ? "CPA Invasion"
                : "CPA Battle",

            scheduledStartTime: new Date(
                Date.now() + 3600000
            ),

            privacyLevel: 2,
            entityType: 3,

            description:
                "Approved by staff."
        });

        reaction.message.channel.send(
            "✅ Event approved and created."
        );

    } catch (err) {

        console.error(err);

        reaction.message.channel.send(
            "❌ Couldn't create event. Check bot permissions."
        );
    }
});

client.login(process.env.TOKEN);
