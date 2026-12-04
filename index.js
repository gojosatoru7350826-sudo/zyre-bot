const http = require('http');
const {
    Client,
    GatewayIntentBits,
    REST,
    Routes,
    SlashCommandBuilder,
    PermissionFlagsBits,
    EmbedBuilder,
    ActionRowBuilder,
    ButtonBuilder,
    ButtonStyle
} = require('discord.js');
const fs = require('fs');
const path = require('path');
const config = require('./config');

// Keep-alive HTTP server for free cloud hosting (Render)
const PORT = process.env.PORT || 3000;
http.createServer((req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/plain' });
    res.end('TBZ | Zyre 3-Strike Flag Auto-Mod is online!');
}).listen(PORT, () => console.log(`Keep-alive server running on port ${PORT}`));

const client = new Client({
    intents: [
        GatewayIntentBits.Guilds,
        GatewayIntentBits.GuildMembers,
        GatewayIntentBits.GuildMessages,
        GatewayIntentBits.MessageContent
    ]
});

const dbPath = path.join(__dirname, 'data.json');

function loadData() {
    try {
        if (!fs.existsSync(dbPath)) return {};
        return JSON.parse(fs.readFileSync(dbPath, 'utf8'));
    } catch {
        return {};
    }
}

function saveData(data) {
    fs.writeFileSync(dbPath, JSON.stringify(data, null, 2));
}

const defaultBadWords = [
    'fuck', 'shit', 'bitch', 'asshole', 'bastard', 'dick', 'pussy',
    'nigga', 'nigger', 'faggot', 'retard', 'kys', 'mc', 'bc', 'madarchod', 'bhenchod'
];

function getGuildConfig(guildId) {
    const data = loadData();
    if (!data[guildId]) {
        data[guildId] = {
            logChannel: null,
            antiInvite: true,
            antiLinks: true,
            antiScam: true,
            antiSpam: true,
            antiCaps: true,
            badWords: [...defaultBadWords],
            strikes: {},
            warnings: {}
        };
        saveData(data);
    }
    return data[guildId];
}

// Sends a Staff Flag Card with action buttons to #mod-logs (never deletes automatically)
async function flagToStaff(guild, message, ruleTriggered, strikeNum, recommendedAction, color = 0xf1c40f) {
    const cfg = getGuildConfig(guild.id);
    if (!cfg.logChannel) return;
    const logChannel = guild.channels.cache.get(cfg.logChannel);
    if (!logChannel) return;

    const embed = new EmbedBuilder()
        .setColor(color)
        .setTitle(`🚩 Flagged: ${ruleTriggered} (Strike ${strikeNum}/3)`)
        .setDescription(
            `**User:** ${message.author} (\`${message.author.tag}\`)\n` +
            `**Channel:** ${message.channel}\n` +
            `**Recommended Action:** ${recommendedAction}\n` +
            `**Message Content:**\n\`\`\`${(message.content || '[No text]').slice(0, 500)}\`\`\``
        )
        .setTimestamp()
        .setFooter({ text: 'TBZ | Zyre • Staff Review & Flag System' });

    const row = new ActionRowBuilder().addComponents(
        new ButtonBuilder()
            .setLabel('↗️ Jump to Msg')
            .setStyle(ButtonStyle.Link)
            .setURL(message.url),
        new ButtonBuilder()
            .setCustomId(`zyre_del_${message.channel.id}_${message.id}`)
            .setLabel('🗑️ Delete Msg')
            .setStyle(ButtonStyle.Secondary),
        new ButtonBuilder()
            .setCustomId(`zyre_mute_${message.author.id}`)
            .setLabel('🔇 Timeout 10m')
            .setStyle(ButtonStyle.Primary),
        new ButtonBuilder()
            .setCustomId(`zyre_ban_${message.author.id}`)
            .setLabel('🔨 Ban')
            .setStyle(ButtonStyle.Danger)
    );

    logChannel.send({ embeds: [embed], components: [row] }).catch(() => {});
}

// Strike 1 (Warning) -> Strike 2 (Final Warning) -> Strike 3 (5-Min Timeout) — NEVER deletes message
async function processStrike(message, ruleTriggered, recommendedAction) {
    const guild = message.guild;
    const user = message.author;
    const data = loadData();
    if (!data[guild.id]) getGuildConfig(guild.id);
    const freshData = loadData();
    const cfg = freshData[guild.id];

    const currentStrikes = (cfg.strikes[user.id] || 0) + 1;

    if (currentStrikes === 1) {
        cfg.strikes[user.id] = 1;
        saveData(freshData);

        await message.reply(`⚠️ **Warning (1/3), ${user}!** Please avoid **${ruleTriggered}**. Your message has been flagged for staff review.`);
        await flagToStaff(guild, message, ruleTriggered, 1, `Strike 1/3 issued — ${recommendedAction}`, 0xf1c40f);
    } else if (currentStrikes === 2) {
        cfg.strikes[user.id] = 2;
        saveData(freshData);

        await message.reply(`🚨 **FINAL WARNING (2/3), ${user}!** Stop **${ruleTriggered}** immediately — **1 more strike = automatic 5-minute timeout!**`);
        await flagToStaff(guild, message, ruleTriggered, 2, `Strike 2/3 Final Warning issued — ${recommendedAction}`, 0xe67e22);
    } else {
        cfg.strikes[user.id] = 0;
        saveData(freshData);

        const timedOut = await message.member.timeout(5 * 60 * 1000, `Zyre Auto-Mod: 3 Strikes (${ruleTriggered})`).catch(() => null);
        await message.reply(
            timedOut
                ? `🔇 **${user} has been timed out for 5 minutes (Strike 3/3 — ${ruleTriggered})!** Staff have been notified.`
                : `🚨 **${user} hit Strike 3/3 (${ruleTriggered})!** (Drag my role above members so I can apply timeouts!)`
        );
        await flagToStaff(guild, message, ruleTriggered, 3, `Timed out for 5 minutes (3/3 Strikes) — ${recommendedAction}`, 0xe74c3c);
    }
}

const spamMap = new Map();

// Detection Patterns
const scamPatterns = [
    /robl[o0]x\.[a-z]{2,}/i,
    /r[o0]b[o0]x\./i,
    /roblox\.com\.[a-z]+/i,
    /free-?robux/i,
    /discord-?nitro/i,
    /dlscord\./i,
    /discorcl\./i,
    /steampowered\.com\.[a-z]+/i,
    /grabify\.link/i,
    /iplogger\./i
];
const inviteRegex = /(discord\.gg|discord\.com\/invite|discordapp\.com\/invite)\/[a-zA-Z0-9-]+/i;
const urlRegex = /(https?:\/\/[^\s]+)/i;
const allowedDomains = ['roblox.com', 'youtube.com', 'youtu.be', 'tenor.com', 'giphy.com'];

const commands = [
    new SlashCommandBuilder()
        .setName('modlog')
        .setDescription('Set the channel where Zyre sends flagged messages and staff buttons')
        .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
        .addChannelOption(opt => opt.setName('channel').setDescription('Staff flag/log channel').setRequired(true)),

    new SlashCommandBuilder()
        .setName('automod')
        .setDescription('Toggle Zyre Auto-Mod filters on or off')
        .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
        .addStringOption(opt =>
            opt.setName('filter')
                .setDescription('Filter to toggle')
                .setRequired(true)
                .addChoices(
                    { name: 'Anti-Discord Invites', value: 'antiInvite' },
                    { name: 'Anti-External Links', value: 'antiLinks' },
                    { name: 'Anti-Scam & Phishing Links', value: 'antiScam' },
                    { name: 'Anti-Spam Flood', value: 'antiSpam' },
                    { name: 'Anti-Excessive Caps', value: 'antiCaps' }
                )
        )
        .addBooleanOption(opt => opt.setName('enabled').setDescription('True = ON, False = OFF').setRequired(true)),

    new SlashCommandBuilder()
        .setName('badword')
        .setDescription('Add, remove, or list blocked words')
        .setDefaultMemberPermissions(PermissionFlagsBits.ManageMessages)
        .addStringOption(opt =>
            opt.setName('action')
                .setDescription('Action')
                .setRequired(true)
                .addChoices(
                    { name: 'Add Word', value: 'add' },
                    { name: 'Remove Word', value: 'remove' },
                    { name: 'List Words', value: 'list' }
                )
        )
        .addStringOption(opt => opt.setName('word').setDescription('Word to block/unblock')),

    new SlashCommandBuilder()
        .setName('resetstrikes')
        .setDescription('Reset Auto-Mod strikes for a member')
        .setDefaultMemberPermissions(PermissionFlagsBits.ModerateMembers)
        .addUserOption(opt => opt.setName('user').setDescription('Member to reset').setRequired(true)),

    new SlashCommandBuilder()
        .setName('warn')
        .setDescription('Manually warn a member')
        .setDefaultMemberPermissions(PermissionFlagsBits.ModerateMembers)
        .addUserOption(opt => opt.setName('user').setDescription('Member to warn').setRequired(true))
        .addStringOption(opt => opt.setName('reason').setDescription('Reason').setRequired(true)),

    new SlashCommandBuilder()
        .setName('warnings')
        .setDescription('Check manual warnings & active strikes for a member')
        .setDefaultMemberPermissions(PermissionFlagsBits.ModerateMembers)
        .addUserOption(opt => opt.setName('user').setDescription('Member to check').setRequired(true)),

    new SlashCommandBuilder()
        .setName('timeout')
        .setDescription('Timeout (mute) a member')
        .setDefaultMemberPermissions(PermissionFlagsBits.ModerateMembers)
        .addUserOption(opt => opt.setName('user').setDescription('Member to timeout').setRequired(true))
        .addIntegerOption(opt => opt.setName('minutes').setDescription('Duration in minutes').setRequired(true))
        .addStringOption(opt => opt.setName('reason').setDescription('Reason')),

    new SlashCommandBuilder()
        .setName('kick')
        .setDescription('Kick a member')
        .setDefaultMemberPermissions(PermissionFlagsBits.KickMembers)
        .addUserOption(opt => opt.setName('user').setDescription('Member to kick').setRequired(true))
        .addStringOption(opt => opt.setName('reason').setDescription('Reason')),

    new SlashCommandBuilder()
        .setName('ban')
        .setDescription('Ban a member')
        .setDefaultMemberPermissions(PermissionFlagsBits.BanMembers)
        .addUserOption(opt => opt.setName('user').setDescription('Member to ban').setRequired(true))
