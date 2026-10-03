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
        GatewayIntentBits.GuildMembers
    ]
});

const PREFIX = "!";
const STAFF_ROLE_ID = "1554986440302133268";

client.once("ready", () => {
    console.log(`${client.user.tag} is online!`);
});

client.on("messageCreate", async (message) => {

    if (message.author.bot) return;
    if (!message.content.startsWith(PREFIX)) return;

    const args = message.content
        .slice(PREFIX.length)
        .trim()
        .split(/ +/);

    const command = args.shift().toLowerCase();

    // INVASION

    if (command === "invasion") {

        const army = args[0];
        const timestamp = args[1];
        const server = args.slice(2).join(" ");

        if (!army || !timestamp || !server) {
            return message.reply(
                "Usage: !invasion ARMY TIMESTAMP SERVER"
            );
        }

        const embed = new EmbedBuilder()
            .setColor("Red")
            .setTitle("⚔️ Invasion Request")
            .addFields(
                { name: "Army", value: army },
                { name: "Server", value: server },
                { name: "Time", value: `<t:${timestamp}:F>` },
                { name: "Requested By", value: `${message.author}` }
            );

        const msg = await message.channel.send({
            content: `<@&${STAFF_ROLE_ID}>`,
            embeds: [embed]
        });

        await msg.react("✅");
        await msg.react("❌");

        return;
    }

    // BATTLE

    if (command === "battle") {

        const army = args[0];
        const timestamp = args[1];
        const opponent = args.slice(2).join(" ");

        if (!army || !timestamp || !opponent) {
            return message.reply(
                "Usage: !battle ARMY TIMESTAMP OPPONENT"
            );
        }

        const embed = new EmbedBuilder()
            .setColor("Blue")
            .setTitle("🏆 Battle Request")
            .addFields(
                { name: "Army", value: army },
                { name: "Opponent", value: opponent },
                { name: "Time", value: `<t:${timestamp}:F>` },
                { name: "Requested By", value: `${message.author}` }
            );

        const msg = await message.channel.send({
            content: `<@&${STAFF_ROLE_ID}>`,
            embeds: [embed]
        });

        await msg.react("✅");
        await msg.react("❌");

        return;
    }

    // WARN

    if (command === "warn") {

        const member = message.mentions.members.first();

        if (!member) {
            return message.reply("Mention a user.");
        }

        const reason =
            args.slice(1).join(" ") ||
            "No reason provided.";

        await message.channel.send(
            `⚠️ ${member} warned.\nReason: ${reason}`
        );

        return;
    }

    // KICK

    if (command === "kick") {

        const member = message.mentions.members.first();

        if (!member) {
            return message.reply("Mention a user.");
        }

        await member.kick();

        await message.channel.send(
            `👢 ${member.user.tag} kicked.`
        );

        return;
    }

    // BAN

    if (command === "ban") {

        const member = message.mentions.members.first();

        if (!member) {
            return message.reply("Mention a user.");
        }

        await member.ban();

        await message.channel.send(
            `🔨 ${member.user.tag} banned.`
        );

        return;
    }

    // PROMOTE

    if (command === "promote") {

        const member = message.mentions.members.first();

        if (!member) {
            return message.reply("Mention a user.");
        }

        await message.channel.send(
            `📈 ${member} promoted.`
        );

        return;
    }

    // DEMOTE

    if (command === "demote") {

        const member = message.mentions.members.first();

        if (!member) {
            return message.reply("Mention a user.");
        }

        await message.channel.send(
            `📉 ${member} demoted.`
        );

        return;
    }

});

client.login(process.env.TOKEN);
