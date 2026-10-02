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

app.listen(process.env.PORT || 3000);

const client = new Client({
    intents: [
        GatewayIntentBits.Guilds,
        GatewayIntentBits.GuildMessages,
        GatewayIntentBits.MessageContent,
        GatewayIntentBits.GuildMembers
    ]
});

const PREFIX = "!";
const STAFF_ROLE_ID = "PUT_ROLE_ID_HERE";

client.once("ready", () => {
    console.log(`${client.user.tag} online`);
});

client.on("messageCreate", async (message) => {

    if (message.author.bot) return;
    if (!message.content.startsWith(PREFIX)) return;

    const args = message.content.slice(PREFIX.length).split(/ +/);
    const command = args.shift().toLowerCase();

    // INVASION

    if (command === "invasion") {

        const timestamp = args[0];
        const server = args.slice(1).join(" ");

        if (!timestamp || !server) {
            return message.reply(
                "Usage: !invasion TIMESTAMP SERVER"
            );
        }

        const embed = new EmbedBuilder()
            .setColor("Red")
            .setTitle("⚔️ Invasion Request")
            .addFields(
                {
                    name: "Requested By",
                    value: `${message.author}`
                },
                {
                    name: "Server",
                    value: server
                },
                {
                    name: "Time",
                    value: `<t:${timestamp}:F>`
                }
            );

        await message.channel.send({
            content: `<@&${1554986440302133268}>`,
            embeds: [embed]
        });

        return;
    }

    // BATTLE

    if (command === "battle") {

        const timestamp = args[0];
        const opponent = args.slice(1).join(" ");

        if (!timestamp || !opponent) {
            return message.reply(
                "Usage: !battle TIMESTAMP OPPONENT"
            );
        }

        const embed = new EmbedBuilder()
            .setColor("Blue")
            .setTitle("🏆 Battle Request")
            .addFields(
                {
                    name: "Requested By",
                    value: `${message.author}`
                },
                {
                    name: "Opponent",
                    value: opponent
                },
                {
                    name: "Time",
                    value: `<t:${timestamp}:F>`
                }
            );

        await message.channel.send({
            content: `<@&${STAFF_ROLE_ID}>`,
            embeds: [embed]
        });

        return;
    }

    // WARN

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
            "No reason provided";

        message.channel.send(
            `⚠️ ${member} warned.\nReason: ${reason}`
        );
    }

    // KICK

    if (command === "kick") {

        if (
            !message.member.permissions.has(
                PermissionsBitField.Flags.KickMembers
            )
        ) return;

        const member =
            message.mentions.members.first();

        if (!member) return;

        await member.kick();

        message.channel.send(
            `👢 ${member.user.tag} kicked`
        );
    }

    // BAN

    if (command === "ban") {

        if (
            !message.member.permissions.has(
                PermissionsBitField.Flags.BanMembers
            )
        ) return;

        const member =
            message.mentions.members.first();

        if (!member) return;

        await member.ban();

        message.channel.send(
            `🔨 ${member.user.tag} banned`
        );
    }

    // PROMOTE

    if (command === "promote") {

        const member =
            message.mentions.members.first();

        if (!member) return;

        message.channel.send(
            `📈 ${member} promoted`
        );
    }

    // DEMOTE

    if (command === "demote") {

        const member =
            message.mentions.members.first();

        if (!member) return;

        message.channel.send(
            `📉 ${member} demoted`
        );
    }

});

client.login(process.env.TOKEN);
