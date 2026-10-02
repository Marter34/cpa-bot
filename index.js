const {
    Client,
    GatewayIntentBits,
    EmbedBuilder,
    PermissionsBitField
} = require("discord.js");

const express = require("express");

// Render Web Server
const app = express();

app.get("/", (req, res) => {
    res.send("CPA Bot Online");
});

app.listen(process.env.PORT || 3000, () => {
    console.log("Web server running.");
});

// Discord Bot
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
const STAFF_ROLE_ID = "1554986440302133268";

client.once("ready", () => {
    console.log(`${client.user.tag} is online!`);
});

client.on("messageCreate", async (message) => {

    if (message.author.bot) return;
    if (!message.content.startsWith(PREFIX)) return;

    const args = message.content.slice(PREFIX.length).trim().split(/ +/);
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
            )
            .setTimestamp();

        const msg = await message.channel.send({
            content: `<@&${STAFF_ROLE_ID}>`,
            allowedMentions: {
                roles: [STAFF_ROLE_ID]
            },
            embeds: [embed]
        });

        await msg.react("✅");
        await msg.react("❌");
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
            )
            .setTimestamp();

        const msg = await message.channel.send({
            content: `<@&${STAFF_ROLE_ID}>`,
            allowedMentions: {
                roles: [STAFF_ROLE_ID]
            },
            embeds: [
                
