const express = require("express");

const app = express();

app.get("/", (req, res) => {
    res.send("CPA Bot Online");
});

const PORT = process.env.PORT || 3000;

app.listen(PORT, () => {
    console.log(`Web server running on port ${PORT}`);
});
const {
    Client,
    GatewayIntentBits,
    EmbedBuilder,
    PermissionsBitField
} = require('discord.js');

const client = new Client({
    intents: [
        GatewayIntentBits.Guilds,
        GatewayIntentBits.GuildMessages,
        GatewayIntentBits.MessageContent,
        GatewayIntentBits.GuildMembers
    ]
});

const PREFIX = "!";
const events = [];

client.once('ready', () => {
    console.log(`${client.user.tag} is online.`);
});

client.on('messageCreate', async message => {

    if (message.author.bot) return;
    if (!message.content.startsWith(PREFIX)) return;

    const args = message.content.slice(PREFIX.length).split(/ +/);
    const command = args.shift().toLowerCase();

    // INVASION
    if (command === "invasion") {

        const date = args[0];
        const time = args[1];
        const server = args.slice(2).join(" ");

        events.push({
            type: "Invasion",
            date,
            time,
            server
        });

        const embed = new EmbedBuilder()
            .setTitle("⚔️ Invasion Scheduled")
            .setColor("Red")
            .addFields(
                { name: "Date", value: date },
                { name: "Time", value: time },
                { name: "Server", value: server }
            );

        return message.channel.send({ embeds: [embed] });
    }

    // BATTLE
    if (command === "battle") {

        const date = args[0];
        const time = args[1];
        const opponent = args.slice(2).join(" ");

        const embed = new EmbedBuilder()
            .setTitle("🏆 Battle Scheduled")
            .setColor("Blue")
            .addFields(
                { name: "Date", value: date },
                { name: "Time", value: time },
                { name: "Opponent", value: opponent }
            );

        return message.channel.send({ embeds: [embed] });
    }

    // EVENTS
    if (command === "events") {

        const embed = new EmbedBuilder()
            .setTitle("📅 Scheduled Events")
            .setColor("Gold");

        events.forEach(event => {
            embed.addFields({
                name: event.type,
                value: `${event.server} | ${event.date} ${event.time}`
            });
        });

        return message.channel.send({ embeds: [embed] });
    }

    // WARN
    if (command === "warn") {

        if (!message.member.permissions.has(PermissionsBitField.Flags.ModerateMembers))
            return;

        const member = message.mentions.members.first();

        if (!member) return message.reply("Mention a member.");

        const reason = args.slice(1).join(" ") || "No reason.";

        return message.channel.send(
            `⚠️ ${member} warned.\nReason: ${reason}`
        );
    }

    // KICK
    if (command === "kick") {

        if (!message.member.permissions.has(PermissionsBitField.Flags.KickMembers))
            return;

        const member = message.mentions.members.first();

        if (!member) return;

        await member.kick();

        return message.channel.send(
            `👢 ${member.user.tag} kicked.`
        );
    }

    // BAN
    if (command === "ban") {

        if (!message.member.permissions.has(PermissionsBitField.Flags.BanMembers))
            return;

        const member = message.mentions.members.first();

        if (!member) return;

        await member.ban();

        return message.channel.send(
            `🔨 ${member.user.tag} banned.`
        );
    }

    // PROMOTE
    if (command === "promote") {

        const member = message.mentions.members.first();

        if (!member) return;

        message.channel.send(
            `📈 ${member} has been promoted.`
        );
    }

    // DEMOTE
    if (command === "demote") {

        const member = message.mentions.members.first();

        if (!member) return;

        message.channel.send(
            `📉 ${member} has been demoted.`
        );
    }
});

client.login(process.env.TOKEN);
{
  "scripts": {
    "start": "node index.js"
  }
}
